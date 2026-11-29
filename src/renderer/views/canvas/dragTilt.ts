import { reducedMotion } from '@/stores/motionStore'

/** Degrees of tilt per px/ms of sideways speed, and the most it ever tilts. */
const TILT_PER_SPEED = 4
const MAX_TILT = 3
/** How quickly the speed follows the pointer (0..1 per move). */
const SMOOTHING = 0.12
/** With no moves for this long, the card settles back flat. */
const IDLE_MS = 120

/**
 * The tilt of cards being dragged (DESIGN_SYSTEM §6): they lean into the direction they're
 * thrown, more the faster they go, like a sticky note held by its top edge. It's written as
 * `--drag-tilt` on the canvas, which the dragged cards' `rotate` reads.
 */
export function dragTilt(el: HTMLElement) {
  let speed = 0
  let last: { x: number; t: number } | null = null
  let idle: ReturnType<typeof setTimeout> | undefined

  const write = (deg: number): void => {
    el.style.setProperty('--drag-tilt', `${deg.toFixed(2)}deg`)
  }
  return {
    /** A pointer move at screen x, at time t (ms). */
    move(x: number, t: number): void {
      if (reducedMotion()) return
      if (last && t > last.t) {
        const v = (x - last.x) / (t - last.t)
        speed += (v - speed) * SMOOTHING
        write(Math.max(-MAX_TILT, Math.min(MAX_TILT, speed * TILT_PER_SPEED)))
      }
      last = { x, t }
      clearTimeout(idle)
      idle = setTimeout(() => {
        speed = 0
        write(0)
      }, IDLE_MS)
    },
    end(): void {
      clearTimeout(idle)
      speed = 0
      last = null
      el.style.removeProperty('--drag-tilt')
    },
  }
}
