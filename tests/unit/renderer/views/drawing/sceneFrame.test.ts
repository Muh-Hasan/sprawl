import { describe, expect, it } from 'vitest'
import { DRAWING_SIZE } from '../../../../../src/renderer/views/canvas/ops'
import {
  CARD_FOOTER,
  CARD_INSET,
  fitCard,
  SCENE_PADDING,
  thumbFit,
} from '../../../../../src/renderer/views/drawing/sceneFrame'

const card = { x: 100, y: 50, w: 640, h: 420 }

describe('fitCard', () => {
  it('sizes the card to the drawing plus its padding', () => {
    const rect = fitCard(card, [-40, 10, 260, 210], 'corner')
    expect(rect.w - 2 * CARD_INSET).toBe(300 + 2 * SCENE_PADDING)
    expect(rect.h - 2 * CARD_INSET - CARD_FOOTER).toBe(200 + 2 * SCENE_PADDING)
  })

  it('keeps an existing card where it is, from its top-left corner', () => {
    expect(fitCard(card, [0, 0, 500, 300], 'corner')).toMatchObject({ x: 100, y: 50 })
  })

  it('keeps a new card centered where it started', () => {
    const rect = fitCard(card, [0, 0, 300, 200], 'center')
    expect(rect.x + rect.w / 2).toBeCloseTo(card.x + card.w / 2, 0)
    expect(rect.y + rect.h / 2).toBeCloseTo(card.y + card.h / 2, 0)
  })

  it('is never smaller than a drawing card can be, and in whole px', () => {
    const rect = fitCard(card, [10.3, 20.7, 30.9, 26.1], 'center')
    expect(rect.w).toBe(DRAWING_SIZE.minW)
    expect(rect.h).toBe(DRAWING_SIZE.minH)
    for (const v of Object.values(rect)) expect(Number.isInteger(v)).toBe(true)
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
