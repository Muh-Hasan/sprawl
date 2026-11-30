import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { openDatabase, type DbHandle } from '../../../../src/main/db/client'
import { DrawingsService } from '../../../../src/main/services/drawings'
import { NotesService, PURGE_AFTER_MS } from '../../../../src/main/services/notes'
import { RefsService, REF_TARGETS, refSnippet } from '../../../../src/main/services/refs'

let handle: DbHandle
let now = 1_000
let notes: NotesService
let drawings: DrawingsService
let refs: RefsService

beforeEach(() => {
  handle = openDatabase(':memory:')
  now = 1_000
  notes = new NotesService({ db: () => handle, now: () => now })
  drawings = new DrawingsService({ db: () => handle, now: () => now })
  refs = new RefsService({ db: () => handle })
})
afterEach(() => handle.close())

const text = (t: string) => ({ type: 'text', text: t, styles: {} })
const ref = (kind: 'note' | 'drawing', id: string) => ({ type: 'ref', props: { kind, id } })
const para = (...content: unknown[]) => ({
  id: Math.random().toString(36).slice(2),
  type: 'paragraph',
  props: {},
  content,
  children: [],
})
const body = (...blocks: unknown[]) => JSON.stringify(blocks)

const refRows = (from: string) =>
  handle.sqlite
    .prepare('SELECT to_kind, to_id FROM refs WHERE from_note_id = ? ORDER BY to_kind, to_id')
    .all(from)

const note = (id: string, title: string) => notes.create({ id, title, color: 'sand' })

describe('refs derived on save', () => {
  it('stores the links of a saved body, and drops the ones edited away', () => {
    note('a', 'Homepage redo')
    note('b', 'Q4 planning')
    const d = drawings.create('Onboarding flow')
    notes.update('a', {
      bodyJson: body(para(text('See '), ref('note', 'b'), ref('drawing', d.id), ref('note', 'b'))),
    })
    expect(refRows('a')).toEqual([
      { to_kind: 'drawing', to_id: d.id },
      { to_kind: 'note', to_id: 'b' },
    ])
    notes.update('a', { bodyJson: body(para(text('See '), ref('note', 'b'))) })
    expect(refRows('a')).toEqual([{ to_kind: 'note', to_id: 'b' }])
    notes.update('a', { bodyJson: body(para(text('nothing'))) })
    expect(refRows('a')).toEqual([])
  })

  it('leaves the links alone when only the title or due date changes', () => {
    note('a', 'A')
    note('b', 'B')
    notes.update('a', { bodyJson: body(para(ref('note', 'b'))) })
    notes.update('a', { title: 'A2', dueDay: '2026-12-01' })
    expect(refRows('a')).toEqual([{ to_kind: 'note', to_id: 'b' }])
  })

  it('fills linked titles into the plain text', () => {
    note('a', 'Homepage redo')
    note('b', 'Q4 planning')
    const d = drawings.create('Onboarding flow')
    const saved = notes.update('a', {
      bodyJson: body(para(text('As in '), ref('note', 'b'), text(', see '), ref('drawing', d.id))),
    })
    expect(saved.bodyText).toBe('As in Q4 planning, see Onboarding flow')
  })

  it('updates the plain text of linking notes on a rename, without editing them', () => {
    note('a', 'Homepage redo')
    note('b', 'Q4 planning')
    const d = drawings.create('Onboarding flow')
    notes.update('a', { bodyJson: body(para(ref('note', 'b'), text(' + '), ref('drawing', d.id))) })
    now = 5_000
    notes.update('b', { title: 'Q1 planning' })
    expect(notes.get('a')).toMatchObject({
      bodyText: 'Q1 planning + Onboarding flow',
      updatedAt: 1_000,
    })
    drawings.rename(d.id, 'Signup flow')
    expect(notes.get('a').bodyText).toBe('Q1 planning + Signup flow')
    drawings.rename(d.id, '  ')
    expect(notes.get('a').bodyText).toBe('Q1 planning + Untitled drawing')
  })

  it('copies the links with a duplicated note', () => {
    note('a', 'A')
    note('b', 'B')
    notes.update('a', { bodyJson: body(para(ref('note', 'b'))) })
    const copy = notes.duplicate('a')
    expect(refRows(copy.id)).toEqual([{ to_kind: 'note', to_id: 'b' }])
  })

  it('drops links to notes and drawings purged for good', () => {
    note('a', 'A')
    note('b', 'B')
    const d = drawings.create('D')
    notes.update('a', { bodyJson: body(para(ref('note', 'b'), ref('drawing', d.id))) })
    notes.remove('b')
    drawings.remove(d.id)
    now += PURGE_AFTER_MS + 1
    notes.purge()
    expect(refRows('a')).toEqual([])
  })
})

describe('backlinks', () => {
  it('lists the live notes linking here, the most recently edited first', () => {
    note('target', 'Homepage redo')
    for (const id of ['x', 'y', 'z', 'self']) note(id, id.toUpperCase())
    now = 2_000
    notes.update('x', { bodyJson: body(para(text('Ship the '), ref('note', 'target'))) })
    now = 3_000
    notes.update('y', { bodyJson: body(para(ref('note', 'target'), text(' first'))) })
    notes.update('z', { bodyJson: body(para(ref('note', 'target'))) })
    notes.remove('z')
    notes.update('target', { bodyJson: body(para(ref('note', 'target'))) })
    expect(notes.backlinks('target')).toEqual([
      { id: 'y', title: 'Y', color: 'sand', snippet: 'Homepage redo first' },
      { id: 'x', title: 'X', color: 'sand', snippet: 'Ship the Homepage redo' },
    ])
    expect(notes.backlinks('x')).toEqual([])
  })

  it('takes the snippet from the first block holding the link', () => {
    note('t', 'Homepage redo')
    note('a', 'A')
    notes.update('a', {
      bodyJson: body(
        para(text('Intro line')),
        {
          ...para(text('Parent')),
          children: [para(text('…then the '), ref('note', 't'), text(' before the launch.'))],
        },
        para(text('Again '), ref('note', 't')),
      ),
    })
    expect(notes.backlinks('t')[0]?.snippet).toBe('…then the Homepage redo before the launch.')
  })
})

describe('refSnippet', () => {
  const titles = () => 'Target'
  const target = { kind: 'note' as const, id: 't' }

  it('starts a long line a little before the link, at a word', () => {
    const before = 'word '.repeat(30)
    const snippet = refSnippet([para(text(before), ref('note', 't'), text(' end'))], target, titles)
    expect(snippet.startsWith('…word')).toBe(true)
    expect(snippet.endsWith('Target end')).toBe(true)
    expect(snippet.length).toBeLessThan(60)
  })

  it('cuts a long line after the link', () => {
    const after = ' tail'.repeat(60)
    const snippet = refSnippet([para(ref('note', 't'), text(after))], target, titles)
    expect(snippet.startsWith('Target tail')).toBe(true)
    expect(snippet.endsWith('…')).toBe(true)
    expect(snippet.length).toBeLessThanOrEqual(160)
  })

  it('is empty when no block links to the target', () => {
    expect(refSnippet([para(text('no link'))], target, titles)).toBe('')
  })
})

describe('RefsService.targets', () => {
  it('offers live notes and drawings matching the term, titles starting with it first', () => {
    now = 1_000
    note('n1', 'Call about onboarding')
    now = 2_000
    note('n2', 'Onboarding copy')
    now = 3_000
    const d = drawings.create('Onboarding flow')
    now = 4_000
    note('n3', 'Homepage')
    note('gone', 'Onboarding old')
    notes.remove('gone')
    expect(refs.targets('onb')).toEqual([
      { kind: 'drawing', id: d.id, title: 'Onboarding flow', color: null },
      { kind: 'note', id: 'n2', title: 'Onboarding copy', color: 'sand' },
      { kind: 'note', id: 'n1', title: 'Call about onboarding', color: 'sand' },
    ])
  })

  it('leaves out the note being written in, and treats % and _ as text', () => {
    note('a', '100% done')
    note('b', '100 things')
    expect(refs.targets('100%').map((t) => t.id)).toEqual(['a'])
    expect(refs.targets('100', 'a').map((t) => t.id)).toEqual(['b'])
  })

  it(`lists the most recent ${REF_TARGETS} for an empty term`, () => {
    for (let i = 0; i < REF_TARGETS + 3; i++) {
      now = 1_000 + i
      note(`n${i}`, `Note ${i}`)
    }
    const all = refs.targets('')
    expect(all).toHaveLength(REF_TARGETS)
    expect(all[0]?.id).toBe(`n${REF_TARGETS + 2}`)
  })
})

describe('RefsService.lookup', () => {
  it('gives the current title and state of each target, in order', () => {
    note('a', 'Plan')
    notes.update('a', { color: 'sky' })
    note('b', 'Old')
    notes.remove('b')
    const d = drawings.create('Flow')
    expect(
      refs.lookup([
        { kind: 'drawing', id: d.id },
        { kind: 'note', id: 'a' },
        { kind: 'note', id: 'b' },
        { kind: 'note', id: 'never' },
        { kind: 'drawing', id: 'a' },
      ]),
    ).toEqual([
      { kind: 'drawing', id: d.id, title: 'Flow', color: null, deleted: false },
      { kind: 'note', id: 'a', title: 'Plan', color: 'sky', deleted: false },
      { kind: 'note', id: 'b', title: 'Old', color: 'sand', deleted: true },
      { kind: 'note', id: 'never', title: '', color: null, deleted: true },
      { kind: 'drawing', id: 'a', title: '', color: null, deleted: true },
    ])
  })
})
