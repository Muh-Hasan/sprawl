import { Suspense, useCallback, useEffect, useRef } from 'react'
import { leaveGhost } from '@/lib/ghost'
import { matchesShortcut, PANEL_SHORTCUTS } from '@/lib/shortcuts'
import { cn } from '@/lib/utils'
import { useNoteStore } from '@/stores/noteStore'
import { useUiStore } from '@/stores/uiStore'
import { Backlinks } from './Backlinks'
import { EditorLoader } from './editorLoader'
import { MetaSection } from './MetaSection'
import { NoteTitle } from './NoteTitle'
import { PanelFooter } from './PanelFooter'
import { PanelHeader } from './PanelHeader'

/** BlockNote loads the first time a panel opens, never at startup (ARCHITECTURE §6). */

const OPEN_LAYERS = ['dialog', 'menu', 'listbox']
  .map((role) => `[data-radix-popper-content-wrapper] [role="${role}"][data-state="open"]`)
  .join(', ')

/** Something else that owns Esc is open: a popover, a menu, a select list or a dialog. */
function escOwnedElsewhere(e: KeyboardEvent): boolean {
  if (e.defaultPrevented) {
    // BlockNote handles Esc twice over: with one of its menus open it closes the menu (the
    // editor keeps focus); otherwise it just blurs the editor, and Esc is ours to step back.
    const fromEditor = e.target instanceof Element && e.target.closest('.bn-editor') !== null
    const blurred = !document.activeElement?.closest('.bn-editor')
    return !(fromEditor && blurred)
  }
  const target = e.target instanceof Element ? e.target : null
  const layer = target?.closest(
    '[role="dialog"], [role="menu"], [role="listbox"], [role="alertdialog"]',
  )
  // Focus stays in a closing popover until its exit animation ends; that one is done with Esc.
  if (layer && layer.getAttribute('data-state') !== 'closed') return true
  // An open popover, menu or select (not a tooltip, and not one playing its closing animation).
  return document.querySelector(OPEN_LAYERS) !== null
}

/**
 * Panel keys (PRODUCT §4): Ctrl+Shift+Enter toggles full page; Ctrl+Enter marks the note done
 * (or not done again); Esc steps back, full page → side panel → closed, after any open menu or
 * popover has had it.
 */
function usePanelKeys(): void {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      const ui = useUiStore.getState()
      if (ui.openNoteId === null) return
      if (matchesShortcut(e, PANEL_SHORTCUTS.fullPage)) {
        e.preventDefault()
        ui.setPanelMode(ui.panelMode === 'full' ? 'side' : 'full')
      } else if (matchesShortcut(e, PANEL_SHORTCUTS.markDone)) {
        // Only from inside the panel (the canvas has its own Ctrl+Enter for the selection), and
        // not when the editor took it: in a checklist item it ticks the item.
        const inPanel = e.target instanceof Element && e.target.closest('[data-note-panel]')
        if (!inPanel || e.defaultPrevented) return
        e.preventDefault()
        const notes = useNoteStore.getState()
        notes.setDone(notes.note?.doneAt == null)
      } else if (matchesShortcut(e, PANEL_SHORTCUTS.close)) {
        if (escOwnedElsewhere(e)) return
        e.preventDefault()
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
        ui.stepBack()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])
}

/**
 * Holds the open note in the note store (shared with a card being written in), and saves on
 * window blur and unload. Releasing it on close or switch saves what's pending.
 */
function useOpenNote(id: string | null): void {
  useEffect(() => {
    if (id === null) return
    const notes = useNoteStore.getState()
    void notes.acquire(id)
    return () => notes.release(id)
  }, [id])
  useEffect(() => {
    const flush = (): void => useNoteStore.getState().flush()
    window.addEventListener('blur', flush)
    window.addEventListener('beforeunload', flush)
    return () => {
      window.removeEventListener('blur', flush)
      window.removeEventListener('beforeunload', flush)
    }
  }, [])
}

/**
 * The note panel (UI_SPEC §5): the header, the title with the meta rows under it, the BlockNote
 * body, the notes linking here and the save status in the footer. Side mode is a card floating over the view; full page
 * covers the main area with the content in a centered 720px column. It stays the same element
 * either way, so the editor keeps its place.
 */
export function NotePanel() {
  const id = useUiStore((s) => s.openNoteId)
  const full = useUiStore((s) => s.panelMode === 'full')
  const note = useNoteStore((s) => s.note)
  const body = useRef<HTMLDivElement>(null)
  useOpenNote(id)
  usePanelKeys()

  const ready = note !== null && note.id === id
  const content = useRef<HTMLDivElement>(null)
  const aside = useRef<HTMLElement>(null)
  // Another note opening in the open panel (DESIGN_SYSTEM §6): the old one stays on screen, still
  // and inert, until the new one has loaded, then they cross-fade, so the panel never blanks.
  const holdRef = useCallback((el: HTMLDivElement | null) => {
    if (!el) return
    return () => {
      if (useUiStore.getState().openNoteId !== null) leaveGhost(el, aside.current, 'swap', 1500)
    }
  }, [])
  const shownId = ready ? note.id : null
  useEffect(() => {
    if (shownId === null) return
    const held = aside.current?.querySelector<HTMLElement>('[data-ghost="swap"]')
    if (!held) return
    held.dataset.gone = ''
    content.current?.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: 160,
      easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
    })
  }, [shownId])
  const focusBody = (): void => {
    body.current?.querySelector<HTMLElement>('[contenteditable="true"]')?.focus()
  }

  return (
    <aside
      ref={aside}
      data-testid="note-panel"
      data-note-panel
      data-mode={full ? 'full' : 'side'}
      data-note-id={ready ? note.id : undefined}
      aria-label="Note"
      onBlur={(e) => {
        // Focus left the panel: save now rather than in 500ms.
        if (!e.currentTarget.contains(e.relatedTarget as Node | null))
          useNoteStore.getState().flush()
      }}
      className={cn(
        'group/panel relative flex h-full flex-col overflow-hidden',
        full ? 'bg-surface' : 'rounded-2xl border border-border bg-card shadow-(--shadow-panel)',
      )}
    >
      {ready && (
        <div ref={holdRef} data-panel-content className="flex min-h-0 flex-1 flex-col">
          <PanelHeader />
          <div className="min-h-0 flex-1 overflow-y-auto">
            <div
              ref={content}
              className={full ? 'mx-auto w-full max-w-[720px] px-10 pt-12 pb-20' : 'px-8 pt-7 pb-8'}
            >
              <NoteTitle onEnter={focusBody} />
              <MetaSection />
              <div ref={body} className="min-h-24">
                <Suspense fallback={<div data-testid="note-editor-loading" className="h-24" />}>
                  <EditorLoader.Component key={note.id} bodyJson={note.bodyJson} noteId={note.id} />
                </Suspense>
              </div>
              <Backlinks noteId={note.id} />
            </div>
          </div>
          <PanelFooter />
        </div>
      )}
    </aside>
  )
}
