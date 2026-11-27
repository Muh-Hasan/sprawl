import { panBy, zoomAt, type Point, type Viewport } from './Viewport'

/**
 * Smooth mouse-wheel notches (DESIGN_SYSTEM §6). A mouse wheel moves in big steps (100px, or
 * about 22% of zoom, per notch), which look like jumps. Those are spread over the next few
 * frames instead, easing out: each frame covers `1 - e^(-dt/τ)` of what's left, so a notch is
 * 90% there in about 90ms. A touchpad already sends a smooth stream, so it stays direct.
 */
export const GLIDE_TAU_MS = 40

/** What a run of notches still has to move: a pan in screen px and a zoom as a log factor. */
export interface WheelGlide {
  dx: number
  dy: number
  zoomLog: number
  /** Where the zoom is anchored: the pointer at the last notch, in canvas px. */
  anchor: Point
}

interface WheelLike {
  deltaMode: number
  /** Chromium's legacy `wheelDeltaX/Y`: whole multiples of 120 from a mouse wheel on Windows. */
  wheelDeltaX?: number
  wheelDeltaY?: number
}

/** True for a mouse-wheel notch, false for a touchpad's stream of small deltas. */
export function isWheelNotch(e: WheelLike): boolean {
  if (e.deltaMode !== 0) return true
  const wx = e.wheelDeltaX ?? 0
  const wy = e.wheelDeltaY ?? 0
  if (wx !== 0 && wy !== 0) return false
  const w = wx || wy
  return w !== 0 && w % 120 === 0
}

/** Adds a notch to the glide (or starts one). */
export function addNotch(
  glide: WheelGlide | null,
  notch: { dx?: number; dy?: number; zoomLog?: number; anchor?: Point },
): WheelGlide {
  return {
    dx: (glide?.dx ?? 0) + (notch.dx ?? 0),
    dy: (glide?.dy ?? 0) + (notch.dy ?? 0),
    zoomLog: (glide?.zoomLog ?? 0) + (notch.zoomLog ?? 0),
    anchor: notch.anchor ?? glide?.anchor ?? { x: 0, y: 0 },
  }
}

/**
 * Takes a whole number of px of what's left (at least 1), or all of it once it's under 1px, so
 * a glide adds up to exactly the notches' total.
 */
function takePx(left: number, f: number): number {
  if (Math.abs(left) <= 1) return left
  const step = Math.round(left * f)
  return step === 0 ? Math.sign(left) : step
}

/** One frame `dtMs` long: the viewport moved by its share, and what's left (null when done). */
export function glideStep(
  vp: Viewport,
  glide: WheelGlide,
  dtMs: number,
): { viewport: Viewport; rest: WheelGlide | null } {
  const f = 1 - Math.exp(-dtMs / GLIDE_TAU_MS)
  const zoomLog = Math.abs(glide.zoomLog) < 0.002 ? glide.zoomLog : glide.zoomLog * f
  const dx = takePx(glide.dx, f)
  const dy = takePx(glide.dy, f)
  let viewport = vp
  if (zoomLog !== 0) viewport = zoomAt(viewport, glide.anchor, viewport.zoom * Math.exp(zoomLog))
  if (dx !== 0 || dy !== 0) viewport = panBy(viewport, dx, dy)
  // At 10% or 400% the zoom stops, so what's left of it goes too.
  const zoomLeft = viewport.zoom === vp.zoom && zoomLog !== 0 ? 0 : glide.zoomLog - zoomLog
  const rest = { ...glide, dx: glide.dx - dx, dy: glide.dy - dy, zoomLog: zoomLeft }
  const done = rest.dx === 0 && rest.dy === 0 && rest.zoomLog === 0
  return { viewport, rest: done ? null : rest }
}
