import type { DbHandle } from '../../db/client'
import type { LogLine, NoteForExport } from './documents'

/**
 * The rows an export writes, read in one transaction by the caller, so the files are one
 * consistent moment of the vault (ARCHITECTURE §7).
 */

type Sqlite = DbHandle['sqlite']

export interface Snapshot extends Lookups {
  notes: NoteForExport[]
  drawings: { title: string; sceneJson: string; thumb: Buffer | null }[]
  /** Each day's entries, in day and time order. */
  log: Map<string, LogLine[]>
}

/** What a note's body points at: its files and its `[[links]]`. */
export interface Lookups {
  /** Attachment id → its path in the vault (and in a vault export). */
  attachments: Map<string, string>
  /** `kind:id` → title, deleted targets included, for `[[links]]`. */
  titles: Map<string, string>
}

/** Everything a vault export writes: live notes and drawings, the log, the lookups. */
export function readSnapshot(sqlite: Sqlite): Snapshot {
  const drawings = (
    sqlite
      .prepare(
        `SELECT title, scene_json, thumb_png FROM drawings
         WHERE deleted_at IS NULL ORDER BY created_at, id`,
      )
      .all() as { title: string; scene_json: string; thumb_png: Buffer | null }[]
  ).map((r) => ({ title: r.title, sceneJson: r.scene_json, thumb: r.thumb_png }))

  const log = new Map<string, LogLine[]>()
  const logRows = sqlite
    .prepare(
      `SELECT e.day, e.at, e.kind, e.text, n.title AS note_title
       FROM log_entries e
       LEFT JOIN notes n ON n.id = e.note_id AND n.deleted_at IS NULL
       ORDER BY e.day, e.at, e.created_at`,
    )
    .all() as { day: string; at: number; kind: string; text: string; note_title: string | null }[]
  for (const row of logRows) {
    const list = log.get(row.day) ?? []
    list.push({ at: row.at, kind: row.kind, text: row.text, noteTitle: row.note_title })
    log.set(row.day, list)
  }

  return { notes: readNotes(sqlite), drawings, log, ...readLookups(sqlite) }
}

/** One live note and its lookups, or a null note when it's missing or deleted. */
export function readNoteSnapshot(
  sqlite: Sqlite,
  id: string,
): Lookups & { note: NoteForExport | null } {
  return { note: readNotes(sqlite, id)[0] ?? null, ...readLookups(sqlite) }
}

/** Live notes, oldest first: every one, or only `id`. */
function readNotes(sqlite: Sqlite, id?: string): NoteForExport[] {
  const one = id !== undefined
  const args = one ? [id] : []

  const links = new Map<string, { url: string; label: string | null }[]>()
  const linkRows = sqlite
    .prepare(
      `SELECT note_id, url, label FROM note_links ${one ? 'WHERE note_id = ?' : ''}
       ORDER BY note_id, position`,
    )
    .all(...args) as { note_id: string; url: string; label: string | null }[]
  for (const row of linkRows) {
    const list = links.get(row.note_id) ?? []
    list.push({ url: row.url, label: row.label })
    links.set(row.note_id, list)
  }

  return (
    sqlite
      .prepare(
        `SELECT id, title, body_json, color, due_day, due_time, remind, done_at, created_at,
                updated_at
         FROM notes WHERE deleted_at IS NULL ${one ? 'AND id = ?' : ''}
         ORDER BY created_at, id`,
      )
      .all(...args) as NoteRow[]
  ).map((r): NoteForExport => ({
    id: r.id,
    title: r.title,
    bodyJson: r.body_json,
    color: r.color,
    dueDay: r.due_day,
    dueTime: r.due_time,
    remind: r.remind,
    doneAt: r.done_at,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    links: links.get(r.id) ?? [],
  }))
}

function readLookups(sqlite: Sqlite): Lookups {
  const attachments = new Map(
    (
      sqlite.prepare('SELECT id, rel_path FROM attachments').all() as {
        id: string
        rel_path: string
      }[]
    ).map((r) => [r.id, r.rel_path]),
  )

  const titles = new Map<string, string>()
  for (const r of sqlite.prepare('SELECT id, title FROM notes').all() as TitleRow[]) {
    titles.set(`note:${r.id}`, r.title.trim() || 'Untitled note')
  }
  for (const r of sqlite.prepare('SELECT id, title FROM drawings').all() as TitleRow[]) {
    titles.set(`drawing:${r.id}`, r.title)
  }

  return { attachments, titles }
}

interface NoteRow {
  id: string
  title: string
  body_json: string
  color: string
  due_day: string | null
  due_time: string | null
  remind: string
  done_at: number | null
  created_at: number
  updated_at: number
}

interface TitleRow {
  id: string
  title: string
}
