/**
 * Attachment URLs (ARCHITECTURE §3). Files in the vault reach the renderer only through the
 * `sprawl-file://` protocol, never as file paths: `sprawl-file://attachment/<attachmentId>`.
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
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return null
  }
  if (parsed.protocol !== `${FILE_PROTOCOL}:` || parsed.hostname !== 'attachment') return null
  const id = decodeURIComponent(parsed.pathname.replace(/^\//, ''))
  return ID.test(id) ? id : null
}
