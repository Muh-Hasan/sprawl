import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DrawingSummary } from '../../../../../src/shared/types'
import {
  createDrawingSaver,
  DRAWING_SAVE_MS,
  thumbDimensions,
  type DrawingSnapshot,
} from '../../../../../src/renderer/views/drawing/drawingSave'
import { inkOfColor, toolOfType } from '../../../../../src/renderer/views/drawing/inks'

describe('thumbDimensions', () => {
  it('scales a big scene down to 480px on its longest side', () => {
    expect(thumbDimensions(1200, 600)).toEqual({ width: 480, height: 240, scale: 0.4 })
    expect(thumbDimensions(500, 1000)).toEqual({ width: 240, height: 480, scale: 0.48 })
    const odd = thumbDimensions(1001, 333)
    expect(odd.width).toBe(480)
    expect(odd.height).toBeLessThanOrEqual(480)
  })

  it('keeps a small scene at its own size, never scaled up', () => {
    expect(thumbDimensions(200, 144)).toEqual({ width: 200, height: 144, scale: 1 })
    expect(thumbDimensions(480, 10)).toEqual({ width: 480, height: 10, scale: 1 })
    expect(thumbDimensions(0, 0)).toEqual({ width: 1, height: 1, scale: 1 })
  })
})

describe('inks and tools', () => {
  it('maps the active tool and stroke color to the tool bar', () => {
    expect(toolOfType('freedraw')).toBe('pen')
    expect(toolOfType('selection')).toBe('select')
    expect(toolOfType('diamond')).toBeNull()
    expect(inkOfColor('#E9C46A')).toBe('sand')
    expect(inkOfColor('#1e1e1e')).toBeNull()
  })
})

const summary = (n: number): DrawingSummary => ({
  id: 'dr',
  title: 'Untitled drawing',
  thumbUrl: `sprawl-file://thumb/dr?v=${n}`,
  createdAt: 1,
  updatedAt: n,
  onCanvas: true,
})

const png = (n: number) => new Uint8Array([n])

/** A scene snapshot whose thumbnail renders as `[n]`, or fails to. */
const snap =
  (scene: string, n: number, opts: { empty?: boolean; fail?: boolean } = {}) =>
  (): DrawingSnapshot => ({
    scene,
    empty: opts.empty ?? false,
    thumb: () => (opts.fail ? Promise.reject(new Error('no canvas')) : Promise.resolve(png(n))),
  })

describe('drawing saver', () => {
  let saved: [string, Uint8Array | null][]
  const onSaved = vi.fn<(s: DrawingSummary) => void>()
  const save = vi.fn<(scene: string, thumb: Uint8Array | null) => Promise<DrawingSummary>>()

  beforeEach(() => {
    vi.useFakeTimers()
    saved = []
    onSaved.mockReset()
    save.mockReset().mockImplementation(async (scene, thumb) => {
      saved.push([scene, thumb])
      return summary(saved.length)
    })
  })
  afterEach(() => vi.useRealTimers())

  it('saves a second after the last change, with a fresh thumbnail', async () => {
    const saver = createDrawingSaver({ save, onSaved })
    saver.change(snap('a', 1))
    await vi.advanceTimersByTimeAsync(DRAWING_SAVE_MS - 100)
    saver.change(snap('b', 2))
    await vi.advanceTimersByTimeAsync(DRAWING_SAVE_MS - 100)
    expect(saved).toEqual([])
    await vi.advanceTimersByTimeAsync(100)
    expect(saved).toEqual([['b', png(2)]])
    expect(onSaved).toHaveBeenCalledWith(summary(1))
  })

  it('saves at once on finish, and nothing when nothing changed', async () => {
    const saver = createDrawingSaver({ save, onSaved })
    await saver.finish()
    expect(save).not.toHaveBeenCalled()
    saver.change(snap('a', 1))
    await saver.finish()
    expect(saved).toEqual([['a', png(1)]])
    await vi.advanceTimersByTimeAsync(DRAWING_SAVE_MS * 2)
    expect(save).toHaveBeenCalledTimes(1)
  })

  it('sends no thumbnail for an empty scene', async () => {
    const saver = createDrawingSaver({ save, onSaved })
    saver.change(snap('empty', 1, { empty: true }))
    await saver.finish()
    expect(saved).toEqual([['empty', null]])
  })

  it('flushes at once with the latest thumbnail there is (the window is closing)', async () => {
    const saver = createDrawingSaver({ save, onSaved })
    saver.prime(snap('opened', 7)())
    await vi.advanceTimersByTimeAsync(0)
    saver.change(snap('edited', 8))
    saver.flush()
    // Sent in the same tick, without waiting for a new thumbnail.
    expect(saved).toEqual([['edited', png(7)]])
    await vi.advanceTimersByTimeAsync(DRAWING_SAVE_MS * 2)
    expect(save).toHaveBeenCalledTimes(1)
  })

  it('drops an older save still rendering its thumbnail when a flush sent a newer one', async () => {
    const saver = createDrawingSaver({ save, onSaved })
    let release: (png: Uint8Array) => void = () => {}
    saver.change(() => ({
      scene: 'older',
      empty: false,
      thumb: () => new Promise<Uint8Array>((resolve) => (release = resolve)),
    }))
    const finishing = saver.finish()
    await vi.advanceTimersByTimeAsync(0)
    saver.change(snap('newer', 2))
    saver.flush()
    release(png(1))
    await finishing
    expect(saved.map(([scene]) => scene)).toEqual(['newer'])
  })

  it('keeps the last thumbnail when a new one fails, and logs a failed save', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const saver = createDrawingSaver({ save, onSaved })
    saver.change(snap('a', 1))
    await saver.finish()
    saver.change(snap('b', 2, { fail: true }))
    await saver.finish()
    expect(saved).toEqual([
      ['a', png(1)],
      ['b', png(1)],
    ])
    save.mockRejectedValueOnce(new Error('gone'))
    saver.change(snap('c', 3))
    await saver.finish()
    expect(error).toHaveBeenCalledWith('[drawing] save failed', expect.any(Error))
    error.mockRestore()
  })
})
