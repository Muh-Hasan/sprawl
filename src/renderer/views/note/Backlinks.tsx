import { useEffect, useRef, useState } from 'react'
import type { Backlink } from '@shared/types'
import { NOTE_COLOR_CLASSES } from '@/lib/noteColors'
import { cn } from '@/lib/utils'
import { useNoteStore } from '@/stores/noteStore'
import { useUiStore } from '@/stores/uiStore'

/** After a title edit, the snippets are fetched again once the title has saved. */
const TITLE_SETTLE_MS = 1000

/** Splits a snippet around each mention of the open note's title, so those can stand out. */
function marked(snippet: string, title: string): { text: string; mark: boolean }[] {
  if (!title) return [{ text: snippet, mark: false }]
  const out: { text: string; mark: boolean }[] = []
  const lower = snippet.toLowerCase()
  const needle = title.toLowerCase()
  let at = 0
  for (let i = lower.indexOf(needle); i !== -1; i = lower.indexOf(needle, at)) {
    if (i > at) out.push({ text: snippet.slice(at, i), mark: false })
    out.push({ text: snippet.slice(i, i + needle.length), mark: true })
    at = i + needle.length
  }
  if (at < snippet.length) out.push({ text: snippet.slice(at), mark: false })
  return out
}

/**
 * The notes that link to this one, fetched when it opens and again when the window comes back
 * (they're edited elsewhere) or its title changes (their snippets show it).
 */
function useBacklinks(noteId: string, title: string): Backlink[] {
  const [rows, setRows] = useState<{ id: string; rows: Backlink[] }>({ id: noteId, rows: [] })
  const [rev, setRev] = useState(0)
  useEffect(() => {
    let live = true
    window.sprawl.notes
      .backlinks(noteId)
      .then((rows) => live && setRows({ id: noteId, rows }))
      .catch((err: unknown) => console.error('[refs] backlinks failed', err))
    return () => {
      live = false
    }
  }, [noteId, rev])
  useEffect(() => {
    const again = (): void => setRev((r) => r + 1)
    window.addEventListener('focus', again)
    return () => window.removeEventListener('focus', again)
  }, [])
  // A rename shows in the snippets once it's saved.
  const first = useRef(true)
  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    const timer = setTimeout(() => setRev((r) => r + 1), TITLE_SETTLE_MS)
    return () => clearTimeout(timer)
  }, [title])
  return rows.id === noteId ? rows.rows : []
}

/**
 * "Linked from" (PRODUCT §3.2, UI_SPEC §5): under the body, only when other notes link here. Each
 * row is the note's color, its title and the text around the link, with this note's title
 * brighter; a click opens that note.
 */
export function Backlinks({ noteId }: { noteId: string }) {
  const title = useNoteStore((s) => (s.note?.id === noteId ? s.note.title : ''))
  const rows = useBacklinks(noteId, title)
  if (rows.length === 0) return null
  return (
    <section
      aria-label="Linked from"
      data-testid="backlinks"
      className="mt-14 border-t border-border pt-5"
    >
      <h3 className="mb-2 text-[13px] font-semibold text-muted-foreground">
        Linked from {rows.length} {rows.length === 1 ? 'note' : 'notes'}
      </h3>
      {rows.map((b) => (
        <button
          key={b.id}
          type="button"
          data-testid="backlink"
          data-note-id={b.id}
          onClick={() => useUiStore.getState().openNote(b.id)}
          className="flex h-10 w-full min-w-0 items-center gap-3 rounded-lg px-2.5 text-left transition-colors duration-120 hover:bg-muted"
        >
          <span
            aria-hidden
            className={cn('size-2.5 shrink-0 rounded-[3px]', NOTE_COLOR_CLASSES[b.color].swatch)}
          />
          <span className="max-w-[45%] shrink-0 truncate text-sm font-medium text-foreground">
            {b.title || 'Untitled'}
          </span>
          <span className="min-w-0 flex-1 truncate text-[13px] text-subtle-foreground">
            {marked(b.snippet, title).map((part, i) =>
              part.mark ? (
                <span key={i} className="text-foreground/80">
                  {part.text}
                </span>
              ) : (
                part.text
              ),
            )}
          </span>
        </button>
      ))}
    </section>
  )
}
