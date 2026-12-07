import { memo, useEffect, useRef } from 'react'
import { IconEye, IconEyeOff } from '@tabler/icons-react'
import { IconButton } from '@/components/IconButton'
import { TopBar } from '@/components/TopBar'
import { registerFlush } from '@/lib/flushes'
import { cn } from '@/lib/utils'
import { useCanvasStore } from '@/stores/canvasStore'
import { useDrawingStore } from '@/stores/drawingStore'
import { useSelectionStore } from '@/stores/selectionStore'
import { DrawInPlace } from '../drawing/DrawInPlace'
import { CanvasContextMenu } from './ContextMenu'
import { EmptyCanvas } from './EmptyCanvas'
import { ImageLightbox } from './ImageLightbox'
import { ItemLayer } from './ItemLayer'
import { Marquee } from './Marquee'
import { usePointerSpot } from './pointer'
import { SelectionToolbar } from './SelectionToolbar'
import { StatusPill } from './StatusPill'
import { Toolbar } from './Toolbar'
import { useCanvasKeys } from './useCanvasKeys'
import { useFileDrop } from './useFileDrop'
import { useSelectGestures } from './useSelectGestures'
import { useViewportGestures } from './useViewportGestures'
import { useViewportDom } from './useViewportDom'
import { ZoomControls } from './ZoomControls'

const MemoItemLayer = memo(ItemLayer)

/**
 * The canvas element never scrolls: the viewport is the world layer's transform. But focus and
 * find-in-page scroll even overflow-hidden boxes, which would shift every card away from where
 * the pointer math puts them, so any scroll is put straight back.
 */
function usePinnedScroll(ref: React.RefObject<HTMLDivElement | null>): void {
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const pin = (): void => {
      if (el.scrollLeft !== 0) el.scrollLeft = 0
      if (el.scrollTop !== 0) el.scrollTop = 0
    }
    el.addEventListener('scroll', pin)
    return () => el.removeEventListener('scroll', pin)
  }, [ref])
}

/**
 * Keeps the store's canvas size in step with the element (for culling and zooming at center).
 * It's measured once right away too: ResizeObserver only reports when a frame is drawn, which a
 * window in the background may not do for a while.
 */
function useCanvasSize(ref: React.RefObject<HTMLDivElement | null>): void {
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const { width, height } = el.getBoundingClientRect()
    useCanvasStore.getState().setSize({ width, height })
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return
      const { width, height } = entry.contentRect
      useCanvasStore.getState().setSize({ width, height })
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [ref])
}

/**
 * Loads the canvas on mount, and sends pending writes on blur, close and unmount. Leaving the
 * canvas also ends writing in a card (its editor is gone without a blur, and a stale edit would
 * reopen it and take the note store from the panel when the canvas comes back) and drawing.
 */
function useCanvasLifecycle(): void {
  useEffect(() => {
    const { load, flush, unload } = useCanvasStore.getState()
    void load()
    const unregister = registerFlush(flush)
    window.addEventListener('blur', flush)
    window.addEventListener('beforeunload', flush)
    return () => {
      unregister()
      window.removeEventListener('blur', flush)
      window.removeEventListener('beforeunload', flush)
      unload()
      const selection = useSelectionStore.getState()
      selection.setEditing(null)
      selection.setBodyEditing(null)
      // An open drawing closes with the canvas; its save and snap go on in the background.
      useDrawingStore.getState().stop({ now: true })
    }
  }, [])
}

/** "Show done" in the canvas top bar (UI_SPEC §3): the same setting as in Settings. */
function ShowDoneToggle() {
  const showDone = useCanvasStore((s) => s.showDone)
  return (
    <IconButton
      data-testid="show-done-toggle"
      aria-pressed={showDone}
      icon={showDone ? IconEye : IconEyeOff}
      label={showDone ? 'Hide done notes' : 'Show done notes'}
      tooltipSide="bottom"
      active={showDone}
      size="sm"
      onClick={() => useCanvasStore.getState().setShowDone(!showDone)}
    />
  )
}

/** The canvas (UI_SPEC §4): an endless dotted board, panned and zoomed. */
export function Canvas() {
  const rootRef = useRef<HTMLDivElement>(null)
  const worldRef = useRef<HTMLDivElement>(null)
  const dotsRef = useRef<HTMLDivElement>(null)
  const ready = useCanvasStore((s) => s.ready)
  const grab = useCanvasStore((s) => s.tool === 'hand' || s.spaceHeld)
  const crosshair = useCanvasStore((s) => s.tool === 'note' || s.tool === 'link')
  const panning = useCanvasStore((s) => s.panning)
  const drawing = useDrawingStore((s) => s.editing !== null)

  useCanvasLifecycle()
  useCanvasSize(rootRef)
  usePinnedScroll(rootRef)
  useViewportDom(rootRef, worldRef, dotsRef)
  useViewportGestures(rootRef)
  useSelectGestures(rootRef)
  useCanvasKeys()
  usePointerSpot(rootRef)
  useFileDrop(rootRef)

  return (
    <CanvasContextMenu>
      <div
        ref={rootRef}
        data-testid="canvas"
        data-ready={ready || undefined}
        data-drawing={drawing || undefined}
        className={cn(
          'group/canvas relative h-full overflow-hidden bg-background select-none',
          panning
            ? 'cursor-grabbing'
            : grab
              ? 'cursor-grab'
              : crosshair
                ? 'cursor-crosshair'
                : 'cursor-default',
        )}
      >
        <div
          ref={dotsRef}
          data-testid="canvas-dots"
          aria-hidden
          className="pointer-events-none absolute bg-[radial-gradient(circle,var(--canvas-dot)_1px,transparent_1.2px)] will-change-transform"
        />
        <div
          ref={worldRef}
          data-testid="canvas-world"
          className="absolute top-0 left-0 origin-top-left"
        >
          {ready && <MemoItemLayer />}
        </div>
        {/* The top bar is transparent on the canvas. */}
        <div data-canvas-chrome className="absolute inset-x-0 top-0">
          {/* The canvas has no visible title; this names the view for screen readers. */}
          <TopBar
            transparent
            left={<h1 className="sr-only">Canvas</h1>}
            right={ready && <ShowDoneToggle />}
          />
        </div>
        <EmptyCanvas />
        <Marquee />
        <SelectionToolbar />
        <Toolbar />
        <StatusPill />
        <ZoomControls />
        <ImageLightbox />
        {ready && <DrawInPlace canvasRef={rootRef} />}
      </div>
    </CanvasContextMenu>
  )
}
