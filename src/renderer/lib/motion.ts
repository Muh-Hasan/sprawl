import type { Transition } from 'motion/react'

/**
 * The app's springs (DESIGN_SYSTEM §6). A spring that's interrupted (a second click before the
 * first glide ends) carries its speed into the new target instead of restarting, which is what
 * keeps quick clicking smooth.
 */
export const SPRING = {
  /** Highlights that slide between choices: quick, no overshoot to speak of. */
  snappy: { type: 'spring', stiffness: 700, damping: 50, mass: 1 },
  /** Panels and rows moving into place: a soft landing, ~2% overshoot. */
  smooth: { type: 'spring', stiffness: 420, damping: 36, mass: 1 },
  /** Small things arriving (a row, a note): a little bounce. */
  bouncy: { type: 'spring', stiffness: 520, damping: 26, mass: 1 },
} as const satisfies Record<string, Transition>

/**
 * A CSS easing token (`--ease-glide`, `--ease-bounce`, …) as a value the Web Animations API
 * takes: it can't read `var()`.
 */
export function cssEasing(token: `--${string}`): string {
  return getComputedStyle(document.documentElement).getPropertyValue(token).trim() || 'ease-out'
}
