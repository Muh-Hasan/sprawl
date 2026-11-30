import { useMemo, useState } from 'react'
import { IconPlus, IconScribble } from '@tabler/icons-react'
import type { DrawingSummary } from '@shared/types'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { EmptyState } from '@/components/EmptyState'
import { NEW_DRAWING_SHORTCUT, shortcutKeys } from '@/lib/shortcuts'
import { useClockStore } from '@/stores/clockStore'
import { useDrawingListStore } from '@/stores/drawingListStore'
import { newDrawing, openDrawingOnCanvas } from '@/views/canvas/drawings'
import { ListHeader } from '../ListHeader'
import {
  deleteDrawing,
  duplicateDrawing,
  placeDrawing,
  renameDrawing,
  showDrawingOnCanvas,
} from './drawingActions'
import { DrawingTile, type TileActions } from './DrawingTile'

/** The dashed tile after the drawings that starts a new one (Ctrl+Shift+D). */
function NewDrawingTile() {
  return (
    <button
      type="button"
      data-testid="drawing-tile-new"
      onClick={newDrawing}
      className="flex min-h-[214px] flex-col items-center justify-center gap-2 rounded-[14px] border border-dashed border-border-strong text-sm font-medium text-muted-foreground outline-none transition-colors hover:border-muted-foreground hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
    >
      <IconPlus stroke={1.75} aria-hidden className="size-[22px]" />
      New drawing
      <span className="font-mono text-2xs text-subtle-foreground">
        {shortcutKeys(NEW_DRAWING_SHORTCUT).join(' ')}
      </span>
    </button>
  )
}

/**
 * The List's Drawings side (PRODUCT §3.5, UI_SPEC §7): every drawing as a tile, the most recently
 * edited first, then a New drawing tile. Deleting asks first.
 */
export function DrawingList() {
  const rows = useDrawingListStore((s) => s.rows)
  const now = useClockStore((s) => s.now)
  const [deleting, setDeleting] = useState<DrawingSummary | null>(null)

  const actions = useMemo<TileActions>(
    () => ({
      open: (d) => void openDrawingOnCanvas(d.id, d.onCanvas),
      rename: (id, title) => void renameDrawing(id, title),
      place: (id) => void placeDrawing(id),
      show: showDrawingOnCanvas,
      duplicate: (id) => void duplicateDrawing(id),
      remove: setDeleting,
    }),
    [],
  )

  return (
    <>
      <div className="mx-auto w-full max-w-[880px] shrink-0 px-10 pt-9">
        <ListHeader count={null} />
      </div>
      <div className="mt-6 min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-[880px] px-10 pb-16">
          {rows !== null && rows.length === 0 ? (
            <div className="pt-4">
              <EmptyState
                icon={IconScribble}
                title="Sketch something"
                testId="drawings-empty"
                action={{ label: 'New drawing', testId: 'drawings-empty-new', onClick: newDrawing }}
              >
                Press D on the canvas and drag, or start one here.
              </EmptyState>
            </div>
          ) : (
            rows !== null && (
              <div
                data-testid="drawing-grid"
                className="grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-4"
              >
                {rows.map((d) => (
                  <DrawingTile key={d.id} drawing={d} now={now} actions={actions} />
                ))}
                <NewDrawingTile />
              </div>
            )
          )}
        </div>
      </div>
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title="Delete this drawing?"
        description={
          <>
            “{deleting?.title}” and its card on the canvas go to the trash. It's deleted for good
            after 30 days.
          </>
        }
        confirmLabel="Delete"
        destructive
        testId="drawing-delete-confirm"
        onConfirm={() => {
          if (deleting) void deleteDrawing(deleting.id)
          setDeleting(null)
        }}
      />
    </>
  )
}
