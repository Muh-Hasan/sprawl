import { useCanvasStore } from '@/stores/canvasStore'
import { useSelectionStore } from '@/stores/selectionStore'
import { editCardBody } from './actions'
import { editDrawing } from './drawings'
import { useLightbox } from './lightbox'

/**
 * A double-click on a card selects it and opens it the card's way: an image in the lightbox
 * (UI_SPEC §4.7), a drawing to draw in (§4.6), a link card's label for editing (§4.8), and on a
 * note card the title (on its text) or the body (anywhere else, §4.5).
 */
export function cardDoubleClick(id: string, target: Element | null): void {
  const selection = useSelectionStore.getState()
  selection.select([id])
  switch (useCanvasStore.getState().items.get(id)?.kind) {
    case 'image':
      if (!target?.closest('[data-missing]')) useLightbox.getState().open(id)
      return
    case 'drawing':
      editDrawing(id)
      return
    case 'link':
      selection.setEditing(id)
      return
    default:
      if (target?.closest('[data-card-title-text]')) selection.setEditing(id)
      else editCardBody(id)
  }
}
