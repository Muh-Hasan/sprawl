import type { CanvasItemKind, CanvasRect } from '@shared/types'
import { createNoteAt, createNoteIn } from './actions'
import { DRAWING_SIZE, drawnNoteRect, NOTE_SIZE, type Corner, type SizeLimits } from './ops'
import type { Point } from './Viewport'

/** A press turns into a drag after this many screen px, so a click never moves a card. */
export const DRAG_THRESHOLD = 3

/** A left-button gesture on the board (`useSelectGestures`). */
export type Drag =
  | {
      kind: 'press' | 'move'
      pointer: number
      startScreen: Point
      startWorld: Point
      /** The grabbed card: its top-left is what snaps to the grid. */
      anchor: string
      origins: ReadonlyMap<string, CanvasRect>
      /** A plain click on a card of a multi-selection selects just that card. */
      selectOnlyOnClick: boolean
    }
  | {
      kind: 'resize'
      pointer: number
      startWorld: Point
      id: string
      corner: Corner
      origin: CanvasRect
      /** The card's size limits, or 'ratio' for an image card, which keeps its aspect ratio. */
      limits: SizeLimits | 'ratio'
    }
  | { kind: 'marquee'; pointer: number; startWorld: Point; base: ReadonlySet<string> }
  /** The Note tool: a click places a default-size note, a drag draws one at that size. */
  | {
      kind: 'draw'
      pointer: number
      startScreen: Point
      startWorld: Point
      drawn: boolean
    }

type DrawDrag = Extract<Drag, { kind: 'draw' }>

/** How a card of this kind resizes (UI_SPEC §4.5–4.7). */
export function resizeLimits(kind: CanvasItemKind): SizeLimits | 'ratio' {
  if (kind === 'image') return 'ratio'
  return kind === 'drawing' ? DRAWING_SIZE : NOTE_SIZE
}

/** The note a Note tool drag has drawn so far, within the note size limits. */
export function drawnRect(drag: DrawDrag, end: Point, snap: boolean): CanvasRect {
  return drawnNoteRect(drag.startWorld, end, snap, NOTE_SIZE)
}

/**
 * Makes the note a Note tool press asked for: at the drawn size, or the default size centered
 * on the click, with its title focused.
 */
export function placeDrawn(drag: DrawDrag, end: Point, snap: boolean): void {
  if (drag.drawn) createNoteIn(drawnRect(drag, end, snap), { edit: true })
  else createNoteAt(drag.startWorld, { edit: true })
}
