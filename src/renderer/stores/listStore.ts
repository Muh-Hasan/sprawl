import { create } from 'zustand'
import type { NoteColor } from '@shared/constants'
import { defaultSettings, type Settings } from '@shared/schemas'
import type { ListSort, ListTab } from '@shared/types'

type ListFilter = Settings['listFilter']

/** The List's two sides: notes, or the drawings grid. */
export type ListKind = 'notes' | 'drawings'

interface ListState {
  /** Notes or Drawings (the header's switch; not remembered across launches). */
  kind: ListKind
  /** The tab, colors and sort, remembered in the `listFilter` setting. */
  filter: ListFilter
  /** The filter has been read from settings. */
  loaded: boolean
  /** The title filter (not remembered). */
  text: string
  /** Bumped whenever notes change, so the list and the overdue badge refetch. */
  rev: number
  /**
   * Bumped when a note's own fields are saved (a card edit, the note panel), so the sidebar's
   * Recent notes and overdue badge stay current. The List doesn't refetch on it, so its rows
   * don't jump while you type in the panel.
   */
  edits: number
  load(): Promise<void>
  setKind(kind: ListKind): void
  setTab(tab: ListTab): void
  toggleColor(color: NoteColor): void
  setSort(sort: ListSort): void
  setText(text: string): void
  /** Clears the title filter and the colors (the empty state's Clear filters). */
  clearFilters(): void
  changed(): void
  edited(): void
}

/**
 * The List view's filter (PRODUCT §3.3) and a revision that anything changing notes bumps, so
 * the list and the sidebar's overdue badge stay current.
 */
export const useListStore = create<ListState>()((set, get) => {
  const save = (filter: ListFilter): void => {
    set({ filter })
    void window.sprawl.settings.set('listFilter', filter)
  }
  return {
    kind: 'notes',
    filter: defaultSettings().listFilter,
    loaded: false,
    text: '',
    rev: 0,
    edits: 0,
    load: async () => {
      if (get().loaded) return
      const filter = await window.sprawl.settings.get('listFilter')
      if (!get().loaded) set({ filter, loaded: true })
    },
    setKind: (kind) => set({ kind }),
    setTab: (tab) => {
      // A tab is a Notes tab: picking one shows the notes.
      set({ kind: 'notes' })
      const apply = (): void => {
        if (get().filter.tab !== tab) save({ ...get().filter, tab })
      }
      // Picked before the saved filter loaded (the morning summary's Due tab): load it first,
      // so its colors and sort aren't lost.
      if (get().loaded) apply()
      else void get().load().then(apply)
    },
    toggleColor: (color) => {
      const { colors } = get().filter
      const next = colors.includes(color) ? colors.filter((c) => c !== color) : [...colors, color]
      save({ ...get().filter, colors: next })
    },
    setSort: (sort) => save({ ...get().filter, sort }),
    setText: (text) => set({ text }),
    clearFilters: () => {
      set({ text: '' })
      if (get().filter.colors.length > 0) save({ ...get().filter, colors: [] })
    },
    changed: () => set((s) => ({ rev: s.rev + 1 })),
    edited: () => set((s) => ({ edits: s.edits + 1 })),
  }
})
