import { nanoid } from 'nanoid'
import { toast } from 'sonner'
import { MAX_ATTACHMENT_BYTES } from '@shared/attachments'
import { cascadeSpot } from '@shared/placement'
import type { Attachment, CanvasOp, CanvasRect } from '@shared/types'
import { shownItems, useCanvasStore } from '@/stores/canvasStore'
import { useSelectionStore } from '@/stores/selectionStore'
import { centerOnRect, revealRect } from './camera'
import { markFresh } from './fresh'
import { imageCardSize, NOTE_SIZE, snapTo, topZ } from './ops'
import type { Point } from './Viewport'

/**
 * Files on the canvas (PRODUCT §3.1): pasted, dropped or picked with the Image tool. Each file is
 * copied into the vault; an image becomes an image card, anything else a note holding a file
 * block. One batch for all of them, so one Ctrl+Z takes them all back.
 */

const canvas = () => useCanvasStore.getState()

/** True for a file the canvas shows as an image card (what Chromium can draw). */
export function isImage(file: { type: string; name: string }): boolean {
  if (file.type) return file.type.startsWith('image/')
  return /\.(png|jpe?g|gif|webp|svg|bmp|avif|ico)$/i.test(file.name)
}

/** The image's own size: from its header in main, or by decoding it here. */
async function naturalSize(a: Attachment): Promise<{ width: number; height: number } | null> {
  if (a.width && a.height) return { width: a.width, height: a.height }
  const img = new Image()
  img.src = a.url
  try {
    await img.decode()
    return img.naturalWidth > 0 ? { width: img.naturalWidth, height: img.naturalHeight } : null
  } catch {
    return null
  }
}

async function importFile(file: File): Promise<Attachment | null> {
  const name = file.name || (isImage(file) ? 'image.png' : 'pasted file')
  if (file.size > MAX_ATTACHMENT_BYTES) {
    toast.error(`${name} is over 100 MB, the most Sprawl can hold.`)
    return null
  }
  try {
    const data = new Uint8Array(await file.arrayBuffer())
    return await window.sprawl.files.importFromBuffer(name, file.type, data)
  } catch (err) {
    console.error('[canvas] import failed', err)
    toast.error(`Couldn't add ${name}.`)
    return null
  }
}

/** The image card already showing an attachment, if any (one card per attachment). */
function imageCardOf(attachmentId: string): string | null {
  for (const item of canvas().items.values())
    if (item.kind === 'image' && item.refId === attachmentId) return item.id
  return null
}

/**
 * Adds files to the canvas, the first centered on `at` (world) and the rest fanning out down
 * and right. An image that's already on the canvas isn't added twice: its card is selected
 * instead (the vault holds its bytes once, and a card per attachment).
 */
export async function addFilesToCanvas(files: readonly File[], at: Point): Promise<void> {
  if (files.length === 0) return
  const imported = await Promise.all(
    files.map(async (file) => {
      const attachment = await importFile(file)
      if (!attachment) return null
      const image = isImage(file) && attachment.mime.startsWith('image/')
      const size = image ? imageCardSize(await naturalSize(attachment)) : null
      return { attachment, size }
    }),
  )

  const { items, snap } = canvas()
  const place = (v: number) => (snap ? snapTo(v) : Math.round(v))
  const taken = [...shownItems().values()].map(({ x, y }) => ({ x, y }))
  let z = topZ(items.values())
  const ops: CanvasOp[] = []
  const ids: string[] = []
  const existing: string[] = []
  const rects: CanvasRect[] = []
  const seen = new Set<string>()
  let first: Point | null = null

  for (const entry of imported) {
    if (!entry) continue
    const { attachment, size } = entry
    if (size) {
      const card = imageCardOf(attachment.id)
      if (card !== null || seen.has(attachment.id)) {
        if (card !== null) existing.push(card)
        continue
      }
      seen.add(attachment.id)
    }
    const { w, h } = size ?? { w: NOTE_SIZE.w, h: NOTE_SIZE.h }
    const start: Point = first ?? { x: place(at.x - w / 2), y: place(at.y - h / 2) }
    first ??= start
    const spot = cascadeSpot(start, taken)
    taken.push(spot)
    const rect = { ...spot, w, h }
    rects.push(rect)
    const id = nanoid()
    ids.push(id)
    markFresh(id)
    if (size) {
      ops.push({
        op: 'create',
        item: {
          id,
          kind: 'image',
          refId: attachment.id,
          url: null,
          title: attachment.origName,
          ...rect,
          z: z++,
        },
      })
    } else {
      const noteId = nanoid()
      ops.push({
        op: 'create',
        item: { id, kind: 'note', refId: noteId, url: null, title: null, ...rect, z: z++ },
        note: { id: noteId, title: attachment.origName, color: 'stone', file: attachment.id },
      })
    }
  }

  if (ops.length > 0) {
    canvas().apply(ops)
    useSelectionStore.getState().select([...ids, ...existing])
    revealRect(rects[0]!)
    return
  }
  if (existing.length > 0) {
    useSelectionStore.getState().select(existing)
    const item = canvas().items.get(existing[0]!)
    if (item) centerOnRect(item)
    toast(
      existing.length === 1
        ? 'That image is already on the canvas'
        : 'Those images are already on the canvas',
    )
  }
}

/**
 * The Image tool (I): the Windows file picker for images, then cards in the middle of the view.
 * The input is made on the spot, so there's nothing to keep in the page.
 */
export function pickImages(at: () => Point): void {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = 'image/*'
  input.multiple = true
  input.dataset.testid = 'image-picker'
  input.addEventListener('change', () => {
    const files = [...(input.files ?? [])]
    if (files.length > 0) void addFilesToCanvas(files, at())
  })
  input.click()
}

/** The files in a paste or drop (Explorer files, a screenshot), or none. */
export function transferFiles(data: DataTransfer | null): File[] {
  return data ? [...data.files] : []
}
