import { IconCopy, IconTrash } from '@tabler/icons-react'
import type { DrawingSummary } from '@shared/types'
import { showToast } from '@/components/toasts'
import { useCanvasStore } from '@/stores/canvasStore'
import { useDrawingListStore } from '@/stores/drawingListStore'
import { useSelectionStore } from '@/stores/selectionStore'
import { viewCenter, whenCanvasReady } from '@/views/canvas/actions'
import { centerOnRect } from '@/views/canvas/camera'
import { renderedRect } from '@/views/canvas/measure'
import { editedLabel } from '../listLogic'

/**
 * The List's drawing commands (UI_SPEC §7). Like the notes', they work on drawings directly: the
 * canvas isn't loaded while the List shows, and loads them when it opens again.
 */

const reload = (): Promise<void> => useDrawingListStore.getState().load()

/** A tile's second line: "On canvas · edited 2h ago", or "Not on canvas · edited 12 Nov". */
export function drawingMeta(drawing: Pick<DrawingSummary, 'onCanvas' | 'updatedAt'>, now: number) {
  const when = editedLabel(drawing.updatedAt, now)
  return `${drawing.onCanvas ? 'On canvas' : 'Not on canvas'} · edited ${when}`
}

/** A blank title goes back to "Untitled drawing" (main decides). */
export async function renameDrawing(id: string, title: string): Promise<void> {
  await window.sprawl.drawings.rename(id, title)
  await reload()
}

export async function duplicateDrawing(id: string): Promise<void> {
  await window.sprawl.drawings.duplicate(id)
  await reload()
  showToast('Duplicated', { icon: IconCopy })
}

/** Deletes a drawing (its card hides with it), with "Deleted · Undo". */
export async function deleteDrawing(id: string): Promise<void> {
  await window.sprawl.drawings.remove(id)
  await reload()
  showToast('Deleted', {
    icon: IconTrash,
    onUndo: () => void window.sprawl.drawings.restore(id).then(reload),
  })
}

/** Gives a drawing with no card one in the middle of the last canvas view. */
export async function placeDrawing(id: string): Promise<void> {
  const { size } = useCanvasStore.getState()
  await window.sprawl.drawings.placeOnCanvas(id, size.width > 0 ? viewCenter() : undefined)
  await reload()
}

/** Switches to the canvas and glides to the drawing's card, selected (not opened). */
export function showDrawingOnCanvas(id: string): void {
  whenCanvasReady(() => {
    const item = [...useCanvasStore.getState().items.values()].find(
      (i) => i.kind === 'drawing' && i.refId === id,
    )
    if (!item) return
    useSelectionStore.getState().select([item.id])
    centerOnRect(renderedRect(item))
  })
}
