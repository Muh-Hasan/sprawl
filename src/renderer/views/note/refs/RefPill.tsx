import { IconScribble } from '@tabler/icons-react'
import { DRAWING_DEFAULT_TITLE } from '@shared/constants'
import type { RefInfo, RefTarget } from '@shared/types'
import { NOTE_COLOR_CLASSES } from '@/lib/noteColors'
import { cn } from '@/lib/utils'
import { useRefInfo } from '@/stores/refStore'
import { openRef } from './openRef'

/** What a pill reads: the target's title as it is now, or what became of it. */
function refLabel(target: RefTarget, info: RefInfo | undefined): string {
  if (!info) return ''
  if (info.deleted) return target.kind === 'note' ? 'Deleted note' : 'Deleted drawing'
  if (info.title) return info.title
  return target.kind === 'note' ? 'Untitled' : DRAWING_DEFAULT_TITLE
}

/**
 * A `[[link]]` in a note's body (UI_SPEC §5.1): the target's color dot (a scribble for a drawing)
 * and its title, looked up as it shows. A click opens the target; a deleted one reads "Deleted
 * note" struck through and opens nothing.
 */
export function RefPill({ target }: { target: RefTarget }) {
  const info = useRefInfo(target)
  const deleted = info?.deleted ?? false
  return (
    <span
      role="link"
      aria-disabled={deleted || undefined}
      data-testid="ref-pill"
      data-ref-kind={target.kind}
      data-ref-id={target.id}
      data-deleted={deleted || undefined}
      className={cn(
        'sprawl-ref mx-px inline-flex items-center gap-1.5 rounded-md bg-muted px-1.5 align-baseline leading-[1.375] font-medium',
        deleted ? 'cursor-default text-muted-foreground line-through' : 'cursor-pointer',
      )}
      // Keep the caret where it is: a click opens the target, it doesn't select the pill.
      onMouseDown={(e) => e.preventDefault()}
      onClick={(e) => {
        e.preventDefault()
        e.stopPropagation()
        if (!deleted && info) openRef(target)
      }}
    >
      {target.kind === 'drawing' ? (
        <IconScribble
          aria-hidden
          stroke={2}
          className="size-[13px] shrink-0 text-muted-foreground"
        />
      ) : (
        <span
          aria-hidden
          className={cn(
            'size-2 shrink-0 rounded-full',
            info?.color && !deleted
              ? NOTE_COLOR_CLASSES[info.color].swatch
              : 'bg-subtle-foreground',
          )}
        />
      )}
      {refLabel(target, info) || '…'}
    </span>
  )
}
