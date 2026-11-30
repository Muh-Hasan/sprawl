import type { RefTarget } from '@shared/types'
import { useCanvasStore } from '@/stores/canvasStore'
import { useUiStore } from '@/stores/uiStore'
import { openDrawingOnCanvas } from '@/views/canvas/drawings'

/**
 * Opens what a `[[link]]` points at (PRODUCT §3.2): a note in the panel (in place of the one it's
 * in), a drawing in the drawing editor on the canvas, placing its card first if it has none. The
 * panel closes for a drawing, which is drawn on the canvas.
 */
export function openRef(target: RefTarget): void {
  const ui = useUiStore.getState()
  if (target.kind === 'note') {
    if (ui.openNoteId !== target.id) ui.openNote(target.id)
    return
  }
  ui.closeNote()
  const canvas = useCanvasStore.getState()
  // Not loaded (another view shows): main places the card only if it has none.
  const onCanvas =
    canvas.ready &&
    [...canvas.items.values()].some((i) => i.kind === 'drawing' && i.refId === target.id)
  void openDrawingOnCanvas(target.id, onCanvas)
}
