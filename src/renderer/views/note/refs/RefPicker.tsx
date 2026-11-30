import { useEffect, useRef } from 'react'
import {
  SuggestionMenuController,
  useBlockNoteEditor,
  type SuggestionMenuProps,
} from '@blocknote/react'
import { IconScribble } from '@tabler/icons-react'
import { DRAWING_DEFAULT_TITLE } from '@shared/constants'
import type { RefCandidate } from '@shared/types'
import { NOTE_COLOR_CLASSES } from '@/lib/noteColors'
import { cn } from '@/lib/utils'
import { primeRef } from '@/stores/refStore'
import type { EditorSchema } from './editorSchema'

/**
 * The `[[` picker (PRODUCT §3.2, UI_SPEC §5.1): typing `[[` lists the notes and drawings whose
 * title holds what follows (`refs.targets`), and Enter or a click puts a pill in its place.
 * Esc closes it and leaves the text as typed.
 */
export function RefPicker({ noteId }: { noteId?: string }) {
  const editor = useBlockNoteEditor<
    EditorSchema['blockSchema'],
    EditorSchema['inlineContentSchema'],
    EditorSchema['styleSchema']
  >()
  return (
    <SuggestionMenuController<(query: string) => Promise<RefCandidate[]>>
      triggerCharacter="[["
      getItems={(query) => window.sprawl.refs.targets(query, noteId)}
      suggestionMenuComponent={RefMenu}
      onItemClick={(item) => {
        primeRef({ ...item, deleted: false })
        editor.insertInlineContent([{ type: 'ref', props: { kind: item.kind, id: item.id } }, ' '])
      }}
    />
  )
}

function RefMenu({
  items,
  selectedIndex,
  loadingState,
  onItemClick,
}: SuggestionMenuProps<RefCandidate>) {
  const list = useRef<HTMLDivElement>(null)
  useEffect(() => {
    list.current
      ?.querySelector(`[data-index="${selectedIndex}"]`)
      ?.scrollIntoView({ block: 'nearest' })
  }, [selectedIndex])
  return (
    <div
      role="listbox"
      id="bn-suggestion-menu"
      aria-label="Link to a note or drawing"
      data-testid="ref-picker"
      className="w-[340px] rounded-xl border border-border bg-popover p-1.5 text-popover-foreground shadow-(--shadow-popover)"
    >
      <div className="px-2.5 pt-1.5 pb-1 text-xs text-subtle-foreground">Link to</div>
      <div ref={list} className="max-h-[304px] overflow-y-auto">
        {items.map((item, i) => (
          <button
            key={`${item.kind}:${item.id}`}
            type="button"
            role="option"
            id={`bn-suggestion-menu-item-${i}`}
            aria-selected={i === selectedIndex}
            data-index={i}
            data-testid="ref-picker-option"
            data-ref-kind={item.kind}
            data-ref-id={item.id}
            // Keep the editor focused: the menu goes with it.
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onItemClick?.(item)}
            className={cn(
              'flex h-[38px] w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-sm',
              i === selectedIndex ? 'bg-muted' : 'hover:bg-muted',
            )}
          >
            {item.kind === 'drawing' ? (
              <IconScribble
                aria-hidden
                stroke={2}
                className="size-3.5 shrink-0 text-muted-foreground"
              />
            ) : (
              <span
                aria-hidden
                className={cn(
                  'size-2.5 shrink-0 rounded-[3px]',
                  item.color ? NOTE_COLOR_CLASSES[item.color].swatch : 'bg-subtle-foreground',
                )}
              />
            )}
            <span className="min-w-0 flex-1 truncate">
              {item.title || (item.kind === 'note' ? 'Untitled' : DRAWING_DEFAULT_TITLE)}
            </span>
            <span className="text-xs text-subtle-foreground">
              {item.kind === 'note' ? 'Note' : 'Drawing'}
            </span>
          </button>
        ))}
        {items.length === 0 && loadingState === 'loaded' && (
          <div className="flex h-[38px] items-center px-2.5 text-sm text-muted-foreground">
            No notes or drawings match
          </div>
        )}
      </div>
      <div className="mt-1 border-t border-border px-2.5 pt-2 pb-1 text-xs text-subtle-foreground">
        Enter to link · Esc to keep typing
      </div>
    </div>
  )
}
