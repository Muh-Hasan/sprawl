import { memo, useCallback, useEffect, useRef, useState } from 'react'
import type { CanvasItem } from '@shared/types'
import { leaveGhost } from '@/lib/ghost'
import { NOTE_COLOR_CLASSES } from '@/lib/noteColors'
import { cn } from '@/lib/utils'
import { useCanvasStore } from '@/stores/canvasStore'
import { useSelectionStore } from '@/stores/selectionStore'
import { takeFresh, takeRemoved } from '../fresh'
import { observeCard } from '../measure'
import { NOTE_SIZE } from '../ops'
import { CardBody } from './CardBody'
import { CardChips } from './CardChips'
import { CardTitle } from './CardTitle'
import { ResizeHandles } from './ResizeHandles'

interface NoteCardProps {
  item: CanvasItem
  /** Below 40% zoom: the title only, with no shadow, to stay fast (UI_SPEC §4.5). */
  simplified: boolean
}

/**
 * The selection outline (DESIGN_SYSTEM §8), kept 1.5px on screen, 3.5px out, at any zoom. Every
 * card has it, transparent, so selecting fades its color in.
 */
const OUTLINE =
  'outline-solid [outline-width:calc(1.5px*var(--inv-zoom,1))] [outline-offset:calc(3.5px*var(--inv-zoom,1))]'

/**
 * The hover lift (DESIGN_SYSTEM §8): 2px up with `--shadow-lift`. While lifted, a 2px strip
 * under the card keeps the pointer on it, or a pointer at the bottom edge would flicker the
 * card up and down.
 */
const LIFT =
  'hover:-translate-y-0.5 hover:shadow-(--shadow-lift) hover:after:absolute hover:after:inset-x-0 hover:after:top-full hover:after:h-0.5 hover:after:content-[""] motion-reduce:hover:translate-y-0'

/**
 * A sticky note card (UI_SPEC §4.5): title, a plain-text preview and the note's color. Its
 * height grows with the content, from the stored `h` up to the max. While a move or resize runs,
 * its rect comes from the selection store's transient rects. Under the preview is the chips row
 * (checklist, links, attachments, due). Marked done, it fades out (or, with "Show done", stays
 * faded with its title struck through).
 */
export const NoteCard = memo(function NoteCard({ item, simplified }: NoteCardProps) {
  const ref = useRef<HTMLDivElement>(null)
  const selected = useSelectionStore((s) => s.selected.has(item.id))
  const alone = useSelectionStore((s) => s.selected.size === 1)
  const editing = useSelectionStore((s) => s.editing === item.id)
  const writing = useSelectionStore((s) => s.bodyEditing === item.id)
  const transient = useSelectionStore((s) => s.transient?.get(item.id))
  const dragging = useSelectionStore((s) => s.gesture === 'move' && selected)
  const [fresh, setFresh] = useState(() => takeFresh(item.id))
  const leaving = useCanvasStore((s) => s.leaving.has(item.id))
  const done = item.note?.doneAt != null

  useEffect(() => (ref.current ? observeCard(ref.current) : undefined), [])
  // A deleted card leaves a still copy behind that shrinks away (DESIGN_SYSTEM §6). React 19
  // runs a ref's cleanup as the card unmounts, while it's still in the world layer.
  const setRef = useCallback(
    (el: HTMLDivElement | null) => {
      ref.current = el
      if (!el) return
      const parent = el.parentElement
      return () => {
        if (takeRemoved(item.id)) leaveGhost(el, parent, 'card')
      }
    },
    [item.id],
  )

  const colors = NOTE_COLOR_CLASSES[item.note?.color ?? 'stone']
  const title = item.note?.title ?? ''
  const preview = item.note?.preview ?? ''
  const rect = transient ?? item

  return (
    <div
      ref={setRef}
      data-testid="note-card"
      data-card-id={item.id}
      data-selected={selected || undefined}
      data-dragging={dragging || undefined}
      data-writing={writing || undefined}
      data-simplified={simplified || undefined}
      data-done={done || undefined}
      data-leaving={leaving || undefined}
      data-fresh={fresh || undefined}
      // Once popped in it's an ordinary card, so ending "done" can't replay the pop.
      onAnimationEnd={(e) => {
        if (e.target === e.currentTarget && e.animationName === 'card-pop') setFresh(false)
      }}
      className={cn(
        // Its transitions and animations are in globals.css (DESIGN_SYSTEM §6).
        'absolute flex flex-col overflow-visible rounded-card border px-4 py-3.5',
        OUTLINE,
        colors.bg,
        colors.border,
        colors.text,
        // Shadows are the costliest part of a card to paint, and invisible when zoomed out.
        !simplified && 'shadow-(--shadow-card)',
        !simplified && colors.hoverBorder,
        !simplified && LIFT,
        // Picked up: it lifts, grows a little and tilts with the drag (`--drag-tilt`, set by
        // the move gesture), like a sticky note in the hand; dropped, it springs back flat.
        dragging &&
          '-translate-y-1 scale-[1.04] rotate-(--drag-tilt,0deg) opacity-95 shadow-(--shadow-lift) motion-reduce:translate-y-0 motion-reduce:scale-100 motion-reduce:rotate-0',
        selected ? 'outline-selection' : 'outline-transparent',
        done && !leaving && 'opacity-50',
        // Mark done: a small pop, then it shrinks and fades away (globals.css), then hides.
        leaving && 'pointer-events-none',
      )}
      style={{
        left: rect.x,
        top: rect.y,
        width: rect.w,
        minHeight: rect.h,
        maxHeight: NOTE_SIZE.maxH,
        zIndex: item.z,
      }}
    >
      <div className="flex min-h-0 flex-col overflow-hidden">
        <CardTitle itemId={item.id} title={title} editing={editing} done={done} />
        {writing && item.refId !== null ? (
          <CardBody itemId={item.id} noteId={item.refId} />
        ) : (
          !simplified &&
          preview && (
            <p
              data-testid="note-card-preview"
              className="mt-1.5 line-clamp-4 text-xs break-words whitespace-pre-line opacity-75"
            >
              {preview}
            </p>
          )
        )}
        {!simplified && item.note && <CardChips note={item.note} />}
      </div>
      {selected && alone && <ResizeHandles />}
    </div>
  )
})
