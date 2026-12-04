import { IconPlus } from '@tabler/icons-react'
import { HintTooltip } from '@/components/HintTooltip'
import { Button } from '@/components/ui/button'
import { NEW_DRAWING_SHORTCUT, NEW_NOTE_SHORTCUT, shortcutLabel } from '@/lib/shortcuts'
import { cn } from '@/lib/utils'
import { useDrawingListStore } from '@/stores/drawingListStore'
import { useListStore, type ListKind } from '@/stores/listStore'
import { newDrawing } from '@/views/canvas/drawings'
import { createListNote } from './listActions'
import { countLabel } from './listLogic'

function KindTab({ kind, label, count }: { kind: ListKind; label: string; count: string | null }) {
  const selected = useListStore((s) => s.kind === kind)
  return (
    <button
      type="button"
      role="tab"
      aria-selected={selected}
      data-testid={`list-kind-${kind}`}
      onClick={() => useListStore.getState().setKind(kind)}
      className={cn(
        'flex h-[34px] items-center gap-2 rounded-[9px] px-3 text-base font-medium outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50',
        selected ? 'bg-muted text-foreground' : 'text-muted-foreground hover:text-foreground',
      )}
    >
      {label}
      <span
        data-testid={kind === 'notes' ? 'list-count' : `list-count-${kind}`}
        className="text-xs font-normal text-subtle-foreground"
      >
        {count}
      </span>
    </button>
  )
}

/**
 * The List's header (UI_SPEC §5b): the "List" title, the Notes / Drawings switch with each side's
 * count (the notes' only while they show), and New note or New drawing.
 */
export function ListHeader({ count }: { count: number | null }) {
  const kind = useListStore((s) => s.kind)
  const tab = useListStore((s) => s.filter.tab)
  const drawings = useDrawingListStore((s) => s.rows?.length ?? null)
  return (
    <div className="flex items-center gap-6">
      <h1 className="text-title">List</h1>
      <div role="tablist" aria-label="Show" className="flex gap-1">
        <KindTab
          kind="notes"
          label="Notes"
          count={kind === 'notes' && count !== null ? countLabel(tab, count) : null}
        />
        <KindTab
          kind="drawings"
          label="Drawings"
          count={drawings === null ? null : `${drawings}`}
        />
      </div>
      {kind === 'notes' ? (
        <HintTooltip label="New note" shortcut={shortcutLabel(NEW_NOTE_SHORTCUT)}>
          <Button
            data-testid="list-new-note"
            variant="secondary"
            className="ml-auto"
            onClick={() => void createListNote()}
          >
            <IconPlus stroke={2} aria-hidden />
            New note
          </Button>
        </HintTooltip>
      ) : (
        <HintTooltip label="New drawing" shortcut={shortcutLabel(NEW_DRAWING_SHORTCUT)}>
          <Button
            data-testid="list-new-drawing"
            variant="secondary"
            className="ml-auto"
            onClick={newDrawing}
          >
            <IconPlus stroke={2} aria-hidden />
            New drawing
          </Button>
        </HintTooltip>
      )}
    </div>
  )
}
