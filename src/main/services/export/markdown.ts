import { refTarget, type RefTitle } from '../../db/derive'

/**
 * A note body (BlockNote JSON) as GitHub-flavored markdown, for the export (ARCHITECTURE §7).
 * Written by hand rather than with `@blocknote/server-util`: the note schema is small and fixed
 * (`shared/blocknoteSchema.ts`), and server-util would bring jsdom, React and Yjs into main.
 *
 * Paragraphs, headings (as `##`, under the note's `#` title), bullet, numbered and check lists
 * (nested by indenting), quotes, code blocks, dividers, images and files. Inline: bold, italic,
 * strike, code, underline (`<ins>`), links, and `[[links]]` as `[[Title]]`.
 */

export interface MarkdownContext {
  /** The title a `[[link]]` reads as; null (a target that's gone for good) writes nothing. */
  refTitle: RefTitle
  /** The URL an image or file block points at in the export (a vault file's relative path). */
  fileUrl: (url: string) => string
}

interface Block {
  type?: unknown
  props?: Record<string, unknown> | null
  content?: unknown
  children?: unknown
}

const LIST_TYPES = new Set(['bulletListItem', 'numberedListItem', 'checkListItem'])

export function blocksToMarkdown(blocks: readonly unknown[], ctx: MarkdownContext): string {
  return renderBlocks(blocks, ctx).join('\n').trim()
}

/** The lines of a list of sibling blocks, a blank line between them except inside a list. */
function renderBlocks(list: unknown, ctx: MarkdownContext): string[] {
  if (!Array.isArray(list)) return []
  const out: string[] = []
  let prevType: string | null = null
  let number = 0
  for (const raw of list as unknown[]) {
    if (typeof raw !== 'object' || raw === null) continue
    const block = raw as Block
    const type = typeof block.type === 'string' ? block.type : 'paragraph'
    number = type === 'numberedListItem' ? (prevType === type ? number + 1 : startOf(block)) : 0
    const lines = renderBlock(block, type, number, ctx)
    if (lines.length === 0) continue // empty paragraphs
    const tight = prevType !== null && LIST_TYPES.has(prevType) && LIST_TYPES.has(type)
    if (prevType !== null && !tight) out.push('')
    out.push(...lines)
    prevType = type
  }
  return out
}

function startOf(block: Block): number {
  const start = block.props?.['start']
  return typeof start === 'number' && Number.isInteger(start) && start >= 0 ? start : 1
}

function renderBlock(block: Block, type: string, number: number, ctx: MarkdownContext): string[] {
  const props = block.props ?? {}
  const text = (): string => inlineMarkdown(block.content, ctx)
  switch (type) {
    case 'heading':
      return withChildren(prefixed('## ', text()), block, ctx)
    case 'bulletListItem':
      return listItem('- ', text(), block, ctx)
    case 'numberedListItem':
      return listItem(`${number}. `, text(), block, ctx)
    case 'checkListItem':
      return listItem(props['checked'] === true ? '- [x] ' : '- [ ] ', text(), block, ctx)
    case 'quote':
      return withChildren(
        text()
          .split('\n')
          .map((line) => (line ? `> ${line}` : '>')),
        block,
        ctx,
      )
    case 'codeBlock':
      return withChildren(codeBlock(plainText(block.content), props['language']), block, ctx)
    case 'divider':
      return withChildren(['---'], block, ctx)
    case 'image':
      return withChildren(image(props, ctx), block, ctx)
    case 'file':
      return withChildren(file(props, ctx), block, ctx)
    case 'bookmark': {
      // A bookmark is its page's address, as an autolink.
      const url = props['url']
      return withChildren(typeof url === 'string' && url ? [`<${url}>`] : [], block, ctx)
    }
    default: {
      const body = text()
      return withChildren(body.trim() === '' ? [] : prefixed('', body), block, ctx)
    }
  }
}

/** A list item: its marker, its text, and its nested blocks indented under the text. */
function listItem(marker: string, text: string, block: Block, ctx: MarkdownContext): string[] {
  const indent = ' '.repeat(marker === '- [x] ' || marker === '- [ ] ' ? 2 : marker.length)
  const lines = prefixed(marker, text, indent)
  const children = renderBlocks(block.children, ctx)
  if (children.length > 0) {
    // A nested list stays tight; anything else nested needs a blank line before it.
    const first = (block.children as Block[]).find((c) => typeof c === 'object' && c !== null)
    if (!LIST_TYPES.has(String(first?.type))) lines.push('')
    lines.push(...children.map((line) => (line ? indent + line : '')))
  }
  return lines
}

/** A block's own lines, then its nested blocks (outside a list there's nothing to nest them in). */
function withChildren(lines: string[], block: Block, ctx: MarkdownContext): string[] {
  const children = renderBlocks(block.children, ctx)
  if (children.length === 0) return lines
  return lines.length === 0 ? children : [...lines, '', ...children]
}

/** `text` after `prefix`, its later lines (hard breaks) under it at `indent`. */
function prefixed(prefix: string, text: string, indent = ''): string[] {
  const [first = '', ...rest] = text.split('\n')
  return [prefix + first, ...rest.map((line) => indent + line)].map((line) => line.trimEnd())
}

function codeBlock(code: string, language: unknown): string[] {
  const longest = Math.max(2, ...[...code.matchAll(/`+/g)].map((m) => m[0].length))
  const fence = '`'.repeat(longest + 1)
  const lang = typeof language === 'string' && /^[\w+#.-]+$/.test(language) ? language : ''
  return [fence + lang, ...code.split('\n'), fence]
}

function image(props: Record<string, unknown>, ctx: MarkdownContext): string[] {
  const url = typeof props['url'] === 'string' ? props['url'] : ''
  const name = typeof props['name'] === 'string' ? props['name'] : ''
  const caption = typeof props['caption'] === 'string' ? props['caption'].trim() : ''
  if (!url) return []
  const lines = [`![${escapeText(caption || name)}](${destination(ctx.fileUrl(url))})`]
  if (caption) lines.push('', `*${escapeText(caption)}*`)
  return lines
}

function file(props: Record<string, unknown>, ctx: MarkdownContext): string[] {
  const url = typeof props['url'] === 'string' ? props['url'] : ''
  const name = typeof props['name'] === 'string' && props['name'] ? props['name'] : 'File'
  if (!url) return []
  return [`[${escapeText(name)}](${destination(ctx.fileUrl(url))})`]
}

/** A link destination; wrapped in `<>` when it holds spaces or parentheses. */
function destination(url: string): string {
  return /[\s()<>]/.test(url) ? `<${url.replace(/[<>]/g, encodeURIComponent)}>` : url
}

// --- inline ------------------------------------------------------------------------------

interface Styles {
  bold?: unknown
  italic?: unknown
  underline?: unknown
  strike?: unknown
  code?: unknown
}

/**
 * Inline content as markdown. A hard break (Shift+Enter) ends its line with a backslash; the
 * block indents the lines after it.
 */
export function inlineMarkdown(content: unknown, ctx: MarkdownContext): string {
  return inlineRuns(content, ctx).replace(/\n/g, '\\\n')
}

function inlineRuns(content: unknown, ctx: MarkdownContext): string {
  if (!Array.isArray(content)) return ''
  let out = ''
  for (const node of content as unknown[]) {
    if (typeof node !== 'object' || node === null) continue
    const ref = refTarget(node)
    if (ref) {
      const title = ctx.refTitle(ref.kind, ref.id)
      if (title) out += `[[${title.replace(/[[\]]/g, '')}]]`
      continue
    }
    const n = node as { type?: unknown; text?: unknown; styles?: Styles; href?: unknown }
    if (n.type === 'link' && typeof n.href === 'string') {
      const label = inlineRuns((node as { content?: unknown }).content, ctx)
      out += `[${label || escapeText(n.href)}](${destination(n.href)})`
    } else if (typeof n.text === 'string') {
      out += styled(n.text, n.styles ?? {})
    }
  }
  return out
}

/** One text run with its styles, the markers kept off the run's outer spaces. */
function styled(text: string, styles: Styles): string {
  const lead = /^\s*/.exec(text)?.[0] ?? ''
  const trail = text.length > lead.length ? (/\s*$/.exec(text)?.[0] ?? '') : ''
  const core = text.slice(lead.length, text.length - trail.length)
  if (core === '') return text
  let md = styles.code === true ? inlineCode(core) : escapeText(core)
  if (styles.strike === true) md = `~~${md}~~`
  if (styles.italic === true) md = `*${md}*`
  if (styles.bold === true) md = `**${md}**`
  if (styles.underline === true) md = `<ins>${md}</ins>`
  return lead + md + trail
}

function inlineCode(code: string): string {
  const longest = Math.max(0, ...[...code.matchAll(/`+/g)].map((m) => m[0].length))
  const fence = '`'.repeat(longest + 1)
  const pad = code.startsWith('`') || code.endsWith('`') ? ' ' : ''
  return fence + pad + code + pad + fence
}

/**
 * Text that markdown would read as syntax, escaped: emphasis, code, links, HTML, and what
 * starts a line as a heading, list, quote or rule. An `_` inside a word stays as it is.
 */
export function escapeText(text: string): string {
  return text
    .replace(/[\\`*[\]<>~]/g, '\\$&')
    .replace(/(^|[^\p{L}\p{N}])_|_(?=$|[^\p{L}\p{N}])/gu, (m) => m.replace('_', '\\_'))
    .replace(/^(\s*)([#+-])(?=\s|$)/gm, '$1\\$2')
    .replace(/^(\s*)(\d+)([.)])(?=\s|$)/gm, '$1$2\\$3')
    .replace(/^(\s*)-(?=-{2,}\s*$)/gm, '$1\\-')
}

/** The plain text of inline content (code blocks: no escaping). */
function plainText(content: unknown): string {
  if (!Array.isArray(content)) return ''
  return (content as { text?: unknown }[])
    .map((node) => (typeof node?.text === 'string' ? node.text : ''))
    .join('')
}
