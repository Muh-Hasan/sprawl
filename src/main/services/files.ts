import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { extname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { nanoid } from 'nanoid'
import { attachmentUrl, parseFileUrl } from '@shared/attachments'
import type { Attachment } from '@shared/types'
import type { DbHandle } from '../db/client'
import { imageSize } from './imageSize'

export const ATTACHMENTS_DIR = 'attachments'

export interface FilesDeps {
  /** The open vault's database, or null before onboarding. */
  db: () => DbHandle | null
  /** The open vault's folder, or null before onboarding. */
  root: () => string | null
  now?: () => number
}

interface AttachmentRow {
  id: string
  rel_path: string
  orig_name: string
  mime: string
  size: number
  sha256: string
  width: number | null
  height: number | null
  created_at: number
}

/** Where an attachment's file is, and what to serve it as. */
export interface ResolvedAttachment {
  path: string
  mime: string
}

/**
 * Attachments (ARCHITECTURE §3): files pasted or dropped into Sprawl are copied into the vault's
 * `attachments/YYYY/MM/` folder, and the same bytes are only ever stored once (by SHA-256).
 */
export class FilesService {
  private readonly now: () => number

  constructor(private readonly deps: FilesDeps) {
    this.now = deps.now ?? Date.now
  }

  private vault(): { handle: DbHandle; root: string } {
    const handle = this.deps.db()
    const root = this.deps.root()
    if (!handle || !root) throw new Error('No vault is open')
    return { handle, root }
  }

  /**
   * Copies a file's bytes into the vault, or reuses the attachment that already holds the same
   * bytes. If that one's file went missing from disk, it's written back to its old place.
   */
  importFromBuffer(name: string, mime: string, data: Uint8Array): Attachment {
    const { handle, root } = this.vault()
    const sha256 = createHash('sha256').update(data).digest('hex')
    const existing = handle.sqlite
      .prepare('SELECT * FROM attachments WHERE sha256 = ?')
      .get(sha256) as AttachmentRow | undefined
    if (existing) {
      const path = insideVault(root, existing.rel_path)
      if (path && !existsSync(path)) writeAtomic(path, data)
      return toAttachment(existing)
    }

    const id = nanoid()
    const createdAt = this.now()
    const relPath = attachmentRelPath(createdAt, id, name)
    const type = mimeFor(name, mime)
    const size = type.startsWith('image/') ? imageSize(data) : null
    writeAtomic(join(root, relPath), data)
    const row: AttachmentRow = {
      id,
      rel_path: relPath,
      orig_name: name,
      mime: type,
      size: data.byteLength,
      sha256,
      width: size?.width ?? null,
      height: size?.height ?? null,
      created_at: createdAt,
    }
    handle.sqlite
      .prepare(
        `INSERT INTO attachments (id, rel_path, orig_name, mime, size, sha256, width, height, created_at)
         VALUES (@id, @rel_path, @orig_name, @mime, @size, @sha256, @width, @height, @created_at)`,
      )
      .run(row)
    return toAttachment(row)
  }

  /**
   * Puts a missing attachment's file back (Locate…): the chosen file's bytes go to the
   * attachment's own place, so every card and block that points at it shows them again. Its
   * hash and size follow the new bytes. If another attachment already holds those bytes, this
   * one's hash becomes one no file has (two rows can't share a hash), so neither the old nor the
   * new bytes are found here by hash again. Null if there's no such attachment.
   */
  replace(id: string, data: Uint8Array): Attachment | null {
    const { handle, root } = this.vault()
    const row = this.row(id)
    if (!row) return null
    const path = insideVault(root, row.rel_path)
    if (!path) return null
    writeAtomic(path, data)
    const hash = createHash('sha256').update(data).digest('hex')
    const taken = handle.sqlite
      .prepare('SELECT 1 FROM attachments WHERE sha256 = ? AND id <> ?')
      .get(hash, id)
    const size = row.mime.startsWith('image/') ? imageSize(data) : null
    const next: AttachmentRow = {
      ...row,
      sha256: taken ? `${hash}:${id}` : hash,
      size: data.byteLength,
      width: size?.width ?? row.width,
      height: size?.height ?? row.height,
    }
    handle.sqlite
      .prepare(
        `UPDATE attachments SET sha256 = @sha256, size = @size, width = @width, height = @height
         WHERE id = @id`,
      )
      .run(next)
    return toAttachment(next)
  }

  get(id: string): Attachment | null {
    const row = this.row(id)
    return row ? toAttachment(row) : null
  }

  /**
   * The file behind an attachment, for the `sprawl-file://` protocol and for opening it. Null
   * when there's no such attachment, its stored path leads outside the vault's attachments
   * folder, or the file isn't on disk.
   */
  resolve(id: string): ResolvedAttachment | null {
    const root = this.deps.root()
    const row = this.row(id)
    if (!root || !row) return null
    const path = insideVault(root, row.rel_path)
    if (!path || !isFile(path)) return null
    return { path, mime: row.mime }
  }

  private row(id: string): AttachmentRow | null {
    const handle = this.deps.db()
    if (!handle) return null
    return (
      (handle.sqlite.prepare('SELECT * FROM attachments WHERE id = ?').get(id) as
        AttachmentRow | undefined) ?? null
    )
  }
}

/**
 * `attachments/YYYY/MM/<id>-<slug>.<ext>`, by the local month it was added. Always with forward
 * slashes: it's stored in the vault, which can move between machines.
 */
export function attachmentRelPath(at: number, id: string, name: string): string {
  const date = new Date(at)
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const ext = extname(name)
    .toLowerCase()
    .replace(/[^a-z0-9.]/g, '')
  const base = slugify(name.slice(0, name.length - extname(name).length))
  return [ATTACHMENTS_DIR, String(date.getFullYear()), month, `${id}-${base}${ext}`].join('/')
}

/** A file name safe on every file system: lowercase ASCII words joined by dashes. */
export function slugify(name: string, fallback = 'file'): string {
  const slug = name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/, '')
  return slug || fallback
}

/**
 * The absolute path of `relPath` if it lies inside the vault's attachments folder, else null
 * (a `..` or an absolute path in a tampered row never reaches the disk).
 */
export function insideVault(root: string, relPath: string): string | null {
  if (isAbsolute(relPath) || /^[a-zA-Z]:/.test(relPath)) return null
  const base = resolve(root, ATTACHMENTS_DIR)
  const path = resolve(root, relPath)
  const rel = relative(base, path)
  if (!rel || rel.startsWith('..') || isAbsolute(rel) || rel.split(sep).includes('..')) return null
  return path
}

const MIME_BY_EXT: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.bmp': 'image/bmp',
  '.avif': 'image/avif',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain',
  '.md': 'text/markdown',
  '.csv': 'text/csv',
  '.json': 'application/json',
  '.zip': 'application/zip',
  '.mp3': 'audio/mpeg',
  '.mp4': 'video/mp4',
}

/** The given type if it looks like one, else the one its extension implies. */
export function mimeFor(name: string, given: string): string {
  const type = given.trim().toLowerCase()
  if (/^[a-z0-9.+-]+\/[a-z0-9.+-]+$/.test(type)) return type
  return MIME_BY_EXT[extname(name).toLowerCase()] ?? 'application/octet-stream'
}

function toAttachment(row: AttachmentRow): Attachment {
  return {
    id: row.id,
    url: attachmentUrl(row.id),
    origName: row.orig_name,
    mime: row.mime,
    size: row.size,
    width: row.width,
    height: row.height,
    createdAt: row.created_at,
  }
}

/** Writes through a temp file and a rename, so a crash never leaves half a file in its place. */
function writeAtomic(path: string, data: Uint8Array): void {
  mkdirSync(join(path, '..'), { recursive: true })
  const temp = `${path}.${nanoid(6)}.tmp`
  writeFileSync(temp, data)
  renameSync(temp, path)
}

function isFile(path: string): boolean {
  try {
    return statSync(path).isFile()
  } catch {
    return false
  }
}

/** File types Windows would run rather than open: Sprawl shows these in Explorer instead. */
const RUNNABLE = new Set(
  (
    '.appx .appxbundle .bat .cmd .com .cpl .exe .hta .jar .js .jse .lnk .msc .msi .msix .msp ' +
    '.pif .ps1 .psm1 .reg .scr .url .vb .vbe .vbs .ws .wsc .wsf .wsh'
  ).split(' '),
)

/**
 * How an attachment opens from its Open button: in the app Windows picks for it, or, for
 * anything that would run as a program, selected in an Explorer window.
 */
export function howToOpen(path: string): 'open' | 'reveal' {
  return RUNNABLE.has(extname(path).toLowerCase()) ? 'reveal' : 'open'
}

/** What a `sprawl-file://` request is: the file or bytes to serve, or the status to answer with. */
export type FileRequest =
  { file: ResolvedAttachment } | { png: Uint8Array } | { status: 400 | 404 | 405 }

/** How the protocol finds what a URL names. */
export interface FileResolvers {
  /** An attachment's file inside the vault, or null. */
  attachment: (id: string) => ResolvedAttachment | null
  /** A drawing's thumbnail PNG, or null when it has none. */
  thumb: (drawingId: string) => Uint8Array | null
}

/**
 * Routes a request. Only reads of an attachment whose file is inside the vault, or of a drawing
 * thumbnail that exists, are served; everything else is a 400, 404 or 405.
 */
export function routeFileRequest(method: string, url: string, resolve: FileResolvers): FileRequest {
  if (method !== 'GET' && method !== 'HEAD') return { status: 405 }
  const route = parseFileUrl(url)
  if (!route) return { status: 400 }
  if (route.kind === 'thumb') {
    const png = resolve.thumb(route.id)
    return png ? { png } : { status: 404 }
  }
  const file = resolve.attachment(route.id)
  return file ? { file } : { status: 404 }
}
