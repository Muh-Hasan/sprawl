import { nanoid } from 'nanoid'
import type { CanvasRect } from '@shared/types'
import { useCanvasStore } from '@/stores/canvasStore'
import { canvasHistory } from '@/stores/historyStore'
import { useDrawingStore } from '@/stores/drawingStore'
import { useSelectionStore } from '@/stores/selectionStore'
import { viewCenter, whenCanvasReady } from './actions'
import { centerOnRect, revealRect } from './camera'
import { markFresh } from './fresh'
import { renderedRect } from './measure'
import { DRAWING_SIZE, snapTo, topZ } from './ops'
import type { Point } from './Viewport'

/**
 * Drawings on the canvas (PRODUCT §3.5): the Drawing tool makes a drawing together with its
 * card (one recorded batch, so one Ctrl+Z takes both away) and starts drawing in it. The drag-out area is only where the scene starts: drawing goes
 * on all over the canvas, and the card snaps to what's drawn when it ends.
 */

/** Creates an empty drawing whose card fills `rect` (world), selects it and starts drawing. */
export function createDrawingIn(rect: CanvasRect): string {
  const { items, apply } = useCanvasStore.getState()
  const id = nanoid()
  const drawingId = nanoid()
  markFresh(id)
  const step = apply([
    {
      op: 'create',
      item: {
        id,
        kind: 'drawing',
        refId: drawingId,
        url: null,
        title: null,
        ...rect,
        z: topZ(items.values()),
      },
      drawing: { id: drawingId },
    },
  ])
  revealRect(rect)
  editDrawing(id, { created: step })
  return id
}

/** The same at the default 640×420, centered on `at` (a click with the Drawing tool). */
export function createDrawingAt(at: Point): string {
  const place = (v: number) => (useCanvasStore.getState().snap ? snapTo(v) : Math.round(v))
  const { w, h } = DRAWING_SIZE
  return createDrawingIn({ x: place(at.x - w / 2), y: place(at.y - h / 2), w, h })
}

/**
 * Opens a drawing card's scene on the canvas (a double-click, or Enter). `created`: the undo step
 * that made the card just now, which its snap joins (and which a drawing left empty undoes).
 */
export function editDrawing(itemId: string, options?: { created?: number | null }): void {
  const item = useCanvasStore.getState().items.get(itemId)
  if (item?.kind !== 'drawing' || item.refId === null) return
  const selection = useSelectionStore.getState()
  selection.select([itemId])
  selection.setEditing(null)
  selection.setBodyEditing(null)
  useDrawingStore.getState().start(itemId, options)
}

/**
 * Renames a drawing card's drawing (its editor's title, or the card's Rename). Not an undoable
 * canvas op: the title is the drawing's own, as a note's is. A blank title goes back to
 * "Untitled drawing" (main decides).
 */
export async function renameDrawingCard(itemId: string, title: string): Promise<void> {
  const canvas = useCanvasStore.getState()
  const item = canvas.items.get(itemId)
  if (item?.kind !== 'drawing' || item.refId === null) return
  if (title.trim() === (item.drawing?.title ?? '').trim()) return
  // A drawing made just now is saved with its card: send that first.
  canvas.flush()
  const {
    title: saved,
    updatedAt,
    thumbUrl,
  } = await window.sprawl.drawings.rename(item.refId, title)
  useCanvasStore.getState().syncDrawing(item.refId, { title: saved, updatedAt, thumbUrl })
}

/**
 * A new drawing in the middle of the view, ready to draw in (Ctrl+Shift+D, the palette, the
 * List's New drawing). From another view, it switches to the canvas first.
 */
export function newDrawing(): void {
  whenCanvasReady(() => createDrawingAt(viewCenter()))
}

/**
 * Opens a drawing from outside the canvas (a List tile, a `[[link]]`): switches to the canvas,
 * glides to its card and starts drawing in it. A drawing with no card gets one in the middle of
 * the last view first (the canvas loads it as it opens, or again if it's showing).
 */
export async function openDrawingOnCanvas(drawingId: string, onCanvas: boolean): Promise<void> {
  if (!onCanvas) {
    const canvas = useCanvasStore.getState()
    const center = canvas.size.width > 0 ? viewCenter() : undefined
    await window.sprawl.drawings.placeOnCanvas(drawingId, center)
    if (canvas.ready) {
      canvas.flush()
      await canvas.load()
    }
  }
  whenCanvasReady(() => {
    const item = [...useCanvasStore.getState().items.values()].find(
      (i) => i.kind === 'drawing' && i.refId === drawingId,
    )
    if (!item) return
    centerOnRect(renderedRect(item))
    editDrawing(item.id)
  })
}

/**
 * A drawing just made and left with nothing drawn goes away again, card and all, and so does the
 * undo step that made it: opening and closing it leaves no trace.
 */
export function discardDrawing(itemId: string, step: number): void {
  canvasHistory.remove(step)
  useCanvasStore.getState().apply([{ op: 'delete', id: itemId }], { record: false })
}
