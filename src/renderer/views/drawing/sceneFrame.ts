import { DRAWING_THUMB_PX } from '@shared/constants'
import type { CanvasRect } from '@shared/types'
import { DRAWING_SIZE } from '../canvas/ops'
import type { Point, Viewport } from '../canvas/Viewport'

/**
 * Where a drawing's scene sits on the canvas (UI_SPEC §4.6). Scene coordinates are world
 * coordinates measured from the card's thumbnail area, so a card carries its drawing when it
 * moves, and the scene opens exactly over its thumbnail.
 */

/** The thumbnail area starts past the card's 1px border and 6px padding. */
export const CARD_INSET = 7
/** The card's footer, under the thumbnail area. */
export const CARD_FOOTER = 34
/** Room around the drawing in its thumbnail (Excalidraw's export padding). */
export const SCENE_PADDING = 16

/** Excalidraw's view of the scene: `screen = (scene + scroll) × zoom`, from its own corner. */
export interface SceneScroll {
  scrollX: number
  scrollY: number
  zoom: number
}

/** Where the scene's origin is in the world: the top-left of the card's thumbnail area. */
export function sceneOrigin(card: CanvasRect): Point {
  return { x: card.x + CARD_INSET, y: card.y + CARD_INSET }
}

/**
 * Excalidraw's scroll and zoom showing the scene where the canvas shows the world. `offset` is
 * the canvas element's corner less Excalidraw's, in window px.
 */
export function sceneScroll(vp: Viewport, origin: Point, offset: Point): SceneScroll {
  return {
    scrollX: (offset.x + vp.x) / vp.zoom + origin.x,
    scrollY: (offset.y + vp.y) / vp.zoom + origin.y,
    zoom: vp.zoom,
  }
}

/** The other way round: the canvas viewport for a scroll and zoom Excalidraw moved to. */
export function viewportOfScroll(scroll: SceneScroll, origin: Point, offset: Point): Viewport {
  return {
    x: (scroll.scrollX - origin.x) * scroll.zoom - offset.x,
    y: (scroll.scrollY - origin.y) * scroll.zoom - offset.y,
    zoom: scroll.zoom,
  }
}

/** True if two views are the same, give or take rounding. */
export function sameScroll(a: SceneScroll, b: SceneScroll): boolean {
  return (
    Math.abs(a.scrollX - b.scrollX) < 1e-3 &&
    Math.abs(a.scrollY - b.scrollY) < 1e-3 &&
    Math.abs(a.zoom - b.zoom) < 1e-6
  )
}

/**
 * The card that fits a drawing whose elements span `bounds` (`[minX, minY, maxX, maxY]`, scene
 * coordinates from `origin`): its thumbnail area is the drawing plus `SCENE_PADDING` on each
 * side, centered on it, and never smaller than the drawing card's minimum size. Returns the
 * card (whole px) and the scene's new origin; the strokes stay where they are in the world.
 */
export function snapCard(
  origin: Point,
  bounds: readonly [number, number, number, number],
): { card: CanvasRect; origin: Point } {
  const [minX, minY, maxX, maxY] = bounds
  const w = Math.max(DRAWING_SIZE.minW, Math.ceil(maxX - minX + 2 * (SCENE_PADDING + CARD_INSET)))
  const h = Math.max(
    DRAWING_SIZE.minH,
    Math.ceil(maxY - minY + 2 * (SCENE_PADDING + CARD_INSET) + CARD_FOOTER),
  )
  const areaW = w - 2 * CARD_INSET
  const areaH = h - 2 * CARD_INSET - CARD_FOOTER
  const x = Math.round(origin.x + (minX + maxX) / 2 - areaW / 2) - CARD_INSET
  const y = Math.round(origin.y + (minY + maxY) / 2 - areaH / 2) - CARD_INSET
  const card = { x, y, w, h }
  return { card, origin: sceneOrigin(card) }
}

/**
 * How a thumbnail fills its card, at the size it was drawn. A thumbnail under the 480px cap is
 * the drawing's own size, so it isn't scaled (a small sketch in a minimum-size card stays
 * small); one at the cap was scaled down, and its card fits it exactly along its longest side.
 */
export function thumbFit(width: number, height: number): 'contain' | 'scale-down' {
  return Math.max(width, height) >= DRAWING_THUMB_PX ? 'contain' : 'scale-down'
}
