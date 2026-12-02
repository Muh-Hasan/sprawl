import { dayKey } from '@shared/due'
import type { NoteSearchHit, SearchResult } from '@shared/types'
import { useClockStore } from '@/stores/clockStore'
import { useLogStore } from '@/stores/logStore'
import { useUiStore } from '@/stores/uiStore'
import { showNoteOnCanvas } from '@/views/canvas/actions'
import { openRef } from '@/views/note/refs/openRef'

/**
 * Opens a note in the panel and, if it has a card on show, glides the canvas to it (240ms),
 * centering it in the part the panel leaves. The glide waits two frames, for a view switch to lay
 * out the canvas first.
 */
export function openNoteResult(note: Pick<NoteSearchHit, 'id' | 'onCanvas' | 'doneAt'>): void {
  useUiStore.getState().openNote(note.id)
  if (!note.onCanvas || note.doneAt !== null) return
  requestAnimationFrame(() => requestAnimationFrame(() => showNoteOnCanvas(note.id)))
}

/**
 * Opens what a palette result points at (PRODUCT §3.6): a note as `openNoteResult` does, a
 * drawing in the drawing editor on the canvas (as a `[[link]]` to it does), and a log entry's
 * day, which scrolls to the entry and flashes it.
 */
export function openResult(result: SearchResult): void {
  const ui = useUiStore.getState()
  switch (result.kind) {
    case 'note':
      return openNoteResult(result)
    case 'drawing':
      openRef({ kind: 'drawing', id: result.id })
      return
    case 'log': {
      ui.closeNote()
      const today = dayKey(useClockStore.getState().now)
      useLogStore.getState().landOn(result.day === today ? null : result.day, result.id)
      ui.setView('log')
    }
  }
}
