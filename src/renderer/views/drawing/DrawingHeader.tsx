import { useState } from 'react'
import { IconScribble } from '@tabler/icons-react'
import { TitleInput } from '@/components/TitleInput'
import { TopBar } from '@/components/TopBar'
import { Button } from '@/components/ui/button'
import { DRAWING_DEFAULT_TITLE } from '@shared/constants'
import { useCanvasStore } from '@/stores/canvasStore'
import { renameDrawingCard } from '../canvas/drawings'

/** Pressing it keeps the keyboard in the scene, so Excalidraw's keys still work. */
const keepFocus = (e: React.MouseEvent): void => e.preventDefault()

/** Back to the scene after renaming, so Excalidraw's keys work again without a click. */
const focusScene = (): void =>
  document.querySelector<HTMLElement>('.sprawl-drawing .excalidraw')?.focus({ preventScroll: true })

/**
 * The drawing editor's own top bar (UI_SPEC §4.6): Sprawl's 44px bar, solid over the canvas
 * behind, with the drawing's title on the left and Done (back to the canvas) on the right. A
 * click on the title renames the drawing in place. The bar stays the window's drag region and
 * keeps clear of the window buttons, as every top bar does.
 */
export function DrawingHeader({ itemId, onDone }: { itemId: string; onDone(): void }) {
  const title = useCanvasStore((s) => s.items.get(itemId)?.drawing?.title) || DRAWING_DEFAULT_TITLE
  const [renaming, setRenaming] = useState(false)
  return (
    <TopBar
      left={
        <span data-drawing-title className="flex min-w-0 items-center gap-1.5">
          <IconScribble
            stroke={1.75}
            aria-hidden
            className="size-4 shrink-0 text-muted-foreground"
          />
          {renaming ? (
            <TitleInput
              title={title}
              label="Drawing title"
              testId="drawing-editor-title-input"
              className="h-7 w-64 px-1.5 text-sm font-medium"
              onDone={(next) => {
                setRenaming(false)
                if (next !== null) void renameDrawingCard(itemId, next)
                // Unless a click away put the focus somewhere (Done, the sidebar).
                requestAnimationFrame(() => {
                  if (document.activeElement === document.body) focusScene()
                })
              }}
            />
          ) : (
            <button
              type="button"
              data-testid="drawing-editor-title"
              title="Rename"
              onClick={() => setRenaming(true)}
              className="min-w-0 truncate rounded-[6px] px-1.5 py-1 text-left text-sm font-medium transition-colors hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
            >
              {title}
            </button>
          )}
        </span>
      }
      right={
        <Button
          data-testid="drawing-done"
          size="sm"
          // While renaming, the press takes the focus so the new title saves first.
          onMouseDown={renaming ? undefined : keepFocus}
          onClick={onDone}
          className="h-[30px] rounded-lg px-3.5 text-[13px] font-medium"
        >
          Done
        </Button>
      }
    />
  )
}
