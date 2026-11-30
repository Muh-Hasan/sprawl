import { memo, useCallback, useState } from 'react'
import { IconScribble } from '@tabler/icons-react'
import { DRAWING_DEFAULT_TITLE } from '@shared/constants'
import type { CanvasItem } from '@shared/types'
import { TitleInput } from '@/components/TitleInput'
import { leaveGhost } from '@/lib/ghost'
import { cn } from '@/lib/utils'
import { useDrawingStore } from '@/stores/drawingStore'
import { useSelectionStore } from '@/stores/selectionStore'
import { thumbFit } from '../../drawing/sceneFrame'
import { renameDrawingCard } from '../drawings'
import { takeFresh, takeRemoved } from '../fresh'
import { LIFT, OUTLINE } from './cardStyles'

interface DrawingCardProps {
  item: CanvasItem
  /** Below 40% zoom: no shadow or footer hint, to stay fast. */
  simplified: boolean
}

/**
 * A drawing card (UI_SPEC §4.6): the drawing's thumbnail over a footer with its title.
 * Double-clicking (or Enter, or the menu's Open) opens the scene on the canvas to draw in
 * (`DrawInPlace`); the card hides until drawing ends, then fits what's drawn. The menu's Rename
 * types a new title in place of the footer's. Its size comes from the drawing, so it has no
 * resize handles. The thumbnail (`sprawl-file://thumb/<id>?v=<updated_at>`) shows at the size
 * it was drawn, lined up with the scene.
 */
export const DrawingCard = memo(function DrawingCard({ item, simplified }: DrawingCardProps) {
  const selected = useSelectionStore((s) => s.selected.has(item.id))
  const transient = useSelectionStore((s) => s.transient?.get(item.id))
  const dragging = useSelectionStore((s) => s.gesture === 'move' && selected)
  const editing = useDrawingStore((s) => s.editing === item.id)
  const renaming = useSelectionStore((s) => s.editing === item.id)
  const [fresh, setFresh] = useState(() => takeFresh(item.id))
  const title = item.drawing?.title || DRAWING_DEFAULT_TITLE
  const thumb = item.drawing?.thumbUrl ?? null
  const [fit, setFit] = useState<ReturnType<typeof thumbFit>>('scale-down')
  const rect = transient ?? item

  // A deleted card leaves a still copy behind that shrinks away (DESIGN_SYSTEM §6).
  const setRef = useCallback(
    (el: HTMLDivElement | null) => {
      if (!el) return
      const parent = el.parentElement
      return () => {
        if (takeRemoved(item.id)) leaveGhost(el, parent, 'card')
      }
    },
    [item.id],
  )

  return (
    <div
      ref={setRef}
      data-testid="drawing-card"
      data-card-id={item.id}
      data-selected={selected || undefined}
      data-dragging={dragging || undefined}
      data-editing={editing || undefined}
      data-fresh={fresh || undefined}
      aria-label={`Drawing: ${title}`}
      onAnimationEnd={(e) => {
        if (e.target === e.currentTarget && e.animationName === 'card-pop') setFresh(false)
      }}
      className={cn(
        'group absolute flex flex-col rounded-xl border border-border bg-card p-1.5',
        OUTLINE,
        !simplified && 'shadow-(--shadow-card)',
        !simplified && !editing && LIFT,
        dragging &&
          '-translate-y-1 scale-[1.02] opacity-95 shadow-(--shadow-lift) motion-reduce:translate-y-0 motion-reduce:scale-100',
        selected && !editing ? 'outline-selection' : 'outline-transparent',
        // The open drawing shows the scene right where the card is.
        editing && 'invisible',
      )}
      style={{ left: rect.x, top: rect.y, width: rect.w, height: rect.h, zIndex: item.z }}
    >
      <div className="relative min-h-0 flex-1 overflow-hidden rounded-lg bg-inset">
        {thumb ? (
          <img
            data-testid="drawing-card-thumb"
            src={thumb}
            alt=""
            draggable={false}
            onLoad={(e) =>
              setFit(thumbFit(e.currentTarget.naturalWidth, e.currentTarget.naturalHeight))
            }
            className={cn(
              'pointer-events-none size-full select-none',
              fit === 'contain' ? 'object-contain' : 'object-scale-down',
            )}
          />
        ) : (
          <div className="grid size-full place-items-center text-subtle-foreground">
            <IconScribble stroke={1.5} aria-hidden className="size-6" />
          </div>
        )}
      </div>
      <div className="flex h-[34px] shrink-0 items-center gap-2 px-2 text-[13px] font-medium text-foreground">
        <IconScribble
          stroke={1.75}
          aria-hidden
          className="size-[15px] shrink-0 text-muted-foreground"
        />
        {renaming ? (
          <TitleInput
            title={title}
            label="Drawing title"
            testId="drawing-card-rename-input"
            className="-mx-1 h-6 flex-1"
            onDone={(next) => {
              const sel = useSelectionStore.getState()
              if (sel.editing === item.id) sel.setEditing(null)
              if (next !== null) void renameDrawingCard(item.id, next)
            }}
          />
        ) : (
          <span data-testid="drawing-card-title" className="min-w-0 flex-1 truncate">
            {title}
          </span>
        )}
        {!simplified && !renaming && (
          <span className="shrink-0 text-xs font-normal text-subtle-foreground">
            Double-click to draw
          </span>
        )}
      </div>
    </div>
  )
})
