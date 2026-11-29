import { Button } from '@/components/ui/button'

/** Pressing it keeps the keyboard in the scene, so Excalidraw's keys still work. */
const keepFocus = (e: React.MouseEvent): void => e.preventDefault()

/**
 * Sprawl's one action in Excalidraw's top-right corner (UI_SPEC §4.6): Done, which puts the
 * drawing back on the canvas as a card. Everything else is Excalidraw's own UI.
 */
export function DrawingActions({ onDone }: { onDone(): void }) {
  return (
    <Button
      data-testid="drawing-done"
      onMouseDown={keepFocus}
      onClick={onDone}
      className="h-9 rounded-[9px] px-4 text-[13px] font-semibold"
    >
      Done
    </Button>
  )
}
