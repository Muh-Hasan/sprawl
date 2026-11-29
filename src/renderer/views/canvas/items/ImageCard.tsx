import { memo, useCallback, useState } from 'react'
import { IconPhotoOff } from '@tabler/icons-react'
import { toast } from 'sonner'
import type { CanvasItem } from '@shared/types'
import { Button } from '@/components/ui/button'
import { leaveGhost } from '@/lib/ghost'
import { cn } from '@/lib/utils'
import { useSelectionStore } from '@/stores/selectionStore'
import { deleteSelection } from '../actions'
import { takeFresh, takeRemoved } from '../fresh'
import { LIFT, OUTLINE } from './cardStyles'
import { imageSrc, reloadImage } from './imageSrc'
import { ResizeHandles } from './ResizeHandles'

interface ImageCardProps {
  item: CanvasItem
  /** Below 40% zoom: no shadow or name bar, to stay fast. */
  simplified: boolean
}

/**
 * The placeholder for an image whose file isn't in the vault any more (PRODUCT §5): Locate…
 * asks for the file and copies it back in; Remove deletes the card (undoable).
 */
function MissingImage({ item, onLocated }: { item: CanvasItem; onLocated: () => void }) {
  const locate = async (): Promise<void> => {
    if (item.refId === null) return
    try {
      const found = await window.sprawl.files.locate(item.refId)
      if (!found) return
      reloadImage(item.refId)
      onLocated()
    } catch (err) {
      console.error('[canvas] locate failed', err)
      toast.error(`Couldn't use that file.`)
    }
  }
  const remove = (): void => {
    useSelectionStore.getState().select([item.id])
    deleteSelection()
  }
  return (
    <div
      data-testid="image-missing"
      className="flex size-full flex-col items-center justify-center gap-1 overflow-hidden bg-card p-3 text-center"
    >
      <IconPhotoOff stroke={1.5} aria-hidden className="size-6 shrink-0 text-muted-foreground" />
      <p className="text-sm font-medium text-foreground">File missing</p>
      <p className="w-full truncate text-2xs text-subtle-foreground">{item.title || 'Image'}</p>
      <div className="mt-2 flex gap-1.5">
        <Button
          data-testid="image-locate"
          data-card-action
          size="sm"
          variant="secondary"
          onClick={() => void locate()}
        >
          Locate…
        </Button>
        <Button
          data-testid="image-remove"
          data-card-action
          size="sm"
          variant="ghost"
          onClick={remove}
        >
          Remove
        </Button>
      </div>
    </div>
  )
}

/**
 * An image card (UI_SPEC §4.7): the image at its own aspect ratio, filling the card, with its
 * file name on a gradient bar on hover. Double-clicking opens the lightbox (the select
 * gestures). The image comes from the vault through `sprawl-file://attachment/<id>`; if its
 * file is gone, the missing-file placeholder shows instead.
 */
export const ImageCard = memo(function ImageCard({ item, simplified }: ImageCardProps) {
  const selected = useSelectionStore((s) => s.selected.has(item.id))
  const alone = useSelectionStore((s) => s.selected.size === 1)
  const transient = useSelectionStore((s) => s.transient?.get(item.id))
  const dragging = useSelectionStore((s) => s.gesture === 'move' && selected)
  const [fresh, setFresh] = useState(() => takeFresh(item.id))
  const [missing, setMissing] = useState(false)
  const [, setLoads] = useState(0)
  const name = item.title || 'Image'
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
      data-testid="image-card"
      data-card-id={item.id}
      data-selected={selected || undefined}
      data-dragging={dragging || undefined}
      data-missing={missing || undefined}
      data-fresh={fresh || undefined}
      onAnimationEnd={(e) => {
        if (e.target === e.currentTarget && e.animationName === 'card-pop') setFresh(false)
      }}
      className={cn(
        'group absolute rounded-[10px] border border-border bg-inset',
        OUTLINE,
        !simplified && 'shadow-(--shadow-card)',
        !simplified && LIFT,
        dragging &&
          '-translate-y-1 scale-[1.02] opacity-95 shadow-(--shadow-lift) motion-reduce:translate-y-0 motion-reduce:scale-100',
        selected ? 'outline-selection' : 'outline-transparent',
      )}
      style={{ left: rect.x, top: rect.y, width: rect.w, height: rect.h, zIndex: item.z }}
    >
      {/* Clipped on its own layer (inside the border), so the resize handles aren't. */}
      <div className="absolute inset-0 overflow-hidden rounded-[9px]">
        {missing || item.refId === null ? (
          <MissingImage
            item={item}
            onLocated={() => {
              setMissing(false)
              setLoads((n) => n + 1)
            }}
          />
        ) : (
          <>
            <img
              data-testid="image-card-img"
              src={imageSrc(item.refId)}
              alt={name}
              draggable={false}
              onError={() => setMissing(true)}
              className="pointer-events-none size-full object-cover select-none"
            />
            {!simplified && (
              <div
                data-testid="image-card-name"
                aria-hidden
                className="pointer-events-none absolute inset-x-0 bottom-0 truncate bg-[linear-gradient(transparent,rgb(0_0_0/.7))] px-2.5 pt-5 pb-1.5 text-2xs text-foreground opacity-0 transition-opacity duration-150 group-hover:opacity-100"
              >
                {name}
              </div>
            )}
          </>
        )}
      </div>
      {selected && alone && <ResizeHandles />}
    </div>
  )
})
