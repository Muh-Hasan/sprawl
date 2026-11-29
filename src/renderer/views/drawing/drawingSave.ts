import { DRAWING_THUMB_PX } from '@shared/constants'
import type { DrawingSummary } from '@shared/types'

/** A drawing is saved this long after the last change (ARCHITECTURE §6). */
export const DRAWING_SAVE_MS = 1000

/**
 * The thumbnail's size for a scene of `width`×`height` (Excalidraw's export size, padding
 * included): a big scene is scaled down so its longest side is `DRAWING_THUMB_PX`; a small one
 * keeps its size, so the card shows it as drawn (`object-scale-down`), not blown up.
 */
export function thumbDimensions(
  width: number,
  height: number,
): { width: number; height: number; scale: number } {
  const longest = Math.max(width, height, 1)
  const scale = Math.min(1, DRAWING_THUMB_PX / longest)
  return {
    width: Math.max(1, Math.min(DRAWING_THUMB_PX, Math.floor(width * scale))),
    height: Math.max(1, Math.min(DRAWING_THUMB_PX, Math.floor(height * scale))),
    scale,
  }
}

/** The scene as it is now: its JSON, and whether anything is drawn (no thumbnail if not). */
export interface DrawingSnapshot {
  scene: string
  empty: boolean
  /** Renders the thumbnail PNG (Excalidraw's `exportToBlob`). */
  thumb(): Promise<Uint8Array>
}

interface SaverDeps {
  save(scene: string, thumb: Uint8Array | null): Promise<DrawingSummary>
  /** Each save's result, in order (the card shows the new thumbnail). */
  onSaved(summary: DrawingSummary): void
  delayMs?: number
}

export interface DrawingSaver {
  /** The scene changed: saves it (with a fresh thumbnail) a second after the last change. */
  change(snapshot: () => DrawingSnapshot): void
  /**
   * A thumbnail of the scene as it opened, so a close that can't wait for a new one still has
   * one to send.
   */
  prime(snapshot: DrawingSnapshot): void
  /** Saves what's pending now, with a fresh thumbnail (Done, Esc, a click outside). */
  finish(): Promise<void>
  /**
   * Sends what's pending at once, with the latest thumbnail there is (the window is closing,
   * and the close handshake can't wait for a new one to render).
   */
  flush(): void
}

/**
 * Debounced saving for one open drawing. Saves go out one at a time, in order, and nothing is
 * sent while nothing changed. A failed save is logged and the next change tries again.
 */
export function createDrawingSaver({
  save,
  onSaved,
  delayMs = DRAWING_SAVE_MS,
}: SaverDeps): DrawingSaver {
  let pending: (() => DrawingSnapshot) | null = null
  let timer: ReturnType<typeof setTimeout> | null = null
  let lastThumb: Uint8Array | null = null
  let chain: Promise<void> = Promise.resolve()
  /** Each snapshot taken gets the next number; a save older than one already sent is dropped. */
  let taken = 0
  let sent = 0

  const send = (seq: number, scene: string, thumb: Uint8Array | null): Promise<void> => {
    if (seq < sent) return Promise.resolve()
    sent = seq
    return save(scene, thumb).then(onSaved, (err: unknown) => {
      console.error('[drawing] save failed', err)
    })
  }

  const cancelTimer = (): void => {
    if (timer !== null) clearTimeout(timer)
    timer = null
  }

  /** Takes the pending snapshot and queues its save, after the saves already going. */
  const saveNow = (): Promise<void> => {
    cancelTimer()
    const take = pending
    pending = null
    if (!take) return chain
    const snapshot = take()
    const seq = ++taken
    chain = chain.then(async () => {
      // A flush already sent something newer while this waited.
      if (seq < sent) return
      let thumb: Uint8Array | null = null
      if (!snapshot.empty) {
        try {
          thumb = await snapshot.thumb()
          lastThumb = thumb
        } catch (err) {
          console.error('[drawing] thumbnail failed', err)
          thumb = lastThumb
        }
      }
      await send(seq, snapshot.scene, thumb)
    })
    return chain
  }

  return {
    change: (snapshot) => {
      pending = snapshot
      cancelTimer()
      timer = setTimeout(() => void saveNow(), delayMs)
    },
    prime: (snapshot) => {
      if (snapshot.empty) return
      snapshot.thumb().then(
        (thumb) => {
          lastThumb ??= thumb
        },
        (err: unknown) => console.error('[drawing] thumbnail failed', err),
      )
    },
    finish: saveNow,
    flush: () => {
      cancelTimer()
      const take = pending
      pending = null
      if (!take) return
      const snapshot = take()
      // Straight to IPC (not behind the chain), so it's sent before the window answers.
      void send(++taken, snapshot.scene, snapshot.empty ? null : lastThumb)
    },
  }
}
