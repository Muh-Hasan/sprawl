import { describe, expect, it } from 'vitest'
import {
  blocksToMarkdown,
  escapeText,
  type MarkdownContext,
} from '../../../../src/main/services/export/markdown'

const ctx: MarkdownContext = {
  refTitle: (kind, id) => (id === 'gone' ? null : `${kind} ${id}`),
  fileUrl: (url) => url.replace('sprawl-file://attachment/', '../attachments/'),
}

const text = (t: string, styles: Record<string, boolean> = {}) => ({
  type: 'text',
  text: t,
  styles,
})
const block = (type: string, content: unknown[] = [], props = {}, children: unknown[] = []) => ({
  type,
  props,
  content,
  children,
})
const md = (...blocks: unknown[]) => blocksToMarkdown(blocks, ctx)

describe('blocks to markdown', () => {
  it('writes each block type', () => {
    expect(md(block('heading', [text('Plan')], { level: 1 }))).toBe('## Plan')
    expect(md(block('quote', [text('one\ntwo')]))).toBe('> one\\\n> two')
    expect(md(block('divider'))).toBe('---')
    expect(md(block('codeBlock', [text('a ``` b')], { language: 'ts' }))).toBe(
      '````ts\na ``` b\n````',
    )
    expect(md(block('file', [], { url: 'sprawl-file://attachment/f1', name: 'spec.pdf' }))).toBe(
      '[spec.pdf](../attachments/f1)',
    )
    expect(
      md(block('image', [], { url: 'sprawl-file://attachment/i1', name: 'a b.png', caption: '' })),
    ).toBe('![a b.png](../attachments/i1)')
    expect(md(block('image', [], { url: 'https://x.test/a.png', caption: 'Map' }))).toBe(
      '![Map](https://x.test/a.png)\n\n*Map*',
    )
  })

  it('writes a bookmark as its address, and an empty one as nothing', () => {
    expect(md(block('bookmark', undefined, { url: 'https://example.test/post' }))).toBe(
      '<https://example.test/post>',
    )
    expect(md(block('bookmark', undefined, { url: '' }), block('paragraph', [text('next')]))).toBe(
      'next',
    )
  })

  it('keeps list items together, numbers them and nests children', () => {
    expect(
      md(
        block('numberedListItem', [text('one')]),
        block('numberedListItem', [text('two')], {}, [block('bulletListItem', [text('inner')])]),
        block('checkListItem', [text('done')], { checked: true }),
        block('checkListItem', [text('open')], { checked: false }, [
          block('paragraph', [text('more')]),
        ]),
        block('paragraph', [text('after')]),
      ),
    ).toBe(
      [
        '1. one',
        '2. two',
        '   - inner',
        '- [x] done',
        '- [ ] open',
        '',
        '  more',
        '',
        'after',
      ].join('\n'),
    )
  })

  it('separates blocks with a blank line and drops empty paragraphs', () => {
    expect(
      md(block('paragraph', [text('a')]), block('paragraph'), block('paragraph', [text('b')])),
    ).toBe('a\n\nb')
  })

  it('writes styles, links and refs', () => {
    const line = md(
      block('paragraph', [
        text('bold ', { bold: true }),
        text('it', { italic: true }),
        text(' '),
        text('gone', { strike: true }),
        text(' '),
        text('a`b', { code: true }),
        text(' '),
        text('u', { underline: true }),
        text(' see '),
        { type: 'link', href: 'https://a.test/(x)', content: [text('docs')] },
        text(' and '),
        { type: 'ref', props: { kind: 'note', id: 'n1' } },
        { type: 'ref', props: { kind: 'drawing', id: 'gone' } },
      ]),
    )
    expect(line).toBe(
      '**bold** *it* ~~gone~~ ``a`b`` <ins>u</ins> see [docs](<https://a.test/(x)>) and [[note n1]]',
    )
  })

  it('escapes text that would read as markdown', () => {
    expect(escapeText('# not a heading')).toBe('\\# not a heading')
    expect(escapeText('1. not a list')).toBe('1\\. not a list')
    expect(escapeText('- dash')).toBe('\\- dash')
    expect(escapeText('*star* [x] <b>')).toBe('\\*star\\* \\[x\\] \\<b\\>')
    expect(escapeText('snake_case stays, _this_ not')).toBe('snake_case stays, \\_this\\_ not')
    expect(escapeText('C# and 2-3')).toBe('C# and 2-3')
  })
})
