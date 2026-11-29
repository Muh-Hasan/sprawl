import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

let reduced = false
vi.stubGlobal('document', { documentElement: { hasAttribute: () => reduced } })

const { dragTilt } = await import('../../../../../src/renderer/views/canvas/dragTilt')

function fakeEl() {
  const props = new Map<string, string>()
  const el = {
    style: {
      setProperty: (k: string, v: string) => props.set(k, v),
      removeProperty: (k: string) => props.delete(k),
    },
  } as unknown as HTMLElement
  const deg = (): number | undefined => {
    const v = props.get('--drag-tilt')
    return v === undefined ? undefined : parseFloat(v)
  }
  return { el, deg }
}

describe('dragTilt', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => {
    vi.useRealTimers()
    reduced = false
  })

  it('leans the way the drag goes, more when faster, up to 3°', () => {
    const { el, deg } = fakeEl()
    const tilt = dragTilt(el)
    for (let i = 0; i <= 10; i++) tilt.move(i * 5, i * 16)
    const slow = deg()!
    expect(slow).toBeGreaterThan(0)
    for (let i = 11; i <= 30; i++) tilt.move(50 + (i - 10) * 40, i * 16)
    expect(deg()!).toBeGreaterThan(slow)
    expect(deg()!).toBeLessThanOrEqual(3)
    for (let i = 31; i <= 60; i++) tilt.move(850 - (i - 30) * 40, i * 16)
    expect(deg()!).toBeLessThan(0)
  })

  it('settles flat when the pointer stops, and lets go on end', () => {
    const { el, deg } = fakeEl()
    const tilt = dragTilt(el)
    tilt.move(0, 0)
    tilt.move(30, 16)
    vi.advanceTimersByTime(150)
    expect(deg()).toBe(0)
    tilt.end()
    expect(deg()).toBeUndefined()
  })

  it("doesn't tilt with reduce motion", () => {
    reduced = true
    const { el, deg } = fakeEl()
    const tilt = dragTilt(el)
    tilt.move(0, 0)
    tilt.move(300, 16)
    expect(deg()).toBeUndefined()
  })
})
