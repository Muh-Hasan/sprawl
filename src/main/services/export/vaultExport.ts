import { existsSync } from 'node:fs'
import { copyFile, mkdir, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { dayKey } from '@shared/due'
import { parseAttachmentUrl } from '@shared/attachments'
import type { RefKind } from '@shared/types'
import type { DbHandle } from '../../db/client'
import { insideVault, slugify } from '../files'
import {
  excalidrawDocument,
  logDocument,
  noteDocument,
  type LogLine,
  type NoteForExport,
} from './documents'
import type { MarkdownContext } from './markdown'

export interface ExportDeps {
  db: () => DbHandle | null
  /** The open vault's folder. */
  root: () => string | null
  now: () => number
}

/**
 * Export as markdown (ARCHITECTURE §7, PRODUCT §3.6): the whole vault as a folder of plain
 * files that open in any editor.
 *
 * ```
 * export-2026-11-24/
 *   notes/<slug>.md            front matter, # title, body
 *   drawings/<slug>.excalidraw and <slug>.png (the thumbnail, once there is one)
 *   attachments/...            the vault's files, at the same paths
 *   log/2026-11-24.md
 * ```
 *
 * Live notes and drawings only (deleted ones wait in the trash for undo). The rows are read
 * up front, so the files are one consistent moment of the vault, then written to a
 * `.partial` folder that's renamed when everything is in it: a failed export leaves nothing.
 */
export class ExportService {
  private running = false

  constructor(private readonly deps: ExportDeps) {}

  /** Exports the vault into a new folder inside `parent`, and returns that folder. */
  async exportVault(parent: string): Promise<string> {
    if (this.running) throw new Error('An export is already running')
    this.running = true
    try {
      return await this.run(parent)
    } finally {
      this.running = false
    }
  }

  private async run(parent: string): Promise<string> {
    const { sqlite } = this.handle()
    const root = this.deps.root()
    if (!root) throw new Error('No vault is open')
    const snapshot = sqlite.transaction(() => readSnapshot(sqlite))()

    const target = freeFolder(parent, `export-${dayKey(this.deps.now())}`)
    const partial = `${target}.partial`
    await rm(partial, { recursive: true, force: true })
    try {
      await this.write(partial, root, snapshot)
      await rename(partial, target)
    } catch (err) {
      await rm(partial, { recursive: true, force: true })
      throw err
    }
    return target
  }

  private async write(dir: string, root: string, s: Snapshot): Promise<void> {
    const ctx: MarkdownContext = {
      refTitle: (kind: RefKind, id: string) => s.titles.get(`${kind}:${id}`) ?? null,
      fileUrl: (url) => {
        const id = parseAttachmentUrl(url)
        if (id === null) return url
        const rel = s.attachments.get(id)
        return rel ? `../${rel}` : url
      },
    }

    await mkdir(join(dir, 'notes'), { recursive: true })
    const noteNames = new Names('untitled')
    for (const note of s.notes) {
      const name = noteNames.next(note.title)
      await writeFile(join(dir, 'notes', `${name}.md`), noteDocument(note, ctx), 'utf8')
    }

    await mkdir(join(dir, 'drawings'), { recursive: true })
    const drawingNames = new Names('drawing')
    for (const drawing of s.drawings) {
      const name = drawingNames.next(drawing.title)
      const base = join(dir, 'drawings', name)
      await writeFile(`${base}.excalidraw`, excalidrawDocument(drawing.sceneJson), 'utf8')
      if (drawing.thumb) await writeFile(`${base}.png`, drawing.thumb)
    }

    await mkdir(join(dir, 'log'), { recursive: true })
    for (const [day, lines] of s.log) {
      await writeFile(join(dir, 'log', `${day}.md`), logDocument(day, lines), 'utf8')
    }

    // A file missing from the vault (moved or deleted by hand) is skipped, as on screen.
    for (const rel of s.attachments.values()) {
      const from = insideVault(root, rel)
      if (!from || !existsSync(from)) continue
      const to = join(dir, ...rel.split('/'))
      await mkdir(dirname(to), { recursive: true })
      await copyFile(from, to)
    }
  }

  private handle(): DbHandle {
    const handle = this.deps.db()
    if (!handle) throw new Error('No vault is open')
    return handle
  }
}

/** `name`, or `name-2`, `name-3`… when a folder of that name is already in `parent`. */
function freeFolder(parent: string, name: string): string {
  for (let n = 1; ; n++) {
    const path = join(parent, n === 1 ? name : `${name}-${n}`)
    if (!existsSync(path) && !existsSync(`${path}.partial`)) return path
  }
}

/** File names from titles, unique in one folder: `q4-planning`, then `q4-planning-2`. */
export class Names {
  private readonly used = new Set<string>()

  constructor(private readonly fallback: string) {}

  next(title: string): string {
    const base = slugify(title, this.fallback)
    let name = base
    for (let n = 2; this.used.has(name); n++) name = `${base}-${n}`
    this.used.add(name)
    return name
  }
}

interface Snapshot {
  notes: NoteForExport[]
  drawings: { title: string; sceneJson: string; thumb: Buffer | null }[]
  /** Each day's entries, in day and time order. */
  log: Map<string, LogLine[]>
  /** Attachment id → its path in the vault (and in the export). */
  attachments: Map<string, string>
  /** `kind:id` → title, deleted targets included, for `[[links]]`. */
  titles: Map<string, string>
}

function readSnapshot(sqlite: DbHandle['sqlite']): Snapshot {
  const links = new Map<string, { url: string; label: string | null }[]>()
  const linkRows = sqlite
    .prepare('SELECT note_id, url, label FROM note_links ORDER BY note_id, position')
    .all() as { note_id: string; url: string; label: string | null }[]
  for (const row of linkRows) {
    const list = links.get(row.note_id) ?? []
    list.push({ url: row.url, label: row.label })
    links.set(row.note_id, list)
  }

  const notes = (
    sqlite
      .prepare(
        `SELECT id, title, body_json, color, due_day, due_time, remind, done_at, created_at,
                updated_at
         FROM notes WHERE deleted_at IS NULL ORDER BY created_at, id`,
      )
      .all() as NoteRow[]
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

  return { notes, drawings, log, attachments, titles }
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
