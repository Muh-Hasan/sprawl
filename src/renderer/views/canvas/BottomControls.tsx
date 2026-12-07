import { StatusPill } from './StatusPill'
import { Toolbar } from './Toolbar'
import { ZoomControls } from './ZoomControls'

/**
 * The canvas's bottom row (UI_SPEC §4.2–4.4): the status pill, the toolbar and the zoom control.
 * It spans the part of the canvas that isn't covered (`--canvas-inset-right` is the floating
 * note panel), so the toolbar centers on what's left and the zoom control sits at its right
 * edge. It's a size container: as that part narrows, the side pills give way before they'd run
 * into the toolbar (the pill drops its count, then the zoom control its − and +, then both go).
 * Only the controls take the pointer.
 */
export function BottomControls() {
  return (
    <div className="@container/bottom pointer-events-none absolute inset-y-0 left-0 right-[var(--canvas-inset-right,0px)] z-10 transition-[right] duration-340 ease-(--ease-glide) *:pointer-events-auto">
      <Toolbar />
      <StatusPill />
      <ZoomControls />
    </div>
  )
}
