import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { RefInfo, RefTarget } from '../../../../src/shared/types'

const lookup = vi.fn<(targets: RefTarget[]) => Promise<RefInfo[]>>()
const listeners = new Map<string, () => void>()

// The store talks to main only through window.sprawl.
vi.stubGlobal('window', {
  sprawl: { refs: { lookup } },
  addEventListener: (type: string, fn: () => void) => listeners.set(type, fn),
})

const { useRefStore, watchRef, refreshRefs, primeRef } =
  await import('../../../../src/renderer/stores/refStore')
const { useCanvasStore } = await import('../../../../src/renderer/stores/canvasStore')

/** Main's answer: each target titled after its id, `gone` ones deleted. */
let titles: Record<string, string> = {}
const gone = new Set<string>()

const note = (id: string): RefTarget => ({ kind: 'note', id })
const info = (key: string) => useRefStore.getState().infos[key]
const settle = () => vi.advanceTimersByTimeAsync(0)

beforeEach(() => {
  vi.useFakeTimers()
  titles = {}
  gone.clear()
  useRefStore.setState({ infos: {} })
  lookup.mockReset().mockImplementation(async (targets) =>
    targets.map((t) => ({
      ...t,
      title: gone.has(t.id) ? '' : (titles[t.id] ?? t.id),
      color: t.kind === 'note' ? 'sand' : null,
      deleted: gone.has(t.id),
    })),
  )
})

afterEach(() => {
  vi.useRealTimers()
})

describe('refStore', () => {
  it('looks up the pills that show together in one call', async () => {
    const stops = [watchRef(note('a')), watchRef(note('b')), watchRef(note('a'))]
    await settle()
    expect(lookup).toHaveBeenCalledTimes(1)
    expect(lookup.mock.calls[0]![0]).toEqual([note('a'), note('b')])
    expect(info('note:a')).toMatchObject({ title: 'a', color: 'sand', deleted: false })
    stops.forEach((stop) => stop())
  })

  it('looks the targets on screen up again after a change, once it settles', async () => {
    const stopA = watchRef(note('a'))
    const stopB = watchRef({ kind: 'drawing', id: 'd' })
    await settle()
    lookup.mockClear()

    titles.a = 'Renamed'
    gone.add('d')
    refreshRefs()
    refreshRefs()
    await vi.advanceTimersByTimeAsync(399)
    expect(lookup).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(lookup).toHaveBeenCalledTimes(1)
    expect(info('note:a')?.title).toBe('Renamed')
    expect(info('drawing:d')).toMatchObject({ deleted: true, color: null })

    // A pill that went away isn't looked up any more.
    stopB()
    lookup.mockClear()
    refreshRefs()
    await vi.advanceTimersByTimeAsync(400)
    expect(lookup.mock.calls[0]![0]).toEqual([note('a')])
    stopA()
  })

  it('refreshes when the canvas changes, and does nothing with no pills on screen', async () => {
    const stop = watchRef(note('a'))
    await settle()
    lookup.mockClear()
    useCanvasStore.setState({ items: new Map() })
    await vi.advanceTimersByTimeAsync(400)
    expect(lookup).toHaveBeenCalledTimes(1)

    stop()
    lookup.mockClear()
    useCanvasStore.setState({ items: new Map() })
    listeners.get('focus')?.()
    await vi.advanceTimersByTimeAsync(400)
    expect(lookup).not.toHaveBeenCalled()
  })

  it('shows a picked target at once', () => {
    primeRef({ kind: 'note', id: 'p', title: 'Picked', color: 'sky', deleted: false })
    expect(info('note:p')?.title).toBe('Picked')
  })

  it('keeps what it had when a lookup fails', async () => {
    primeRef({ kind: 'note', id: 'a', title: 'Kept', color: 'sky', deleted: false })
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    lookup.mockRejectedValueOnce(new Error('closed'))
    const stop = watchRef(note('a'))
    await settle()
    expect(info('note:a')?.title).toBe('Kept')
    expect(error).toHaveBeenCalled()
    stop()
    error.mockRestore()
  })
})
