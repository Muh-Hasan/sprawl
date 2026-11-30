import { DRAWING_THUMB_PX } from '@shared/constants'
import type { CanvasRect } from '@shared/types'
import { DRAWING_SIZE } from '../canvas/ops'

/**
 * A drawing card's size comes from its drawing (UI_SPEC §4.6): its thumbnail area is the drawing
 * plus padding, at the size it was drawn, so the card shows it as it looked in the editor.
 */

/** The thumbnail area starts past the card's 1px border and 6px padding. */
export const CARD_INSET = 7
/** The card's footer, under the thumbnail area. */
export const CARD_FOOTER = 34
/** Room around the drawing in its thumbnail (Excalidraw's export padding). */
export const SCENE_PADDING = 16

/**
 * The card for a drawing whose elements span `bounds` (`[minX, minY, maxX, maxY]`): its
 * thumbnail area is the drawing plus `SCENE_PADDING` each side, never smaller than the drawing
 * card's minimum size. A card made just now stays centered where it was (`center`), so it lands
 * in the middle of the view it was started in; an existing one keeps its top-left corner.
 */
export function fitCard(
  card: CanvasRect,
  bounds: readonly [number, number, number, number],
  anchor: 'center' | 'corner',
): CanvasRect {
  const [minX, minY, maxX, maxY] = bounds
  const w = Math.max(DRAWING_SIZE.minW, Math.ceil(maxX - minX + 2 * (SCENE_PADDING + CARD_INSET)))
  const h = Math.max(
    DRAWING_SIZE.minH,
    Math.ceil(maxY - minY + 2 * (SCENE_PADDING + CARD_INSET) + CARD_FOOTER),
  )
  if (anchor === 'corner') return { x: card.x, y: card.y, w, h }
  return {
    x: Math.round(card.x + card.w / 2 - w / 2),
    y: Math.round(card.y + card.h / 2 - h / 2),
    w,
    h,
  }
}

/**
 * How a thumbnail fills its card, at the size it was drawn. A thumbnail under the 480px cap is
 * the drawing's own size, so it isn't scaled (a small sketch in a minimum-size card stays
 * small); one at the cap was scaled down, and its card fits it exactly along its longest side.
 */
export function thumbFit(width: number, height: number): 'contain' | 'scale-down' {
  return Math.max(width, height) >= DRAWING_THUMB_PX ? 'contain' : 'scale-down'
}
