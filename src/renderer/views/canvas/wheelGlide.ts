import { panBy, zoomAt, type Point, type Viewport } from './Viewport'

/**
 * Smooth mouse-wheel notches (DESIGN_SYSTEM §6). A mouse wheel moves in big steps (100px, or
 * about 22% of zoom, per notch), which look like jumps. Those are spread over the next few
 * frames instead, easing out: each frame covers `1 - e^(-dt/τ)` of what's left, so a notch is
 * 90% there in about 90ms. A touchpad already sends a smooth stream, so it stays direct.
 */
export const GLIDE_TAU_MS = 40

/**
 * A drag-pan let go while still moving carries on (DESIGN_SYSTEM §6), its speed decaying over
 * τ = 160ms, so it coasts `speed × τ` further, like a flicked page. A pointer held still for
 * `THROW_REST_MS` before letting go doesn't throw; speed is capped at `MAX_THROW_SPEED` px/ms.
 */
export const THROW_TAU_MS = 160
export const THROW_REST_MS = 60
export const MIN_THROW_SPEED = 0.3
export const MAX_THROW_SPEED = 3.5

/** What a run of notches still has to move: a pan in screen px and a zoom as a log factor. */
export interface WheelGlide {
  dx: number
  dy: number
  zoomLog: number
  /** Where the zoom is anchored: the pointer at the last notch, in canvas px. */
  anchor: Point
  /** How quickly it eases out, when not a wheel's `GLIDE_TAU_MS` (a throw's is longer). */
  tau?: number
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

/** A recent pointer position while drag-panning, in client px at time `t` (ms). */
export interface PanSample {
  x: number
  y: number
  t: number
}

/**
 * The glide a drag-pan let go at time `now` carries on with, from its last few moves (the
 * ones in the 80ms before the last), or null if it was let go at rest or too slowly.
 */
export function throwGlide(samples: readonly PanSample[], now: number): WheelGlide | null {
  const last = samples.at(-1)
  if (!last || now - last.t > THROW_REST_MS) return null
  const first = samples.find((s) => last.t - s.t <= 80) ?? last
  const dt = Math.max(8, last.t - first.t)
  let vx = (last.x - first.x) / dt
  let vy = (last.y - first.y) / dt
  const speed = Math.hypot(vx, vy)
  if (speed < MIN_THROW_SPEED) return null
  if (speed > MAX_THROW_SPEED) {
    vx *= MAX_THROW_SPEED / speed
    vy *= MAX_THROW_SPEED / speed
  }
  return {
    dx: Math.round(vx * THROW_TAU_MS),
    dy: Math.round(vy * THROW_TAU_MS),
    zoomLog: 0,
    anchor: { x: 0, y: 0 },
    tau: THROW_TAU_MS,
  }
}

/** Adds a notch to the glide (or starts one); the rest of it then eases like a notch. */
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
 * Takes a whole number of px of what's left (at least 1), or all of it once it's down to
 * `rest` px, so a glide adds up to exactly the notches' total.
 */
function takePx(left: number, f: number, rest = 1): number {
  if (Math.abs(left) <= rest) return left
  const step = Math.round(left * f)
  return step === 0 ? Math.sign(left) : step
}

/** One frame `dtMs` long: the viewport moved by its share, and what's left (null when done). */
export function glideStep(
  vp: Viewport,
  glide: WheelGlide,
  dtMs: number,
): { viewport: Viewport; rest: WheelGlide | null } {
  const f = 1 - Math.exp(-dtMs / (glide.tau ?? GLIDE_TAU_MS))
  const zoomLog = Math.abs(glide.zoomLog) < 0.002 ? glide.zoomLog : glide.zoomLog * f
  // A throw's last few px go at once, rather than creeping 1px a frame.
  const restPx = glide.tau ? 3 : 1
  const dx = takePx(glide.dx, f, restPx)
  const dy = takePx(glide.dy, f, restPx)
  let viewport = vp
  if (zoomLog !== 0) viewport = zoomAt(viewport, glide.anchor, viewport.zoom * Math.exp(zoomLog))
  if (dx !== 0 || dy !== 0) viewport = panBy(viewport, dx, dy)
  // At 10% or 400% the zoom stops, so what's left of it goes too.
  const zoomLeft = viewport.zoom === vp.zoom && zoomLog !== 0 ? 0 : glide.zoomLog - zoomLog
  const rest = { ...glide, dx: glide.dx - dx, dy: glide.dy - dy, zoomLog: zoomLeft }
  const done = rest.dx === 0 && rest.dy === 0 && rest.zoomLog === 0
  return { viewport, rest: done ? null : rest }
}
