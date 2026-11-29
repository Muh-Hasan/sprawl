import { describe, expect, it } from 'vitest'
import { DRAWING_SIZE } from '../../../../../src/renderer/views/canvas/ops'
import { worldToScreen } from '../../../../../src/renderer/views/canvas/Viewport'
import {
  CARD_FOOTER,
  CARD_INSET,
  SCENE_PADDING,
  sameScroll,
  sceneOrigin,
  sceneScroll,
  snapCard,
  thumbFit,
  viewportOfScroll,
} from '../../../../../src/renderer/views/drawing/sceneFrame'

/** Where Excalidraw puts a scene point, in window px, with its corner at `corner`. */
function excalidrawScreen(
  scroll: { scrollX: number; scrollY: number; zoom: number },
  corner: { x: number; y: number },
  p: { x: number; y: number },
) {
  return {
    x: corner.x + (p.x + scroll.scrollX) * scroll.zoom,
    y: corner.y + (p.y + scroll.scrollY) * scroll.zoom,
  }
}

describe('scene and canvas coordinates', () => {
  const card = { x: 100, y: -40, w: 640, h: 420 }
  const origin = sceneOrigin(card)
  const vp = { x: 37, y: -12, zoom: 1.5 }
  // The canvas element at (240, 0) in the window; Excalidraw under the 44px top bar.
  const canvasCorner = { x: 240, y: 0 }

  it('puts the scene origin at the card thumbnail area', () => {
    expect(origin).toEqual({ x: 100 + CARD_INSET, y: -40 + CARD_INSET })
  })

  it('shows a scene point where the canvas shows the same world point', () => {
    for (const corner of [
      { x: 240, y: 44 },
      { x: 0, y: 0 },
    ]) {
      const offset = { x: canvasCorner.x - corner.x, y: canvasCorner.y - corner.y }
      const scroll = sceneScroll(vp, origin, offset)
      for (const p of [
        { x: 0, y: 0 },
        { x: 250, y: -80 },
      ]) {
        const world = { x: origin.x + p.x, y: origin.y + p.y }
        const onCanvas = worldToScreen(vp, world)
        const there = excalidrawScreen(scroll, corner, p)
        expect(there.x).toBeCloseTo(canvasCorner.x + onCanvas.x, 9)
        expect(there.y).toBeCloseTo(canvasCorner.y + onCanvas.y, 9)
      }
    }
  })

  it('turns an Excalidraw view back into the canvas viewport', () => {
    const offset = { x: 0, y: -44 }
    const scroll = sceneScroll(vp, origin, offset)
    const back = viewportOfScroll(scroll, origin, offset)
    expect(back.x).toBeCloseTo(vp.x, 9)
    expect(back.y).toBeCloseTo(vp.y, 9)
    expect(back.zoom).toBe(vp.zoom)
    expect(sameScroll(scroll, sceneScroll(back, origin, offset))).toBe(true)
    expect(sameScroll(scroll, { ...scroll, scrollX: scroll.scrollX + 1 })).toBe(false)
  })
})

describe('snapCard', () => {
  it('fits the card to the drawing plus its padding, and keeps the strokes in place', () => {
    const origin = { x: 107, y: 7 }
    const { card, origin: next } = snapCard(origin, [200, 100, 500, 300])
    // The thumbnail area is the drawing (300×200) plus 16px each side.
    expect(card.w - 2 * CARD_INSET).toBe(300 + 2 * SCENE_PADDING)
    expect(card.h - 2 * CARD_INSET - CARD_FOOTER).toBe(200 + 2 * SCENE_PADDING)
    // The drawing's world box starts 16px into the thumbnail area.
    expect(next).toEqual(sceneOrigin(card))
    expect(origin.x + 200 - next.x).toBe(SCENE_PADDING)
    expect(origin.y + 100 - next.y).toBe(SCENE_PADDING)
  })

  it('handles strokes up and left of where the scene started', () => {
    const { card, origin } = snapCard({ x: 0, y: 0 }, [-300, -250, -50, 10])
    expect(origin.x + SCENE_PADDING).toBe(-300)
    expect(origin.y + SCENE_PADDING).toBe(-250)
    expect(card).toEqual({
      x: -300 - SCENE_PADDING - CARD_INSET,
      y: -250 - SCENE_PADDING - CARD_INSET,
      w: 250 + 2 * (SCENE_PADDING + CARD_INSET),
      h: 260 + 2 * (SCENE_PADDING + CARD_INSET) + CARD_FOOTER,
    })
  })

  it('centers a small drawing in a minimum-size card', () => {
    const { card } = snapCard({ x: 0, y: 0 }, [100, 100, 120, 110])
    expect(card.w).toBe(DRAWING_SIZE.minW)
    expect(card.h).toBe(DRAWING_SIZE.minH)
    const area = {
      cx: card.x + CARD_INSET + (card.w - 2 * CARD_INSET) / 2,
      cy: card.y + CARD_INSET + (card.h - 2 * CARD_INSET - CARD_FOOTER) / 2,
    }
    expect(Math.abs(area.cx - 110)).toBeLessThanOrEqual(0.5)
    expect(Math.abs(area.cy - 105)).toBeLessThanOrEqual(0.5)
  })

  it('makes whole-px cards from fractional bounds', () => {
    const { card } = snapCard({ x: 0.25, y: 0.5 }, [10.3, 20.7, 410.9, 260.1])
    for (const v of Object.values(card)) expect(Number.isInteger(v)).toBe(true)
    expect(card.w - 2 * CARD_INSET).toBeGreaterThanOrEqual(400.6 + 2 * SCENE_PADDING)
  })
})

describe('thumbFit', () => {
  it('shows a thumbnail under the cap at its own size, and one at the cap filling its card', () => {
    expect(thumbFit(232, 182)).toBe('scale-down')
    expect(thumbFit(479, 120)).toBe('scale-down')
    expect(thumbFit(480, 120)).toBe('contain')
    expect(thumbFit(300, 480)).toBe('contain')
  })
})
