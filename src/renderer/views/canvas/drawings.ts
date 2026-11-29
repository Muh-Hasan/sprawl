import { nanoid } from 'nanoid'
import type { CanvasRect } from '@shared/types'
import { useCanvasStore } from '@/stores/canvasStore'
import { useDrawingStore } from '@/stores/drawingStore'
import { useSelectionStore } from '@/stores/selectionStore'
import { revealRect } from './camera'
import { markFresh } from './fresh'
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
  apply([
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
  editDrawing(id, { created: true })
  return id
}

/** The same at the default 640×420, centered on `at` (a click with the Drawing tool). */
export function createDrawingAt(at: Point): string {
  const place = (v: number) => (useCanvasStore.getState().snap ? snapTo(v) : Math.round(v))
  const { w, h } = DRAWING_SIZE
  return createDrawingIn({ x: place(at.x - w / 2), y: place(at.y - h / 2), w, h })
}

/**
 * Opens a drawing card's scene on the canvas (a double-click, or Enter). `created`: the card was
 * made just now, so its snap to the drawing joins the step that made it.
 */
export function editDrawing(itemId: string, options?: { created?: boolean }): void {
  const item = useCanvasStore.getState().items.get(itemId)
  if (item?.kind !== 'drawing' || item.refId === null) return
  const selection = useSelectionStore.getState()
  selection.select([itemId])
  selection.setEditing(null)
  selection.setBodyEditing(null)
  useDrawingStore.getState().start(itemId, options)
}
