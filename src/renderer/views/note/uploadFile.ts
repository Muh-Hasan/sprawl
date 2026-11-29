import { toast } from 'sonner'
import { MAX_ATTACHMENT_BYTES } from '@shared/attachments'

/**
 * Files in a note body (PRODUCT §3.2, ARCHITECTURE §6): a pasted, dropped or chosen file is
 * copied into the vault's attachments, and its block points at `sprawl-file://attachment/<id>`.
 */
/** BlockNote's `uploadFile`: copies the file into the vault and returns the block's URL. */
export async function uploadFile(file: File): Promise<string> {
  const name = file.name || 'pasted file'
  if (file.size > MAX_ATTACHMENT_BYTES) {
    toast.error(`${name} is over 100 MB, the most a note can hold.`)
    throw new Error('File too large')
  }
  try {
    const data = new Uint8Array(await file.arrayBuffer())
    const attachment = await window.sprawl.files.importFromBuffer(name, file.type, data)
    return attachment.url
  } catch (err) {
    toast.error(`Couldn't add ${name}.`)
    throw err
  }
}
