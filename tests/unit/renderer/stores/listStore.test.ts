import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defaultSettings } from '../../../../src/shared/schemas'
import { useListStore } from '../../../../src/renderer/stores/listStore'

describe('listStore kind', () => {
  beforeEach(() => {
    vi.stubGlobal('window', {
      sprawl: { settings: { get: vi.fn(), set: vi.fn(() => Promise.resolve()) } },
    })
    useListStore.setState({ kind: 'notes', loaded: true, filter: defaultSettings().listFilter })
  })

  it('switches between the notes and the drawings', () => {
    useListStore.getState().setKind('drawings')
    expect(useListStore.getState().kind).toBe('drawings')
  })

  it('shows the notes when a notes tab is picked from elsewhere', () => {
    useListStore.getState().setKind('drawings')
    useListStore.getState().setTab('due')
    expect(useListStore.getState()).toMatchObject({ kind: 'notes', filter: { tab: 'due' } })
  })
})
