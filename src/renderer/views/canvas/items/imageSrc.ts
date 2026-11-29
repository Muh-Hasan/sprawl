import { attachmentUrl } from '@shared/attachments'

/**
 * Image URLs for cards and the lightbox. After Locate… puts a missing file back, the URL gets a
 * `?v=` so the page loads the file again instead of remembering it as broken.
 */
const versions = new Map<string, number>()

export function imageSrc(attachmentId: string): string {
  const v = versions.get(attachmentId)
  return v === undefined ? attachmentUrl(attachmentId) : `${attachmentUrl(attachmentId)}?v=${v}`
}

/** The attachment's file changed on disk: load it afresh everywhere from now on. */
export function reloadImage(attachmentId: string): void {
  versions.set(attachmentId, (versions.get(attachmentId) ?? 0) + 1)
}
