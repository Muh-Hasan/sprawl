import { IconBookmark, IconLink, type Icon } from '@tabler/icons-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { cn } from '@/lib/utils'
import { MENU_W, pasteAsBookmark, type NoteEditor, type PastedLink } from './pasteLink'

const OPTIONS: { key: 'link' | 'bookmark'; icon: Icon; title: string; subtext: string }[] = [
  { key: 'link', icon: IconLink, title: 'Link', subtext: 'Keep it as a link in the text' },
  { key: 'bookmark', icon: IconBookmark, title: 'Bookmark', subtext: "Show the page's preview" },
]

/**
 * The menu a pasted URL brings up in the note panel (UI_SPEC §5.1), as in Notion: keep it as a
 * link (the default; any other key or a click elsewhere keeps it too) or make it a bookmark.
 * ↑ ↓ move, Enter picks, Esc closes. The editor keeps the focus throughout.
 */
export function PasteLinkMenu({
  editor,
  pasted,
  onClose,
}: {
  editor: NoteEditor
  pasted: PastedLink
  onClose: () => void
}) {
  const [selected, setSelected] = useState(0)
  const selectedRef = useRef(0)
  const select = (i: number): void => {
    selectedRef.current = i
    setSelected(i)
  }
  const pick = useCallback(
    (key: 'link' | 'bookmark'): void => {
      onClose()
      if (key === 'bookmark') pasteAsBookmark(editor, pasted.url)
    },
    [editor, pasted.url, onClose],
  )

  useEffect(() => {
    const stop = (e: KeyboardEvent): void => {
      e.preventDefault()
      e.stopPropagation()
    }
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        stop(e)
        const i = (selectedRef.current + 1) % OPTIONS.length
        selectedRef.current = i
        setSelected(i)
      } else if (e.key === 'Enter') {
        stop(e)
        pick(OPTIONS[selectedRef.current]!.key)
      } else if (e.key === 'Escape') {
        stop(e)
        onClose()
      } else if (!['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) {
        onClose()
      }
    }
    const onDown = (e: MouseEvent): void => {
      if (!(e.target instanceof Element && e.target.closest('[data-testid="paste-link-menu"]'))) {
        onClose()
      }
    }
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('mousedown', onDown, true)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('mousedown', onDown, true)
    }
  }, [pick, onClose])

  return createPortal(
    <div
      role="listbox"
      aria-label="Paste link as"
      data-testid="paste-link-menu"
      style={{ left: pasted.x, top: pasted.y, width: MENU_W }}
      className="fixed z-50 rounded-xl border border-border bg-popover p-1.5 text-popover-foreground shadow-(--shadow-popover)"
    >
      <div className="px-2.5 pt-1.5 pb-1 text-xs text-subtle-foreground">Paste as</div>
      {OPTIONS.map((option, i) => (
        <button
          key={option.key}
          type="button"
          role="option"
          aria-selected={i === selected}
          data-testid={`paste-link-${option.key}`}
          // Keep the editor focused.
          onMouseDown={(e) => e.preventDefault()}
          onMouseEnter={() => select(i)}
          onClick={() => pick(option.key)}
          className={cn(
            'flex h-11 w-full items-center gap-2.5 rounded-lg px-2.5 text-left',
            i === selected && 'bg-muted',
          )}
        >
          <option.icon
            aria-hidden
            stroke={1.75}
            className="size-4 shrink-0 text-muted-foreground"
          />
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="truncate text-sm">{option.title}</span>
            <span className="truncate text-xs text-subtle-foreground">{option.subtext}</span>
          </span>
        </button>
      ))}
    </div>,
    document.body,
  )
}
