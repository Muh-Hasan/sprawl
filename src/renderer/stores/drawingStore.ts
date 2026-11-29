import { create } from 'zustand'

interface DrawingState {
  /** The drawing card being drawn in, right on the canvas (one at a time). */
  editing: string | null
  /** The same scene, filling the window (F, or the tool bar's Full screen). */
  fullScreen: boolean
  /** Starts drawing in a card, in place. */
  start(itemId: string): void
  /** Ends drawing (Done, Esc, a click outside); the editor saves what's pending as it closes. */
  stop(): void
  setFullScreen(on: boolean): void
}

/** Drawing in place (PRODUCT §3.5, UI_SPEC §4.6): which drawing card is open in Excalidraw. */
export const useDrawingStore = create<DrawingState>()((set, get) => ({
  editing: null,
  fullScreen: false,
  start: (editing) => {
    if (get().editing !== editing) set({ editing, fullScreen: false })
  },
  stop: () => {
    if (get().editing !== null) set({ editing: null, fullScreen: false })
  },
  setFullScreen: (fullScreen) => {
    if (get().editing !== null) set({ fullScreen })
  },
}))
