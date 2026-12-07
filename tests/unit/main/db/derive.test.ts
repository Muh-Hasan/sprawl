import { describe, expect, it } from 'vitest'
import { deriveBody, textToBody } from '../../../../src/main/db/derive'

const text = (t: string) => [{ type: 'text', text: t, styles: {} }]
const block = (type: string, content: unknown, extra: Record<string, unknown> = {}) => ({
  id: Math.random().toString(36),
  type,
  props: {},
  content,
  children: [],
  ...extra,
})
const check = (t: string, checked: boolean) =>
  block('checkListItem', text(t), { props: { checked } })

describe('deriveBody', () => {
  it('joins the inline text with a newline per block', () => {
    const doc = [
      block('heading', text('Plan'), { props: { level: 1 } }),
      block('paragraph', [
        { type: 'text', text: 'Read ', styles: {} },
        { type: 'text', text: 'this', styles: { bold: true } },
        { type: 'link', href: 'https://x.dev', content: text(' link') },
      ]),
      block('codeBlock', text('npm test')),
    ]
    expect(deriveBody(doc).bodyText).toBe('Plan\nRead this link\nnpm test')
  })

  it('reads a bookmark as its URL, so search finds it, and an empty one as nothing', () => {
    const doc = [
      block('paragraph', text('Read later')),
      block('bookmark', undefined, { props: { url: 'https://example.test/post' } }),
      block('bookmark', undefined, { props: { url: '' } }),
      block('paragraph', text('done')),
    ]
    expect(deriveBody(doc).bodyText).toBe(
      ['Read later', 'https://example.test/post', 'done'].join('\n'),
    )
  })

  it('walks nested children in document order', () => {
    const doc = [
      block('bulletListItem', text('parent'), {
        children: [block('bulletListItem', text('child'), { children: [check('deep', true)] })],
      }),
      block('paragraph', text('after')),
    ]
    const derived = deriveBody(doc)
    expect(derived.bodyText).toBe('parent\nchild\ndeep\nafter')
    expect(derived).toMatchObject({ checkTotal: 1, checkDone: 1 })
  })

  it('counts checklist items, done ones, and image and file blocks', () => {
    const doc = [
      check('a', true),
      check('b', false),
      check('c', true),
      block('image', undefined, { props: { url: 'sprawl-file://attachment/1' } }),
      block('file', undefined),
      block('divider', undefined),
    ]
    expect(deriveBody(doc)).toEqual({
      bodyText: 'a\nb\nc',
      checkTotal: 3,
      checkDone: 2,
      attachCount: 2,
      refs: [],
    })
  })

  it('drops empty blocks at the ends but keeps blank lines in between', () => {
    const doc = [
      block('paragraph', []),
      block('paragraph', text('one')),
      block('paragraph', []),
      block('paragraph', text('two')),
      block('paragraph', []),
    ]
    expect(deriveBody(doc).bodyText).toBe('one\n\ntwo')
  })

  it('gives nothing for an empty document and ignores junk', () => {
    const empty = { bodyText: '', checkTotal: 0, checkDone: 0, attachCount: 0, refs: [] }
    expect(deriveBody([])).toEqual(empty)
    expect(deriveBody([null, 3, 'x', { type: 'paragraph', content: 'not inline' }])).toEqual(empty)
  })

  it('round-trips a pasted body', () => {
    const { bodyJson, bodyText } = textToBody('a\n\nb')
    expect(deriveBody(JSON.parse(bodyJson) as unknown[]).bodyText).toBe(bodyText)
  })
})

describe('deriveBody refs', () => {
  const ref = (kind: string, id: unknown) => ({ type: 'ref', props: { kind, id } })
  const known: Record<string, string> = { 'note:a': 'Q4 planning', 'drawing:d': 'Onboarding flow' }
  const titles = (kind: string, id: string) => known[`${kind}:${id}`] ?? null

  it('collects links to notes and drawings, each target once, in order', () => {
    const doc = [
      block('paragraph', [ref('drawing', 'd'), { type: 'text', text: ' and ', styles: {} }]),
      block('bulletListItem', [ref('note', 'a')], {
        children: [block('paragraph', [ref('drawing', 'd'), ref('note', 'b')])],
      }),
      block('paragraph', [{ type: 'link', href: 'https://x.dev', content: [ref('note', 'a')] }]),
    ]
    expect(deriveBody(doc).refs).toEqual([
      { kind: 'drawing', id: 'd' },
      { kind: 'note', id: 'a' },
      { kind: 'note', id: 'b' },
    ])
  })

  it('ignores malformed refs', () => {
    const doc = [
      block('paragraph', [
        ref('image', 'x'),
        ref('note', ''),
        ref('note', 7),
        { type: 'ref' },
        { type: 'ref', props: null },
      ]),
    ]
    expect(deriveBody(doc).refs).toEqual([])
  })

  it('reads a link as its title in the plain text, and a missing one as nothing', () => {
    const doc = [
      block('paragraph', [
        { type: 'text', text: 'As agreed in ', styles: {} },
        ref('note', 'a'),
        { type: 'text', text: ', see ', styles: {} },
        ref('drawing', 'd'),
        ref('note', 'gone'),
        { type: 'text', text: '.', styles: {} },
      ]),
    ]
    expect(deriveBody(doc, titles).bodyText).toBe('As agreed in Q4 planning, see Onboarding flow.')
    expect(deriveBody(doc).bodyText).toBe('As agreed in , see .')
  })

  it('finds no refs once they are removed from the body', () => {
    const before = [block('paragraph', [ref('note', 'a')])]
    const after = [block('paragraph', text('plain now'))]
    expect(deriveBody(before).refs).toHaveLength(1)
    expect(deriveBody(after).refs).toEqual([])
  })
})
