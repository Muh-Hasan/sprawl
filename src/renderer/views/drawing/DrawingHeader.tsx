import { IconScribble } from '@tabler/icons-react'
import { TopBar } from '@/components/TopBar'
import { Button } from '@/components/ui/button'
import { DRAWING_DEFAULT_TITLE } from '@shared/constants'
import { useCanvasStore } from '@/stores/canvasStore'

/** Pressing it keeps the keyboard in the scene, so Excalidraw's keys still work. */
const keepFocus = (e: React.MouseEvent): void => e.preventDefault()

/**
 * The drawing editor's own top bar (UI_SPEC §4.6): Sprawl's 44px bar, solid over the canvas
 * behind, with the drawing's title on the left and Done (back to the canvas) on the right. It
 * stays the window's drag region and keeps clear of the window buttons, as every top bar does.
 */
export function DrawingHeader({ itemId, onDone }: { itemId: string; onDone(): void }) {
  const title = useCanvasStore((s) => s.items.get(itemId)?.drawing?.title) || DRAWING_DEFAULT_TITLE
  return (
    <TopBar
      left={
        <span data-testid="drawing-editor-title" className="flex min-w-0 items-center gap-2">
          <IconScribble
            stroke={1.75}
            aria-hidden
            className="size-4 shrink-0 text-muted-foreground"
          />
          <span className="truncate">{title}</span>
        </span>
      }
      right={
        <Button
          data-testid="drawing-done"
          size="sm"
          onMouseDown={keepFocus}
          onClick={onDone}
          className="h-[30px] rounded-lg px-3.5 text-[13px] font-medium"
        >
          Done
        </Button>
      }
    />
  )
}
