import { create } from 'zustand'

/** Drawing ends at the latest this long after it was asked to, even if its last save hangs. */
const SETTLE_TIMEOUT_MS = 2000

type Settle = () => Promise<void>

/** The open editor's last step: the final save, and the card snapping to the drawing. */
let settle: Settle | null = null

/** The open editor registers how it settles; returns the unregister. */
export function onDrawingEnd(fn: Settle): () => void {
  settle = fn
  return () => {
    if (settle === fn) settle = null
  }
}

interface DrawingState {
  /** The drawing card being drawn in, right on the canvas (one at a time). */
  editing: string | null
  /**
   * The undo step that made the drawing and its card just now, if it was: the card's snap joins
   * it, and a drawing left empty goes away with it.
   */
  created: number | null
  /** The same scene, filling the window (F, or the tool bar's Full screen). */
  fullScreen: boolean
  /** Drawing is ending: the last save and the card's snap are going in. */
  closing: boolean
  /** Starts drawing in a card. */
  start(itemId: string, options?: { created?: number | null }): void
  /**
   * Ends drawing (Done, Esc, a click outside): the editor saves and the card snaps to the
   * drawing, then the editor closes. `now` closes it at once, settling in the background (the
   * canvas is going away).
   */
  stop(options?: { now?: boolean }): void
  setFullScreen(on: boolean): void
}

/** Drawing on the canvas (PRODUCT §3.5, UI_SPEC §4.6): which drawing card is open in Excalidraw. */
export const useDrawingStore = create<DrawingState>()((set, get) => ({
  editing: null,
  created: null,
  fullScreen: false,
  closing: false,
  start: (editing, { created = null } = {}) => {
    if (get().editing !== editing) set({ editing, created, fullScreen: false, closing: false })
  },
  stop: ({ now = false } = {}) => {
    const { editing, closing } = get()
    if (editing === null) return
    const end = (): void => {
      if (get().editing === editing)
        set({ editing: null, created: null, fullScreen: false, closing: false })
    }
    if (!closing) {
      const run = settle
      if (!run) return end()
      set({ closing: true })
      const timeout = new Promise<void>((resolve) => setTimeout(resolve, SETTLE_TIMEOUT_MS))
      const settled = run().catch((err: unknown) => console.error('[drawing] settle failed', err))
      void Promise.race([settled, timeout]).then(end)
    }
    if (now) end()
  },
  setFullScreen: (fullScreen) => {
    if (get().editing !== null) set({ fullScreen })
  },
}))
