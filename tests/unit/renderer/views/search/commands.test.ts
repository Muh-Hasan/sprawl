import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useLogStore } from '../../../../../src/renderer/stores/logStore'
import { useUiStore } from '../../../../../src/renderer/stores/uiStore'
import {
  matchCommands,
  paletteCommands,
  type PaletteCommand,
} from '../../../../../src/renderer/views/search/commands'

// What the commands call on the canvas and in the list isn't what's tested here.
vi.mock('../../../../../src/renderer/views/canvas/actions', () => ({
  createNoteAt: vi.fn(),
  viewCenter: vi.fn(),
  whenCanvasReady: vi.fn(),
}))
vi.mock('../../../../../src/renderer/views/canvas/camera', () => ({ zoomToFit: vi.fn() }))
vi.mock('../../../../../src/renderer/views/canvas/drawings', () => ({ newDrawing: vi.fn() }))
vi.mock('../../../../../src/renderer/views/list/listActions', () => ({ createListNote: vi.fn() }))

const commands = (state = { showDone: false, sidebarCollapsed: false }): PaletteCommand[] =>
  paletteCommands(state)
const ids = (list: PaletteCommand[]): string[] => list.map((c) => c.id)
const byId = (id: string, list = commands()): PaletteCommand => {
  const command = list.find((c) => c.id === id)
  if (!command) throw new Error(`no command ${id}`)
  return command
}

describe('paletteCommands', () => {
  it("lists PRODUCT's commands, with their keys", () => {
    expect(ids(commands())).toEqual(
      expect.arrayContaining(['new-note', 'new-drawing', 'go-log', 'zoom-fit', 'show-done']),
    )
    expect(byId('new-note').keys).toEqual(['Ctrl', 'N'])
    expect(byId('go-log').keys).toEqual(['Ctrl', '3'])
  })

  it('names the toggles for what they do now', () => {
    expect(byId('show-done').label).toBe('Show done notes')
    expect(byId('show-done', commands({ showDone: true, sidebarCollapsed: false })).label).toBe(
      'Hide done notes',
    )
    expect(byId('toggle-sidebar').label).toBe('Collapse sidebar')
    expect(
      byId('toggle-sidebar', commands({ showDone: false, sidebarCollapsed: true })).label,
    ).toBe('Expand sidebar')
  })

  describe("Go to today's log", () => {
    beforeEach(() => {
      useLogStore.setState({ day: '2026-11-20', target: null, rev: 0 })
      useUiStore.getState().setView('canvas')
    })

    it('opens the log on today, whichever day it showed last', () => {
      byId('go-log').run()
      expect(useUiStore.getState().view).toBe('log')
      expect(useLogStore.getState().day).toBeNull()
    })
  })
})

describe('matchCommands', () => {
  it('finds a command when every word starts a word of its label or keywords', () => {
    expect(ids(matchCommands(commands(), 'today'))).toEqual(['go-log'])
    expect(ids(matchCommands(commands(), 'daily log'))).toEqual(['go-log'])
    expect(ids(matchCommands(commands(), 'toggle done'))).toEqual(['show-done'])
    expect(ids(matchCommands(commands(), 'zoom fit'))).toEqual(['zoom-fit'])
    expect(ids(matchCommands(commands(), 'help'))).toEqual(['shortcuts'])
    expect(ids(matchCommands(commands(), 'export markdown'))).toEqual(['export'])
  })

  it('lists everything for no term and nothing for a word that starts none', () => {
    expect(matchCommands(commands(), '')).toHaveLength(commands().length)
    expect(matchCommands(commands(), 'import')).toEqual([])
  })
})
