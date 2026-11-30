import { describe, expect, it } from 'vitest'
import { drawingMeta } from '../../../../../src/renderer/views/list/drawings/drawingActions'

describe('drawingMeta', () => {
  const now = new Date(2026, 10, 29, 15, 0).getTime()
  const hour = 3_600_000

  it('says whether the drawing is on the canvas and when it was edited', () => {
    expect(drawingMeta({ onCanvas: true, updatedAt: now - 2 * hour }, now)).toBe(
      'On canvas · edited 2h ago',
    )
    expect(drawingMeta({ onCanvas: false, updatedAt: now - 10_000 }, now)).toBe(
      'Not on canvas · edited now',
    )
    expect(drawingMeta({ onCanvas: true, updatedAt: new Date(2026, 10, 12).getTime() }, now)).toBe(
      'On canvas · edited 12 Nov',
    )
  })
})
