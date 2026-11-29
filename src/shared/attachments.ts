/**
 * Vault file URLs (ARCHITECTURE §3). Files in the vault reach the renderer only through the
 * `sprawl-file://` protocol, never as file paths: `sprawl-file://attachment/<attachmentId>` and
 * a drawing's thumbnail, `sprawl-file://thumb/<drawingId>?v=<updated_at>`.
 */

export const FILE_PROTOCOL = 'sprawl-file'

const ATTACHMENT_PREFIX = `${FILE_PROTOCOL}://attachment/`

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

const THUMB_PREFIX = `${FILE_PROTOCOL}://thumb/`

/** A drawing's thumbnail; `version` (its `updated_at`) busts the cache after each save. */
export function thumbUrl(drawingId: string, version: number): string {
  return `${THUMB_PREFIX}${drawingId}?v=${version}`
}

/** What a `sprawl-file://` URL asks for, or null for a URL that isn't one of its routes. */
export type FileRoute = { kind: 'attachment'; id: string } | { kind: 'thumb'; id: string }

export function parseFileUrl(url: string): FileRoute | null {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return null
  }
  if (parsed.protocol !== `${FILE_PROTOCOL}:`) return null
  const kind = parsed.hostname
  if (kind !== 'attachment' && kind !== 'thumb') return null
  const id = decodeURIComponent(parsed.pathname.replace(/^\//, ''))
  return ID.test(id) ? { kind, id } : null
}
