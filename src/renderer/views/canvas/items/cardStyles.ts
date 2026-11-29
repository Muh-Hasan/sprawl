/** Classes every kind of card shares (DESIGN_SYSTEM §8). */

/**
 * The selection outline (DESIGN_SYSTEM §8), kept 1.5px on screen, 3.5px out, at any zoom. Every
 * card has it, transparent, so selecting fades its color in.
 */
export const OUTLINE =
  'outline-solid [outline-width:calc(1.5px*var(--inv-zoom,1))] [outline-offset:calc(3.5px*var(--inv-zoom,1))]'

/**
 * The hover lift (DESIGN_SYSTEM §8): 2px up with `--shadow-lift`. While lifted, a 2px strip
 * under the card keeps the pointer on it, or a pointer at the bottom edge would flicker the
 * card up and down.
 */
export const LIFT =
  'hover:-translate-y-0.5 hover:shadow-(--shadow-lift) hover:after:absolute hover:after:inset-x-0 hover:after:top-full hover:after:h-0.5 hover:after:content-[""] motion-reduce:hover:translate-y-0'
