import { beforeEach, describe, expect, it, vi } from 'vitest'

const get = vi.fn<(key: string) => Promise<unknown>>()
const set = vi.fn<(key: string, value: unknown) => Promise<void>>()

/** A stand-in for `matchMedia('(prefers-reduced-motion: reduce)')` that tests can flip. */
const media = {
  matches: false,
  listeners: new Set<() => void>(),
  addEventListener: (_: string, fn: () => void) => media.listeners.add(fn),
  removeEventListener: (_: string, fn: () => void) => media.listeners.delete(fn),
  flip(matches: boolean) {
    media.matches = matches
    for (const fn of media.listeners) fn()
  },
}
const attrs = new Set<string>()
vi.stubGlobal('window', { sprawl: { settings: { get, set } }, matchMedia: () => media })
vi.stubGlobal('document', {
  documentElement: {
    toggleAttribute: (name: string, on: boolean) => (on ? attrs.add(name) : attrs.delete(name)),
    hasAttribute: (name: string) => attrs.has(name),
  },
})

const { reducedMotion, startMotion, useMotionStore } =
  await import('../../../../src/renderer/stores/motionStore')

beforeEach(() => {
  useMotionStore.setState({ setting: false, system: false })
  media.matches = false
  media.listeners.clear()
  attrs.clear()
  get.mockReset().mockResolvedValue(false)
  set.mockReset().mockResolvedValue(undefined)
})

describe('motionStore', () => {
  it('reduces motion once the saved setting says so', async () => {
    get.mockResolvedValue(true)
    const stop = startMotion()
    expect(reducedMotion()).toBe(false)
    await vi.waitFor(() => expect(reducedMotion()).toBe(true))
    expect(get).toHaveBeenCalledWith('reduceMotion')
    stop()
  })

  it('follows Windows while the setting is off', () => {
    const stop = startMotion()
    media.flip(true)
    expect(useMotionStore.getState().system).toBe(true)
    expect(reducedMotion()).toBe(true)
    media.flip(false)
    expect(reducedMotion()).toBe(false)
    stop()
    expect(media.listeners.size).toBe(0)
  })

  it('the switch turns motion off and on, and saves each choice', () => {
    const stop = startMotion()
    useMotionStore.getState().set(true)
    expect(reducedMotion()).toBe(true)
    useMotionStore.getState().set(false)
    expect(reducedMotion()).toBe(false)
    expect(set.mock.calls).toEqual([
      ['reduceMotion', true],
      ['reduceMotion', false],
    ])
    stop()
  })

  it('keeps motion off while Windows has it off, even with the switch off', () => {
    media.matches = true
    const stop = startMotion()
    useMotionStore.getState().set(true)
    useMotionStore.getState().set(false)
    expect(reducedMotion()).toBe(true)
    stop()
  })
})
