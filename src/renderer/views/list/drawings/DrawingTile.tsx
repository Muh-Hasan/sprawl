import { memo, useState } from 'react'
import {
  IconCopy,
  IconCursorText,
  IconDots,
  IconFocus2,
  IconLayoutDashboard,
  IconScribble,
  IconTrash,
} from '@tabler/icons-react'
import type { DrawingSummary } from '@shared/types'
import { IconButton } from '@/components/IconButton'
import { DropdownMenuContent, DropdownMenuItem } from '@/components/Menu'
import { DropdownMenu, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'
import { drawingMeta } from './drawingActions'

export interface TileActions {
  open(drawing: DrawingSummary): void
  rename(id: string, title: string): void
  place(id: string): void
  show(id: string): void
  duplicate(id: string): void
  /** Asks first (UI_SPEC §11). */
  remove(drawing: DrawingSummary): void
}

/** The title, typed in place of the tile's title: Enter or a click away saves, Esc cancels. */
function TitleInput({ title, onDone }: { title: string; onDone(title: string | null): void }) {
  const [value, setValue] = useState(title)
  return (
    <input
      data-testid="drawing-tile-rename-input"
      aria-label="Drawing title"
      autoFocus
      value={value}
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => setValue(e.target.value)}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (e.key === 'Enter') onDone(value)
        else if (e.key === 'Escape') onDone(null)
      }}
      onBlur={() => onDone(value)}
      className="-mx-1 h-6 min-w-0 rounded-[6px] bg-muted px-1 text-base font-medium text-foreground outline-none"
    />
  )
}

/**
 * One drawing in the List's grid (UI_SPEC §7): its thumbnail on `--inset`, the title and where it
 * is ("On canvas · edited 2h ago"). A click opens it on the canvas; the menu renames, places or
 * shows it, duplicates and deletes it.
 */
export const DrawingTile = memo(function DrawingTile({
  drawing,
  now,
  actions,
}: {
  drawing: DrawingSummary
  now: number
  actions: TileActions
}) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [renaming, setRenaming] = useState(false)
  return (
    <div
      role="button"
      tabIndex={0}
      data-testid="drawing-tile"
      data-drawing-id={drawing.id}
      aria-label={`Open ${drawing.title}`}
      onClick={() => !renaming && actions.open(drawing)}
      onKeyDown={(e) => {
        if (e.target === e.currentTarget && e.key === 'Enter') actions.open(drawing)
      }}
      className={cn(
        'group relative flex cursor-default flex-col overflow-hidden rounded-[14px] border border-border bg-card text-left outline-none transition-[border-color,translate] duration-180 ease-(--ease-out) hover:-translate-y-0.5 hover:border-border-strong focus-visible:ring-[3px] focus-visible:ring-ring/50 motion-reduce:hover:translate-y-0',
        menuOpen && 'border-border-strong',
      )}
    >
      <span className="flex h-[150px] shrink-0 items-center justify-center overflow-hidden bg-inset p-3">
        {drawing.thumbUrl ? (
          <img
            data-testid="drawing-tile-thumb"
            src={drawing.thumbUrl}
            alt=""
            draggable={false}
            className="pointer-events-none size-full min-h-0 object-contain select-none"
          />
        ) : (
          <IconScribble stroke={1.5} aria-hidden className="size-6 text-subtle-foreground" />
        )}
      </span>
      <span className="flex flex-col gap-0.5 px-3.5 py-3">
        {renaming ? (
          <TitleInput
            title={drawing.title}
            onDone={(title) => {
              setRenaming(false)
              if (title !== null && title !== drawing.title) actions.rename(drawing.id, title)
            }}
          />
        ) : (
          <span data-testid="drawing-tile-title" className="truncate text-base font-medium">
            {drawing.title}
          </span>
        )}
        <span data-testid="drawing-tile-meta" className="truncate text-sm text-subtle-foreground">
          {drawingMeta(drawing, now)}
        </span>
      </span>
      <span
        className={cn(
          'absolute top-2 right-2 rounded-[9px] bg-popover opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100',
          menuOpen && 'opacity-100',
        )}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
      >
        <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
          <DropdownMenuTrigger asChild>
            <IconButton data-testid="drawing-tile-menu" icon={IconDots} label="More" size="sm" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-44">
            {/* On the next frame: the closing menu would take the field's focus back. */}
            <DropdownMenuItem
              data-testid="drawing-tile-rename"
              onSelect={() => requestAnimationFrame(() => setRenaming(true))}
            >
              <IconCursorText stroke={1.75} />
              Rename
            </DropdownMenuItem>
            {drawing.onCanvas ? (
              <DropdownMenuItem
                data-testid="drawing-tile-show"
                onSelect={() => actions.show(drawing.id)}
              >
                <IconFocus2 stroke={1.75} />
                Show on canvas
              </DropdownMenuItem>
            ) : (
              <DropdownMenuItem
                data-testid="drawing-tile-place"
                onSelect={() => actions.place(drawing.id)}
              >
                <IconLayoutDashboard stroke={1.75} />
                Place on canvas
              </DropdownMenuItem>
            )}
            <DropdownMenuItem
              data-testid="drawing-tile-duplicate"
              onSelect={() => actions.duplicate(drawing.id)}
            >
              <IconCopy stroke={1.75} />
              Duplicate
            </DropdownMenuItem>
            <DropdownMenuItem
              data-testid="drawing-tile-delete"
              variant="destructive"
              onSelect={() => actions.remove(drawing)}
            >
              <IconTrash stroke={1.75} />
              Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </span>
    </div>
  )
})
