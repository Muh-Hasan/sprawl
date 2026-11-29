import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { onDrawingEnd, useDrawingStore } from '../../../../src/renderer/stores/drawingStore'

describe('drawingStore', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    useDrawingStore.setState({ editing: null, created: false, fullScreen: false, closing: false })
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('stays open while the editor settles, then closes', async () => {
    let release!: () => void
    const settle = vi.fn(() => new Promise<void>((resolve) => (release = resolve)))
    const off = onDrawingEnd(settle)
    useDrawingStore.getState().start('card-1', { created: true })
    expect(useDrawingStore.getState()).toMatchObject({ editing: 'card-1', created: true })

    useDrawingStore.getState().stop()
    useDrawingStore.getState().stop()
    expect(settle).toHaveBeenCalledTimes(1)
    expect(useDrawingStore.getState()).toMatchObject({ editing: 'card-1', closing: true })

    release()
    await vi.runAllTimersAsync()
    expect(useDrawingStore.getState()).toMatchObject({
      editing: null,
      created: false,
      closing: false,
    })
    off()
  })

  it('closes at once with `now`, settling in the background', () => {
    const settle = vi.fn(() => new Promise<void>(() => {}))
    const off = onDrawingEnd(settle)
    useDrawingStore.getState().start('card-1')
    useDrawingStore.getState().stop({ now: true })
    expect(settle).toHaveBeenCalledTimes(1)
    expect(useDrawingStore.getState().editing).toBeNull()
    off()
  })

  it('closes after a while even if settling hangs', async () => {
    const off = onDrawingEnd(() => new Promise<void>(() => {}))
    useDrawingStore.getState().start('card-1')
    useDrawingStore.getState().stop()
    await vi.advanceTimersByTimeAsync(1999)
    expect(useDrawingStore.getState().editing).toBe('card-1')
    await vi.advanceTimersByTimeAsync(1)
    expect(useDrawingStore.getState().editing).toBeNull()
    off()
  })

  it('leaves a drawing opened meanwhile alone', async () => {
    let release!: () => void
    const off = onDrawingEnd(() => new Promise<void>((resolve) => (release = resolve)))
    useDrawingStore.getState().start('card-1')
    useDrawingStore.getState().stop()
    useDrawingStore.getState().start('card-2')
    release()
    await vi.runAllTimersAsync()
    expect(useDrawingStore.getState().editing).toBe('card-2')
    off()
  })

  it('closes straight away with no editor up', () => {
    useDrawingStore.getState().start('card-1')
    useDrawingStore.getState().stop()
    expect(useDrawingStore.getState().editing).toBeNull()
  })
})
