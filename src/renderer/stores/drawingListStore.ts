import { create } from 'zustand'
import type { DrawingSummary } from '@shared/types'

interface DrawingListState {
  /** Every live drawing, the most recently edited first; null until the first fetch. */
  rows: DrawingSummary[] | null
  /** Fetches the drawings again (on showing the List, and after a change made from it). */
  load(): Promise<void>
}

/** The drawings the List's Drawings side shows (UI_SPEC §7), and its count in the switch. */
export const useDrawingListStore = create<DrawingListState>()((set) => {
  let seq = 0
  return {
    rows: null,
    load: async () => {
      const mine = ++seq
      const rows = await window.sprawl.drawings.list()
      // An older fetch that lands late doesn't undo a newer one.
      if (mine === seq) set({ rows })
    },
  }
})
