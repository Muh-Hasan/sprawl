import { existsSync } from 'node:fs'
import { copyFile, mkdir, rename, rm, writeFile } from 'node:fs/promises'
import { basename, dirname, extname, join } from 'node:path'
import { dayKey } from '@shared/due'
import { parseAttachmentUrl } from '@shared/attachments'
import type { RefKind } from '@shared/types'
import type { DbHandle } from '../../db/client'
import { insideVault, slugify } from '../files'
import { excalidrawDocument, logDocument, noteDocument } from './documents'
import type { MarkdownContext } from './markdown'
import { readNoteSnapshot, readSnapshot, type Lookups, type Snapshot } from './snapshot'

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

  /** The file name a note's export suggests: its title, slugified as in a vault export. */
  noteFileName(id: string): string {
    const row = this.handle().sqlite.prepare('SELECT title FROM notes WHERE id = ?').get(id) as
      { title: string } | undefined
    return `${slugify(row?.title ?? '', 'untitled')}.md`
  }

  /**
   * Exports one note as `file` (a `.md` the user named in the save dialog). Its images and
   * files are copied into `<name>-files/` beside it, and its links point there, so the note
   * reads the same wherever the pair is moved. Returns `file`.
   */
  async exportNote(id: string, file: string): Promise<string> {
    const { sqlite } = this.handle()
    const root = this.deps.root()
    if (!root) throw new Error('No vault is open')
    const { note, ...lookups } = sqlite.transaction(() => readNoteSnapshot(sqlite, id))()
    if (!note) throw new Error(`missing note ${id}`)

    const folder = `${basename(file, extname(file))}-files`
    const used = new Map<string, string>() // attachment id → vault path
    const ctx = markdownContext(lookups, (attachmentId, rel) => {
      used.set(attachmentId, rel)
      return `${folder}/${rel.split('/').pop()}`
    })
    const text = noteDocument(note, ctx)

    for (const rel of used.values()) {
      const from = insideVault(root, rel)
      if (!from || !existsSync(from)) continue
      const to = join(dirname(file), folder, rel.split('/').pop()!)
      await mkdir(dirname(to), { recursive: true })
      await copyFile(from, to)
    }
    await writeFile(file, text, 'utf8')
    return file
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
    const ctx = markdownContext(s, (_id, rel) => `../${rel}`)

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

/**
 * How a body's links read in an export: `[[links]]` by the target's title, and a vault
 * file by `place(id, vaultPath)`. Other URLs (and files no longer known) stay as they are.
 */
function markdownContext(
  lookups: Lookups,
  place: (id: string, rel: string) => string,
): MarkdownContext {
  return {
    refTitle: (kind: RefKind, id: string) => lookups.titles.get(`${kind}:${id}`) ?? null,
    fileUrl: (url) => {
      const id = parseAttachmentUrl(url)
      const rel = id === null ? undefined : lookups.attachments.get(id)
      return id === null || rel === undefined ? url : place(id, rel)
    },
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
