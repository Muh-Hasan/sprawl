/**
 * Vault file URLs (ARCHITECTURE §3). Files in the vault reach the renderer only through the
 * `sprawl-file://` protocol, never as file paths: `sprawl-file://attachment/<attachmentId>` and
 * a drawing's thumbnail, `sprawl-file://thumb/<drawingId>?v=<updated_at>`.
 */

/** The scheme files used under Electron; still parsed so older links keep working. */
export const FILE_PROTOCOL = 'sprawl-file'

/** Where the app's local server serves vault files (same origin as the pages). */
export const FILES_PATH = '/files'

const ATTACHMENT_PREFIX = `${FILES_PATH}/attachment/`

/** The largest file Sprawl copies into a vault: 100 MB. */
export const MAX_ATTACHMENT_BYTES = 100 * 1024 * 1024

/** Attachment ids are nanoids. */
const ID = /^[A-Za-z0-9_-]{1,64}$/

export function attachmentUrl(id: string): string {
  return `${ATTACHMENT_PREFIX}${id}`
}

/** The attachment id in a `sprawl-file://attachment/<id>` URL, or null for any other URL. */
export function parseAttachmentUrl(url: string): string | null {
  const route = parseFileUrl(url)
  return route?.kind === 'attachment' ? route.id : null
}

const THUMB_PREFIX = `${FILES_PATH}/thumb/`

/** A drawing's thumbnail; `version` (its `updated_at`) busts the cache after each save. */
export function thumbUrl(drawingId: string, version: number): string {
  return `${THUMB_PREFIX}${drawingId}?v=${version}`
}

/** What a `sprawl-file://` URL asks for, or null for a URL that isn't one of its routes. */
export type FileRoute = { kind: 'attachment'; id: string } | { kind: 'thumb'; id: string }

export function parseFileUrl(url: string): FileRoute | null {
  let parsed: URL
  try {
    // Relative `/files/...` paths are resolved against a stand-in origin; any origin is fine.
    parsed = new URL(url, 'http://sprawl.local')
  } catch {
    return null
  }
  let kind: string
  let rest: string
  if (parsed.protocol === `${FILE_PROTOCOL}:`) {
    kind = parsed.hostname
    rest = parsed.pathname.replace(/^\//, '')
  } else {
    const match = /^\/files\/(attachment|thumb)\/(.+)$/.exec(parsed.pathname)
    if (!match) return null
    kind = match[1]!
    rest = match[2]!
  }
  if (kind !== 'attachment' && kind !== 'thumb') return null
  const id = decodeURIComponent(rest)
  return ID.test(id) ? { kind, id } : null
}
