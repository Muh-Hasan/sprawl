/**
 * The canvas's wheel handling, for wheel input that lands on something laid over the canvas
 * from outside it: an open drawing (`DrawInPlace`) pans and zooms the canvas, which is the only
 * one in charge of the view, exactly as the board itself would.
 */
let handler: ((e: WheelEvent) => void) | null = null

/** The canvas registers its wheel handler; returns the unregister. */
export function setCanvasWheel(fn: (e: WheelEvent) => void): () => void {
  handler = fn
  return () => {
    if (handler === fn) handler = null
  }
}

/** Hands a wheel event to the canvas, as if it had landed on the board. */
export function forwardWheel(e: WheelEvent): void {
  handler?.(e)
}
