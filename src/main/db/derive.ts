import { nanoid } from 'nanoid'
import { REF_KINDS, type RefKind, type RefTarget } from '@shared/types'

/**
 * Fields derived from a note's body on save (ARCHITECTURE §4): the plain text (for the card
 * preview and, from phase 10, search), the checklist and attachment counts for the card chips,
 * and the `[[links]]` (the `ref` inline nodes) for the `refs` table.
 */

/**
 * The title a `[[link]]` reads as in the plain text, so a card's preview says what it links
 * to. Null (a target that's gone for good) reads as nothing.
 */
export type RefTitle = (kind: RefKind, id: string) => string | null

const NO_TITLES: RefTitle = () => null

export interface DerivedBody {
  /** The BlockNote document as JSON. */
  bodyJson: string
  /** The plain text, one line per block. */
  bodyText: string
}

export interface DerivedFields {
  bodyText: string
  checkTotal: number
  checkDone: number
  /** Image and file blocks. */
  attachCount: number
  /** The `[[links]]`, each target once, in the order they first appear. */
  refs: RefTarget[]
}

/** The parts of a BlockNote block that derivation reads. Anything else is ignored. */
interface BlockLike {
  type?: unknown
  props?: { checked?: unknown; url?: unknown } | null
  content?: unknown
  children?: unknown
}

const ATTACHMENT_BLOCKS = new Set(['image', 'file'])

/** The target of a `ref` inline node, or null for anything else (or a malformed one). */
export function refTarget(node: unknown): RefTarget | null {
  if (typeof node !== 'object' || node === null) return null
  const n = node as { type?: unknown; props?: { kind?: unknown; id?: unknown } | null }
  if (n.type !== 'ref') return null
  const kind = n.props?.kind
  const id = n.props?.id
  if (!REF_KINDS.includes(kind as RefKind) || typeof id !== 'string' || id === '') return null
  return { kind: kind as RefKind, id }
}

/**
 * The text of a block's inline content: text runs, link text and custom inline content. A
 * `[[link]]` reads as its target's title.
 */
export function inlineText(content: unknown, title: RefTitle = NO_TITLES): string {
  if (!Array.isArray(content)) return ''
  let out = ''
  for (const node of content as unknown[]) {
    if (typeof node !== 'object' || node === null) continue
    const ref = refTarget(node)
    if (ref) {
      out += title(ref.kind, ref.id) ?? ''
      continue
    }
    const n = node as { type?: unknown; text?: unknown; content?: unknown }
    if (typeof n.text === 'string') out += n.text
    else if (n.content !== undefined) out += inlineText(n.content, title)
  }
  return out
}

/**
 * Walks a BlockNote document (blocks and their nested children) and derives its fields. `title`
 * gives the titles `[[links]]` read as in the plain text.
 */
export function deriveBody(blocks: readonly unknown[], title: RefTitle = NO_TITLES): DerivedFields {
  const lines: string[] = []
  let checkTotal = 0
  let checkDone = 0
  let attachCount = 0
  const refs = new Map<string, RefTarget>()

  const walk = (list: unknown): void => {
    if (!Array.isArray(list)) return
    for (const raw of list as unknown[]) {
      if (typeof raw !== 'object' || raw === null) continue
      const block = raw as BlockLike
      if (block.type === 'checkListItem') {
        checkTotal++
        if (block.props?.checked === true) checkDone++
      }
      if (typeof block.type === 'string' && ATTACHMENT_BLOCKS.has(block.type)) attachCount++
      // Blocks without inline content (divider, image, file) add no line; a bookmark adds its
      // URL, so search finds it.
      if (block.type === 'bookmark' && typeof block.props?.url === 'string' && block.props.url) {
        lines.push(block.props.url)
      } else if (Array.isArray(block.content)) {
        lines.push(inlineText(block.content, title))
        collectRefs(block.content, refs)
      }
      walk(block.children)
    }
  }
  walk(blocks)

  // Empty paragraphs at either end (BlockNote keeps a trailing one) aren't part of the text.
  while (lines.length > 0 && lines[0]?.trim() === '') lines.shift()
  while (lines.length > 0 && lines.at(-1)?.trim() === '') lines.pop()
  return {
    bodyText: lines.join('\n'),
    checkTotal,
    checkDone,
    attachCount,
    refs: [...refs.values()],
  }
}

/** Adds the `ref` nodes of some inline content (links included) to `into`, keyed by target. */
function collectRefs(content: unknown, into: Map<string, RefTarget>): void {
  if (!Array.isArray(content)) return
  for (const node of content as unknown[]) {
    const ref = refTarget(node)
    if (ref) {
      const key = `${ref.kind}:${ref.id}`
      if (!into.has(key)) into.set(key, ref)
    } else if (typeof node === 'object' && node !== null) {
      collectRefs((node as { content?: unknown }).content, into)
    }
  }
}

/** Plain text (a paste) as a BlockNote document: one paragraph per line. */
export function textToBody(text: string): DerivedBody {
  const lines = text.replace(/\r\n?/g, '\n').split('\n')
  while (lines.length > 0 && lines.at(-1)?.trim() === '') lines.pop()
  const blocks = lines.map((line) => ({
    id: nanoid(),
    type: 'paragraph',
    props: {},
    content: line === '' ? [] : [{ type: 'text', text: line, styles: {} }],
    children: [],
  }))
  return { bodyJson: JSON.stringify(blocks), bodyText: lines.join('\n') }
}

/**
 * A note that is one file block (a file dropped on the canvas): the block points at the
 * attachment's URL and shows its name. A file block has no text, so the body text is empty.
 */
export function fileToBody(file: { url: string; name: string }): DerivedBody {
  const block = {
    id: nanoid(),
    type: 'file',
    props: { url: file.url, name: file.name },
    children: [],
  }
  return { bodyJson: JSON.stringify([block]), bodyText: '' }
}

/** The text of the first checklist item that isn't ticked, for a reminder's "Next:" (or null). */
export function firstOpenCheckItem(blocks: readonly unknown[]): string | null {
  const find = (list: unknown): string | null => {
    if (!Array.isArray(list)) return null
    for (const raw of list as unknown[]) {
      if (typeof raw !== 'object' || raw === null) continue
      const block = raw as BlockLike
      if (block.type === 'checkListItem' && block.props?.checked !== true) {
        const text = inlineText(block.content).trim()
        if (text !== '') return text
      }
      const nested = find(block.children)
      if (nested !== null) return nested
    }
    return null
  }
  return find(blocks)
}
