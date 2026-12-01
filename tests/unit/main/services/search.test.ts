import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { SearchResult } from '../../../../src/shared/types'
import { migrate, openDatabase, type DbHandle } from '../../../../src/main/db/client'
import { MIGRATIONS } from '../../../../src/main/db/migrations'
import { CanvasService } from '../../../../src/main/services/canvas'
import { DrawingsService } from '../../../../src/main/services/drawings'
import { LogService } from '../../../../src/main/services/log'
import { NotesService, PURGE_AFTER_MS } from '../../../../src/main/services/notes'
import { SearchService } from '../../../../src/main/services/search'
import {
  fold,
  markWords,
  queryTerms,
  snippet,
  toFtsQuery,
} from '../../../../src/main/services/searchText'

let handle: DbHandle
let now = 1_000
let notes: NotesService
let drawings: DrawingsService
let log: LogService
let canvas: CanvasService
let search: SearchService

beforeEach(() => {
  handle = openDatabase(':memory:')
  now = 1_000
  const deps = { db: () => handle, now: () => now }
  notes = new NotesService(deps)
  drawings = new DrawingsService(deps)
  log = new LogService(deps)
  canvas = new CanvasService(deps)
  search = new SearchService({ db: () => handle })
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
const body = (...lines: string[]) => JSON.stringify(lines.map((l) => para(text(l))))

const scene = (...elements: Record<string, unknown>[]) =>
  JSON.stringify({ elements, appState: {}, files: {} })
const textEl = (t: string, over: Record<string, unknown> = {}) => ({
  type: 'text',
  text: t,
  originalText: t,
  ...over,
})

/** The ids found for a query, as `kind:id`. */
const found = (q: string): string[] => search.query(q).map((r) => `${r.kind}:${r.id}`)
const note = (id: string, title: string) => notes.create({ id, title, color: 'sand' })
const indexRows = () =>
  handle.sqlite.prepare('SELECT kind, ref_id FROM search_index ORDER BY kind, ref_id').all()

describe('the FTS query', () => {
  it('matches every word as a prefix', () => {
    expect(toFtsQuery('bank call')).toBe('"bank"* "call"*')
  })

  it('treats quotes, operators and other syntax as plain text', () => {
    expect(toFtsQuery('say "hi')).toBe('"say"* "hi"*')
    expect(toFtsQuery('a AND b OR NOT c NEAR')).toBe('"a"* "AND"* "b"* "OR"* "NOT"* "c"* "NEAR"*')
    expect(toFtsQuery('title:x (y) -z ^w')).toBe('"title"* "x"* "y"* "z"* "w"*')
    expect(toFtsQuery("don't_stop")).toBe('"don"* "t"* "stop"*')
  })

  it('keeps letters from any script, with their accents', () => {
    expect(toFtsQuery('café 東京 ٣٤')).toBe('"café"* "東京"* "٣٤"*')
  })

  it('is null when there is no word to look for', () => {
    expect(toFtsQuery('')).toBeNull()
    expect(toFtsQuery('  *** "" ')).toBeNull()
  })

  it('looks for the first 16 words at most', () => {
    const many = Array.from({ length: 20 }, (_, i) => `w${i}`).join(' ')
    expect(toFtsQuery(many)?.split(' ')).toHaveLength(16)
  })

  it('never breaks the index for odd input', () => {
    note('n1', 'Plain')
    for (const q of ['"', '*', 'NEAR(', '^', 'a:"b', '\\', '(((', ')', '-', 'AND', '%_']) {
      expect(() => search.query(q)).not.toThrow()
    }
  })
})

describe('folding', () => {
  it('drops case and the accents of Latin letters', () => {
    expect(fold('CAFÉ')).toBe('cafe')
    expect(fold('Résumé')).toBe('resume')
    expect(queryTerms('Crème brûlée!')).toEqual(['creme', 'brulee'])
  })

  it('keeps the marks other scripts spell with', () => {
    expect(fold('हिंदी')).toBe('हिंदी')
  })
})

describe('marked titles', () => {
  it('mark every word a term starts', () => {
    expect(markWords('Call the bank, then the banker', ['ban'])).toEqual([
      { text: 'Call the ', hit: false },
      { text: 'bank', hit: true },
      { text: ', then the ', hit: false },
      { text: 'banker', hit: true },
    ])
  })

  it('match without case or accents, keeping the text as written', () => {
    expect(markWords('Café Résumé', queryTerms('cafe RES'))).toEqual([
      { text: 'Café', hit: true },
      { text: ' ', hit: false },
      { text: 'Résumé', hit: true },
    ])
  })

  it("don't mark a term in the middle of a word", () => {
    expect(markWords('Embankment', ['bank'])).toEqual([{ text: 'Embankment', hit: false }])
  })

  it('are empty for an empty title', () => {
    expect(markWords('', ['x'])).toEqual([])
  })
})

describe('snippets', () => {
  const words = (from: number, to: number) =>
    Array.from({ length: to - from }, (_, i) => `w${from + i}`).join(' ')

  it('give short text whole, on one line', () => {
    expect(snippet('Ask the bank\n\nabout   fees', ['bank'])).toEqual([
      { text: 'Ask the ', hit: false },
      { text: 'bank', hit: true },
      { text: ' about fees', hit: false },
    ])
  })

  it('keep 16 words, starting three before the match, marking where text was cut', () => {
    const text = `${words(0, 30)} target ${words(30, 60)}`
    expect(snippet(text, ['target'])).toEqual([
      { text: '…w27 w28 w29 ', hit: false },
      { text: 'target', hit: true },
      { text: ` ${words(30, 42)}…`, hit: false },
    ])
  })

  it('end at the end of the text rather than come up short', () => {
    const text = `${words(0, 30)} target w30`
    expect(snippet(text, ['target'])).toEqual([
      { text: `…${words(16, 30)} `, hit: false },
      { text: 'target', hit: true },
      { text: ' w30', hit: false },
    ])
  })

  it('pick the stretch holding the most different terms', () => {
    const text = `alpha ${words(0, 30)} alpha beta ${words(30, 40)}`
    expect(snippet(text, ['alpha', 'beta'])[1]).toEqual({ text: 'alpha', hit: true })
    expect(snippet(text, ['alpha', 'beta'])[0]).toEqual({ text: '…w26 w27 w28 w29 ', hit: false })
  })

  it('give the start of the text when nothing in it matches', () => {
    expect(snippet(words(0, 20), ['zzz'])).toEqual([{ text: `${words(0, 16)}…`, hit: false }])
  })

  it('are empty for text with no words', () => {
    expect(snippet('', ['x'])).toEqual([])
    expect(snippet(' — ', ['x'])).toEqual([])
  })
})

describe('index upkeep: notes', () => {
  it('indexes a new note by its title', () => {
    note('n1', 'Call the bank')
    expect(found('bank')).toEqual(['note:n1'])
  })

  it('follows body and title edits', () => {
    note('n1', 'Groceries')
    notes.update('n1', { bodyJson: body('oat milk', 'lemons') })
    expect(found('lemon')).toEqual(['note:n1'])
    notes.update('n1', { bodyJson: body('just bread') })
    expect(found('lemon')).toEqual([])
    expect(found('bread')).toEqual(['note:n1'])
    notes.update('n1', { title: 'Shopping' })
    expect(found('groceries')).toEqual([])
    expect(found('shopping bread')).toEqual(['note:n1'])
  })

  it('keeps one row per note through every change', () => {
    note('n1', 'One')
    notes.update('n1', { title: 'Two', bodyJson: body('x') })
    notes.update('n1', { dueDay: '2026-12-01' })
    const link = notes.addLink('n1', 'https://example.com', null)
    notes.updateLink(link.id, { label: 'Example' })
    notes.removeLink(link.id)
    expect(indexRows()).toEqual([{ kind: 'note', ref_id: 'n1' }])
  })

  it("finds a note by its links' labels and URLs", () => {
    note('n1', 'Reading')
    const link = notes.addLink('n1', 'https://sqlite.org/fts5.html', 'Full text docs')
    expect(found('sqlite')).toEqual(['note:n1'])
    expect(found('docs')).toEqual(['note:n1'])
    notes.updateLink(link.id, { label: 'Manual' })
    expect(found('docs')).toEqual([])
    expect(found('manual')).toEqual(['note:n1'])
    notes.removeLink(link.id)
    expect(found('sqlite')).toEqual([])
    expect(found('reading')).toEqual(['note:n1'])
  })

  it('drops deleted notes from the index, and adds them back once restored', () => {
    note('n1', 'Call the bank')
    notes.remove('n1')
    expect(found('bank')).toEqual([])
    expect(indexRows()).toEqual([])
    notes.restore('n1')
    expect(found('bank')).toEqual(['note:n1'])
  })

  it('drops the row when a note is purged, links and all', () => {
    note('n1', 'Call the bank')
    notes.addLink('n1', 'https://bank.example', 'Bank')
    notes.remove('n1')
    now += PURGE_AFTER_MS + 1
    notes.purge()
    expect(indexRows()).toEqual([])
  })

  it('indexes copies, notes made on the canvas, and notes deleted there', () => {
    note('n1', 'Call the bank')
    notes.addLink('n1', 'https://bank.example', null)
    const copy = notes.duplicate('n1')
    expect(found('bank').sort()).toEqual([`note:${copy.id}`, 'note:n1'].sort())
    canvas.apply([
      {
        op: 'create',
        item: {
          id: 'c1',
          kind: 'note',
          refId: 'n2',
          url: null,
          title: null,
          x: 0,
          y: 0,
          w: 220,
          h: 96,
          z: 1,
        },
        note: { id: 'n2', title: 'Canvas idea', color: 'sage' },
      },
    ])
    expect(search.query('idea')).toMatchObject([{ kind: 'note', id: 'n2', onCanvas: true }])
    canvas.apply([{ op: 'delete', id: 'c1' }])
    expect(found('idea')).toEqual([])
  })

  it('reads a [[link]] as its target, and follows the target being renamed', () => {
    note('a', 'Homepage redo')
    note('b', 'Q4 planning')
    notes.update('a', { bodyJson: JSON.stringify([para(text('See '), ref('note', 'b'))]) })
    expect(found('q4').sort()).toEqual(['note:a', 'note:b'])
    notes.update('b', { title: 'Roadmap' })
    expect(found('q4')).toEqual([])
    expect(found('roadmap').sort()).toEqual(['note:a', 'note:b'])
  })

  it('finds done notes too', () => {
    note('n1', 'Call the bank')
    notes.setDone('n1', true)
    expect(search.query('bank')).toMatchObject([{ kind: 'note', id: 'n1', doneAt: now }])
  })
})

describe('index upkeep: drawings', () => {
  it("indexes a drawing's title and the text drawn in it", () => {
    const d = drawings.create('Onboarding flow')
    expect(found('onboarding')).toEqual([`drawing:${d.id}`])
    drawings.save(
      d.id,
      scene(textEl('Sign up'), { type: 'rectangle' }, textEl('Verify email')),
      null,
    )
    expect(found('verify')).toEqual([`drawing:${d.id}`])
    drawings.save(d.id, scene(textEl('Sign up')), null)
    expect(found('verify')).toEqual([])
    drawings.rename(d.id, 'Signup journey')
    expect(found('onboarding')).toEqual([])
    expect(found('journey sign')).toEqual([`drawing:${d.id}`])
  })

  it('skips deleted elements and reads wrapped text as typed', () => {
    const d = drawings.create('Sketch')
    drawings.save(
      d.id,
      scene(
        textEl('erased words', { isDeleted: true }),
        textEl('long\nwrapped', { originalText: 'long wrapped' }),
      ),
      null,
    )
    expect(found('erased')).toEqual([])
    expect(search.query('wrapped')).toMatchObject([
      { kind: 'drawing', snippet: [{ text: 'long ' }, { text: 'wrapped', hit: true }] },
    ])
  })

  it('copes with a scene that is not JSON', () => {
    const d = drawings.create('Broken')
    drawings.save(d.id, 'not json', null)
    expect(found('broken')).toEqual([`drawing:${d.id}`])
  })

  it('leaves out deleted drawings, finds restored ones, and forgets purged ones', () => {
    const d = drawings.create('Onboarding flow')
    const copy = drawings.duplicate(d.id)
    drawings.remove(d.id)
    expect(found('onboarding')).toEqual([`drawing:${copy.id}`])
    drawings.restore(d.id)
    expect(found('onboarding')).toHaveLength(2)
    drawings.remove(d.id)
    now += PURGE_AFTER_MS + 1
    notes.purge()
    expect(indexRows()).toEqual([{ kind: 'drawing', ref_id: copy.id }])
  })
})

describe('index upkeep: the daily log', () => {
  it('indexes manual entries as they are written, edited and removed', () => {
    const entry = log.addManual('2026-11-25', 'Talked to the dentist')
    expect(search.query('dentist')).toMatchObject([
      { kind: 'log', id: entry.id, day: '2026-11-25' },
    ])
    log.update(entry.id, { text: 'Talked to the plumber' })
    expect(found('dentist')).toEqual([])
    expect(found('plumber')).toEqual([`log:${entry.id}`])
    log.remove(entry.id)
    expect(found('plumber')).toEqual([])
  })

  it("doesn't index done entries (the note itself is found)", () => {
    note('n1', 'Call the bank')
    notes.setDone('n1', true)
    expect(indexRows()).toEqual([{ kind: 'note', ref_id: 'n1' }])
  })
})

describe('search results', () => {
  it('come grouped: notes, then drawings, then log entries', () => {
    log.addManual('2026-11-25', 'budget call')
    const d = drawings.create('Budget map')
    note('n1', 'Budget')
    expect(search.query('budget').map((r) => r.kind)).toEqual(['note', 'drawing', 'log'])
    expect(found('budget')).toContain(`drawing:${d.id}`)
  })

  it('rank a title match above a body match, then the most recently edited', () => {
    note('body', 'Errands')
    notes.update('body', { bodyJson: body('ring the bank about the card') })
    now = 2_000
    note('old', 'Bank letters')
    now = 3_000
    note('new', 'Bank holidays')
    expect(found('bank')).toEqual(['note:new', 'note:old', 'note:body'])
    // A retitle of the same length keeps the scores tied (bm25 weighs the whole row's length).
    notes.update('old', { title: 'Bank notices' })
    expect(found('bank')).toEqual(['note:old', 'note:new', 'note:body'])
  })

  it('mark the matched words in the title and the snippet', () => {
    note('n1', 'Call the bank')
    notes.update('n1', { bodyJson: body('Ask the bank about fees', 'and the card') })
    const [hit] = search.query('ban') as [Extract<SearchResult, { kind: 'note' }>]
    expect(hit.title).toBe('Call the bank')
    expect(hit.titleSpans).toEqual([
      { text: 'Call the ', hit: false },
      { text: 'bank', hit: true },
    ])
    expect(hit.snippet).toEqual([
      { text: 'Ask the ', hit: false },
      { text: 'bank', hit: true },
      { text: ' about fees and the card', hit: false },
    ])
  })

  it('give the start of the body as the snippet when only the title matched', () => {
    note('n1', 'Groceries')
    notes.update('n1', { bodyJson: body('oat milk') })
    expect(search.query('groc')[0]?.snippet).toEqual([{ text: 'oat milk', hit: false }])
  })

  it('ignore accents and case', () => {
    note('n1', 'Café Résumé')
    expect(found('cafe resume')).toEqual(['note:n1'])
    expect(found('CAFÉ')).toEqual(['note:n1'])
  })

  it('need every word', () => {
    note('n1', 'Call the bank')
    note('n2', 'Call mum')
    expect(found('call bank')).toEqual(['note:n1'])
  })

  it('give each group its own limit', () => {
    for (let i = 0; i < 12; i++) note(`n${i}`, `Plan ${i}`)
    for (let i = 0; i < 3; i++) drawings.create(`Plan sketch ${i}`)
    const results = search.query('plan', 5)
    expect(results.filter((r) => r.kind === 'note')).toHaveLength(5)
    expect(results.filter((r) => r.kind === 'drawing')).toHaveLength(3)
    expect(search.query('plan').filter((r) => r.kind === 'note')).toHaveLength(8)
  })

  it('are empty for a query with no words', () => {
    note('n1', 'Call the bank')
    expect(search.query('  ')).toEqual([])
  })

  it('throw with no vault open', () => {
    expect(() => new SearchService({ db: () => null }).query('x')).toThrow('No vault is open')
  })
})

describe('the migration', () => {
  it('indexes what an older vault already holds', () => {
    const sqlite = new Database(':memory:')
    try {
      const before = MIGRATIONS.findIndex((m) => m.name === '0002_search_index')
      for (const m of MIGRATIONS.slice(0, before)) sqlite.exec(m.sql)
      sqlite.pragma(`user_version = ${before}`)
      sqlite.exec(`
        INSERT INTO notes (id, title, color, body_text, created_at, updated_at)
          VALUES ('n1', 'Call the bank', 'sand', 'about fees', 1, 1);
        INSERT INTO note_links (id, note_id, url, label, position)
          VALUES ('l1', 'n1', 'https://bank.example', 'Statements', 0);
        INSERT INTO drawings (id, title, scene_json, created_at, updated_at)
          VALUES ('d1', 'Flow', '{"elements":[{"type":"text","text":"Checkout"}]}', 1, 1);
        INSERT INTO log_entries (id, day, at, kind, text, created_at)
          VALUES ('e1', '2026-11-25', 1, 'manual', 'Dentist at noon', 1),
                 ('e2', '2026-11-25', 2, 'done', 'Call the bank', 2);
      `)
      migrate(sqlite)
      const rows = sqlite
        .prepare('SELECT kind, ref_id, title, body FROM search_index ORDER BY kind')
        .all()
      expect(rows).toEqual([
        { kind: 'drawing', ref_id: 'd1', title: 'Flow', body: 'Checkout' },
        { kind: 'log', ref_id: 'e1', title: '', body: 'Dentist at noon' },
        {
          kind: 'note',
          ref_id: 'n1',
          title: 'Call the bank',
          body: 'about fees\nStatements https://bank.example',
        },
      ])
    } finally {
      sqlite.close()
    }
  })
})

describe('speed', () => {
  /**
   * 5,000 notes of made-up words (about 1,900 of them), as common as words are in real writing
   * (Zipf): a few are in nearly every note, most in a handful. Seeded, so every run is the same.
   */
  function seedNotes(count: number): string[] {
    let seed = 7
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    const syllables = 'ka lo mi ne ru sa to vi be do fa gu'.split(' ')
    // Shuffled, so the common words don't all share their first letters.
    const vocabulary = syllables
      .flatMap((a) => syllables.flatMap((b) => [a + b, ...syllables.map((c) => a + b + c)]))
      .map((word) => ({ word, key: random() }))
      .sort((a, b) => a.key - b.key)
      .map(({ word }) => word)
    const cumulative: number[] = []
    let total = 0
    for (let rank = 0; rank < vocabulary.length; rank++) cumulative.push((total += 1 / (rank + 1)))
    const word = () => {
      const target = random() * total
      let lo = 0
      let hi = cumulative.length - 1
      while (lo < hi) {
        const mid = (lo + hi) >> 1
        if (cumulative[mid]! < target) lo = mid + 1
        else hi = mid
      }
      return vocabulary[lo]!
    }
    const words = (n: number) => Array.from({ length: n }, word).join(' ')
    const insert = handle.sqlite.prepare(
      `INSERT INTO notes (id, title, color, body_text, created_at, updated_at)
       VALUES (?, ?, 'sand', ?, ?, ?)`,
    )
    handle.sqlite.transaction(() => {
      for (let i = 0; i < count; i++) {
        insert.run(`n${i}`, words(3), [words(40), words(40), words(40)].join(' '), i, i)
      }
    })()
    return vocabulary
  }

  it('answers in under 50ms with 5,000 notes', () => {
    const vocabulary = seedNotes(5_000)
    const [common, second, third] = vocabulary as [string, string, string]
    const queries = [
      vocabulary[0]!.slice(0, 1), // the first letter typed: matches nearly every note
      common.slice(0, 2),
      common, // in nearly every note
      `${common} ${second} ${third}`,
      `${vocabulary[200]!} ${vocabulary[900]!}`,
      vocabulary[1_800]!, // rare
      'zzz', // nothing
    ]
    // The median of a few runs, so a hiccup from tests running alongside doesn't count.
    const timings: Record<string, number> = {}
    for (const q of queries) {
      search.query(q) // warm the statement cache
      const runs = Array.from({ length: 9 }, () => {
        const start = performance.now()
        search.query(q)
        return performance.now() - start
      }).sort((a, b) => a - b)
      timings[q] = Math.round(runs[4]! * 10) / 10
    }
    console.info('search timings (ms):', timings)
    for (const ms of Object.values(timings)) expect(ms).toBeLessThan(50)
    expect(search.query(common).filter((r) => r.kind === 'note')).toHaveLength(8)
  })
})
