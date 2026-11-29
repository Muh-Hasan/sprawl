import { Dialog as DialogPrimitive } from 'radix-ui'
import { Dialog, DialogOverlay, DialogPortal, DialogTitle } from '@/components/ui/dialog'
import { useCanvasStore } from '@/stores/canvasStore'
import { imageSrc } from './items/imageSrc'
import { useLightbox } from './lightbox'

/**
 * The lightbox (UI_SPEC §4.7): double-clicking an image card shows the image fit to the window
 * over a 90% black backdrop. Esc or a click anywhere closes it.
 */
export function ImageLightbox() {
  const itemId = useLightbox((s) => s.itemId)
  const close = useLightbox((s) => s.close)
  const item = useCanvasStore((s) => (itemId === null ? undefined : s.items.get(itemId)))
  const open = item?.kind === 'image' && item.refId !== null
  const name = item?.title || 'Image'

  return (
    <Dialog open={open} onOpenChange={(next) => !next && close()}>
      <DialogPortal>
        <DialogOverlay className="bg-black/90" />
        <DialogPrimitive.Content
          data-testid="image-lightbox"
          aria-describedby={undefined}
          onClick={close}
          className="fixed inset-0 z-50 flex items-center justify-center p-10 outline-none data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0"
        >
          <DialogTitle className="sr-only">{name}</DialogTitle>
          {open && (
            <img
              data-testid="image-lightbox-img"
              src={imageSrc(item.refId!)}
              alt={name}
              draggable={false}
              className="max-h-full max-w-full object-contain select-none"
            />
          )}
        </DialogPrimitive.Content>
      </DialogPortal>
    </Dialog>
  )
}
