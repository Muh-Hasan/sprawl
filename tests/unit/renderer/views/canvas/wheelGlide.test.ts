import { describe, expect, it } from 'vitest'
import {
  addNotch,
  glideStep,
  isWheelNotch,
  type WheelGlide,
} from '../../../../../src/renderer/views/canvas/wheelGlide'
import type { Viewport } from '../../../../../src/renderer/views/canvas/Viewport'

/** Runs a glide to the end in 60fps frames; returns the end viewport and the frame count. */
function run(vp: Viewport, glide: WheelGlide): { vp: Viewport; frames: number } {
  let rest: WheelGlide | null = glide
  let frames = 0
  while (rest) {
    const step = glideStep(vp, rest, 1000 / 60)
    vp = step.viewport
    rest = step.rest
    frames++
    if (frames > 200) throw new Error('the glide never ends')
  }
  return { vp, frames }
}

describe('isWheelNotch', () => {
  it('tells a mouse wheel from a touchpad', () => {
    expect(isWheelNotch({ deltaMode: 0, wheelDeltaY: -120 })).toBe(true)
    expect(isWheelNotch({ deltaMode: 0, wheelDeltaX: 240 })).toBe(true)
    expect(isWheelNotch({ deltaMode: 1 })).toBe(true)
    expect(isWheelNotch({ deltaMode: 0, wheelDeltaY: -7 })).toBe(false)
    expect(isWheelNotch({ deltaMode: 0, wheelDeltaX: 120, wheelDeltaY: 120 })).toBe(false)
    expect(isWheelNotch({ deltaMode: 0 })).toBe(false)
  })
})

describe('glideStep', () => {
  const start = { x: 0, y: 0, zoom: 1 }

  it('pans by exactly the notches, easing out over a few frames', () => {
    const glide = addNotch(addNotch(null, { dy: -100 }), { dy: -100, dx: 30 })
    const first = glideStep(start, glide, 1000 / 60)
    expect(first.viewport.y).toBeLessThan(-30)
    expect(first.viewport.y).toBeGreaterThan(-200)
    const { vp, frames } = run(start, glide)
    expect(vp).toEqual({ x: 30, y: -200, zoom: 1 })
    expect(frames).toBeLessThan(30)
  })

  it('zooms by the notches around the anchor, which stays put', () => {
    const anchor = { x: 300, y: 200 }
    const glide = addNotch(null, { zoomLog: Math.log(1.5), anchor })
    const { vp } = run(start, glide)
    expect(vp.zoom).toBeCloseTo(1.5, 6)
    expect((anchor.x - vp.x) / vp.zoom).toBeCloseTo(300, 6)
    expect((anchor.y - vp.y) / vp.zoom).toBeCloseTo(200, 6)
  })

  it('ends when the zoom hits its limit', () => {
    const glide = addNotch(null, { zoomLog: Math.log(100), anchor: { x: 0, y: 0 } })
    expect(run(start, glide).vp.zoom).toBe(4)
  })

  it('a longer frame covers more of the way', () => {
    const glide = addNotch(null, { dx: 100 })
    expect(glideStep(start, glide, 40).viewport.x).toBeGreaterThan(
      glideStep(start, glide, 10).viewport.x,
    )
  })
})
