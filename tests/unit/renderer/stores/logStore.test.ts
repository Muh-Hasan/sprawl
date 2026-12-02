import { beforeEach, describe, expect, it } from 'vitest'
import { useLogStore } from '../../../../src/renderer/stores/logStore'

describe('logStore.landOn', () => {
  beforeEach(() => useLogStore.setState({ day: null, target: null, rev: 0 }))

  it('shows the day, keeps the entry to land on, and reloads even the day on show', () => {
    useLogStore.getState().landOn('2026-11-20', 'e1')
    expect(useLogStore.getState()).toMatchObject({ day: '2026-11-20', target: 'e1', rev: 1 })

    useLogStore.getState().landOn('2026-11-20', 'e1')
    expect(useLogStore.getState().rev).toBe(2)
  })

  it('clearTarget lets go of the entry and leaves the day', () => {
    useLogStore.getState().landOn(null, 'e2')
    useLogStore.getState().clearTarget()
    expect(useLogStore.getState()).toMatchObject({ day: null, target: null })
  })
})
