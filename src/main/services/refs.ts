import type { NoteColor } from '@shared/constants'
import type { Backlink, RefCandidate, RefInfo, RefKind, RefTarget } from '@shared/types'
import type { DbHandle } from '../db/client'
import { deriveBody, inlineText, refTarget, type RefTitle } from '../db/derive'
import { likeEscape } from './noteList'

/** How many notes and drawings the `[[` picker lists. */
export const REF_TARGETS = 8

/** How much of the text before a link a backlink's snippet keeps, and its longest length. */
const SNIPPET_BEFORE = 40
const SNIPPET_MAX = 160

export interface RefsDeps {
  /** The open vault's database, or null before onboarding. */
  db: () => DbHandle | null
}

/**
 * Internal `[[links]]` (ARCHITECTURE §4–5): what the `[[` picker offers, and the titles pills
 * show. The links themselves are derived from a note's body when it's saved (`writeRefs`).
 */
export class RefsService {
  constructor(private readonly deps: RefsDeps) {}

  private handle(): DbHandle {
    const handle = this.deps.db()
    if (!handle) throw new Error('No vault is open')
    return handle
  }

  /**
   * The live notes and drawings whose title holds `term` (all of them for an empty term),
   * titles that start with it first, then the most recently edited. `exclude` is the note being
   * written in: a note doesn't link to itself.
   */
  targets(term: string, exclude?: string): RefCandidate[] {
    const rows = this.handle()
      .sqlite.prepare(
        `SELECT kind, id, title, color FROM (
           SELECT 'note' AS kind, id, title, color, updated_at FROM notes
           WHERE deleted_at IS NULL AND id != @exclude
           UNION ALL
           SELECT 'drawing', id, title, NULL, updated_at FROM drawings WHERE deleted_at IS NULL
         )
         WHERE title LIKE @contains ESCAPE '\\'
         ORDER BY title LIKE @starts ESCAPE '\\' DESC, updated_at DESC
         LIMIT ${REF_TARGETS}`,
      )
      .all({
        exclude: exclude ?? '',
        contains: `%${likeEscape(term.trim())}%`,
        starts: `${likeEscape(term.trim())}%`,
      }) as { kind: RefKind; id: string; title: string; color: NoteColor | null }[]
    return rows.map((row) => ({ ...row }))
  }

  /** The current title, color and state of each target, in the same order. */
  lookup(targets: readonly RefTarget[]): RefInfo[] {
    const { sqlite } = this.handle()
    const note = sqlite.prepare('SELECT title, color, deleted_at FROM notes WHERE id = ?')
    const drawing = sqlite.prepare('SELECT title, deleted_at FROM drawings WHERE id = ?')
    return targets.map(({ kind, id }) => {
      const row = (kind === 'note' ? note : drawing).get(id) as
        { title: string; color?: NoteColor; deleted_at: number | null } | undefined
      if (!row) return { kind, id, title: '', color: null, deleted: true }
      return {
        kind,
        id,
        title: row.title,
        color: row.color ?? null,
        deleted: row.deleted_at !== null,
      }
    })
  }
}

/**
 * Looks up the titles `[[links]]` read as in plain text, each target once. Deleted targets keep
 * their title (the body still says what it linked to); purged ones read as nothing.
 */
export function refTitles({ sqlite }: DbHandle): RefTitle {
  const note = sqlite.prepare('SELECT title FROM notes WHERE id = ?').pluck()
  const drawing = sqlite.prepare('SELECT title FROM drawings WHERE id = ?').pluck()
  const seen = new Map<string, string | null>()
  return (kind, id) => {
    const key = `${kind}:${id}`
    if (!seen.has(key)) {
      const title = (kind === 'note' ? note : drawing).get(id) as string | undefined
      seen.set(key, title ?? null)
    }
    return seen.get(key) ?? null
  }
}

/** Replaces a note's links with `refs` (what its body holds now). Call it inside a transaction. */
export function writeRefs({ sqlite }: DbHandle, noteId: string, refs: readonly RefTarget[]): void {
  sqlite.prepare('DELETE FROM refs WHERE from_note_id = ?').run(noteId)
  const insert = sqlite.prepare('INSERT INTO refs (from_note_id, to_kind, to_id) VALUES (?, ?, ?)')
  for (const ref of refs) insert.run(noteId, ref.kind, ref.id)
}

/**
 * A note or drawing was renamed: the notes linking to it get their plain text derived again,
 * so card previews read the new title. Their `updated_at` stays: they weren't edited. Call it
 * inside the rename's transaction.
 */
export function refreshReferrers(handle: DbHandle, target: RefTarget): void {
  const { sqlite } = handle
  const referrers = sqlite
    .prepare(
      `SELECT n.id, n.body_json FROM notes n
       JOIN refs r ON r.from_note_id = n.id
       WHERE r.to_kind = ? AND r.to_id = ?`,
    )
    .all(target.kind, target.id) as { id: string; body_json: string }[]
  if (referrers.length === 0) return
  const titles = refTitles(handle)
  const setText = sqlite.prepare('UPDATE notes SET body_text = ? WHERE id = ?')
  for (const row of referrers) {
    const blocks = parseBlocks(row.body_json)
    setText.run(deriveBody(blocks, titles).bodyText, row.id)
  }
}

/**
 * The live notes linking to `noteId`, the most recently edited first, each with the text around
 * its first link to it.
 */
export function backlinks(handle: DbHandle, noteId: string): Backlink[] {
  const rows = handle.sqlite
    .prepare(
      `SELECT n.id, n.title, n.color, n.body_json FROM notes n
       JOIN refs r ON r.from_note_id = n.id
       WHERE r.to_kind = 'note' AND r.to_id = ? AND n.deleted_at IS NULL AND n.id != ?
       ORDER BY n.updated_at DESC, n.created_at DESC`,
    )
    .all(noteId, noteId) as { id: string; title: string; color: NoteColor; body_json: string }[]
  const titles = refTitles(handle)
  const target: RefTarget = { kind: 'note', id: noteId }
  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    color: row.color,
    snippet: refSnippet(parseBlocks(row.body_json), target, titles),
  }))
}

/**
 * The text of the first block that links to `target`, as it reads with the titles filled in.
 * A long one starts a little before the link (at a word, after "…") and is cut at
 * `SNIPPET_MAX` characters.
 */
export function refSnippet(
  blocks: readonly unknown[],
  target: RefTarget,
  titles: RefTitle,
): string {
  const content = findRefBlock(blocks, target)
  if (content === null) return ''
  const text = inlineText(content, titles).replace(/\s+/g, ' ').trim()
  const at = text.indexOf(titles(target.kind, target.id) ?? '')
  let start = 0
  if (at > SNIPPET_BEFORE) {
    const space = text.lastIndexOf(' ', at - SNIPPET_BEFORE)
    start = space === -1 ? at - SNIPPET_BEFORE : space + 1
  }
  let out = text.slice(start)
  if (out.length > SNIPPET_MAX) out = `${out.slice(0, SNIPPET_MAX - 1).trimEnd()}…`
  return start > 0 ? `…${out}` : out
}

/** The inline content of the first block (in document order) holding a link to `target`. */
function findRefBlock(blocks: unknown, target: RefTarget): unknown[] | null {
  if (!Array.isArray(blocks)) return null
  for (const raw of blocks as unknown[]) {
    if (typeof raw !== 'object' || raw === null) continue
    const block = raw as { content?: unknown; children?: unknown }
    if (Array.isArray(block.content) && holdsRef(block.content, target)) return block.content
    const nested = findRefBlock(block.children, target)
    if (nested !== null) return nested
  }
  return null
}

function holdsRef(content: unknown, target: RefTarget): boolean {
  if (!Array.isArray(content)) return false
  return (content as unknown[]).some((node) => {
    const ref = refTarget(node)
    if (ref) return ref.kind === target.kind && ref.id === target.id
    return (
      typeof node === 'object' &&
      node !== null &&
      holdsRef((node as { content?: unknown }).content, target)
    )
  })
}

function parseBlocks(json: string): unknown[] {
  try {
    const blocks = JSON.parse(json) as unknown
    return Array.isArray(blocks) ? blocks : []
  } catch {
    return []
  }
}
