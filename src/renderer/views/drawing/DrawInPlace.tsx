import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { matchesShortcut } from '@/lib/shortcuts'
import { cn } from '@/lib/utils'
import { useCanvasStore } from '@/stores/canvasStore'
import { useDrawingStore } from '@/stores/drawingStore'
import { useSelectionStore } from '@/stores/selectionStore'
import { useUiStore } from '@/stores/uiStore'
import { forwardWheel } from '../canvas/wheelForward'
import type { Point } from '../canvas/Viewport'
import type { DrawingController } from './DrawingEditor'
import { DrawingEditorLoader } from './drawingLoader'
import { DrawingToolbar } from './DrawingToolbar'
import type { DrawingInkId, DrawingToolId } from './inks'

const FULL_SCREEN_KEY = { codes: ['KeyF'] }
const ESCAPE_KEY = { codes: ['Escape'] }

interface Box {
  left: number
  top: number
  width: number
  height: number
}

/**
 * True once Excalidraw's chunk is in. The editor is rendered only then: rendered while loading,
 * it would mount once lazily and again as the loaded component on the next render, throwing
 * the first scene away mid-stroke.
 */
function useEditorLoaded(): boolean {
  const [loaded, setLoaded] = useState(false)
  useEffect(() => {
    let live = true
    DrawingEditorLoader.preload().then(
      () => live && setLoaded(true),
      (err: unknown) => console.error('[drawing] editor failed to load', err),
    )
    return () => {
      live = false
    }
  }, [])
  return loaded
}

/**
 * The canvas element's box in the window, and the part of it the drawing covers: all of it
 * under the top bar, left of a note panel floating over its right side. Kept in step with the
 * canvas's size and the panel.
 */
function useDrawingArea(canvasRef: RefObject<HTMLElement | null>): {
  canvas: Box
  area: Box
} | null {
  const size = useCanvasStore((s) => s.size)
  const panel = useUiStore((s) => s.openNoteId !== null)
  const [boxes, setBoxes] = useState<{ canvas: Box; area: Box } | null>(null)
  useEffect(() => {
    const el = canvasRef.current
    if (!el) return
    const r = el.getBoundingClientRect()
    const bar = el.querySelector('[data-canvas-top-bar]')?.getBoundingClientRect()
    const side = document.querySelector('[data-note-panel]')?.getBoundingClientRect()
    const top = bar ? bar.bottom : r.top
    const right = side && side.left > r.left && side.left < r.right ? side.left : r.right
    setBoxes({
      canvas: { left: r.left, top: r.top, width: r.width, height: r.height },
      area: { left: r.left, top, width: right - r.left, height: r.bottom - top },
    })
  }, [canvasRef, size, panel])
  return boxes
}

function OpenDrawing({
  itemId,
  drawingId,
  canvasRef,
}: {
  itemId: string
  drawingId: string
  canvasRef: RefObject<HTMLElement | null>
}) {
  const rootRef = useRef<HTMLDivElement>(null)
  const controller = useRef<DrawingController | null>(null)
  const [state, setState] = useState<{ tool: DrawingToolId | null; ink: DrawingInkId | null }>({
    tool: null,
    ink: null,
  })
  const fullScreen = useDrawingStore((s) => s.fullScreen)
  const closing = useDrawingStore((s) => s.closing)
  const loaded = useEditorLoaded()
  const boxes = useDrawingArea(canvasRef)

  // Where Excalidraw is, against the canvas: the scene lines up with the world either way.
  const frame: Box | null = boxes && (fullScreen ? null : boxes.area)
  const offsetX = boxes ? boxes.canvas.left - (frame?.left ?? 0) : 0
  const offsetY = boxes ? boxes.canvas.top - (frame?.top ?? 0) : 0
  const offset = useMemo<Point>(() => ({ x: offsetX, y: offsetY }), [offsetX, offsetY])

  // A press anywhere outside the drawing (the top bar, the sidebar, a note panel) ends it.
  useEffect(() => {
    const onPointerDown = (e: PointerEvent): void => {
      const target = e.target instanceof Element ? e.target : null
      if (!target || rootRef.current?.contains(target)) return
      // Tooltips and Excalidraw's menus live in portals of their own.
      if (target.closest('[data-radix-popper-content-wrapper], .excalidraw')) return
      useDrawingStore.getState().stop()
    }
    document.addEventListener('pointerdown', onPointerDown, true)
    return () => document.removeEventListener('pointerdown', onPointerDown, true)
  }, [])

  // The wheel pans and zooms the canvas, never Excalidraw on its own: caught before it sees it.
  useEffect(() => {
    const root = rootRef.current
    if (!root) return
    const onWheel = (e: WheelEvent): void => {
      e.stopPropagation()
      forwardWheel(e)
    }
    root.addEventListener('wheel', onWheel, { capture: true, passive: false })
    return () => root.removeEventListener('wheel', onWheel, { capture: true })
  }, [boxes])

  const finish = (): void => {
    useDrawingStore.getState().stop()
    useSelectionStore.getState().select([itemId])
  }
  const toggleFullScreen = (): void => {
    const s = useDrawingStore.getState()
    s.setFullScreen(!s.fullScreen)
  }

  // Esc steps back (full screen, then drawing) unless Excalidraw has a use for it; F goes full
  // screen unless text is being typed. Caught before Excalidraw sees them.
  const onKeyDownCapture = (e: React.KeyboardEvent): void => {
    const c = controller.current
    if (matchesShortcut(e.nativeEvent, ESCAPE_KEY)) {
      if (c?.wantsEscape()) return
      e.preventDefault()
      e.stopPropagation()
      if (useDrawingStore.getState().fullScreen) useDrawingStore.getState().setFullScreen(false)
      else finish()
    } else if (matchesShortcut(e.nativeEvent, FULL_SCREEN_KEY) && !c?.typing()) {
      e.preventDefault()
      e.stopPropagation()
      toggleFullScreen()
    }
  }

  if (!boxes) return null

  return createPortal(
    <div
      ref={rootRef}
      data-testid="drawing-editor"
      data-drawing-editor
      data-canvas-chrome
      data-full-screen={fullScreen || undefined}
      data-closing={closing || undefined}
      onKeyDownCapture={onKeyDownCapture}
      className={cn(
        'fixed z-40 overflow-hidden transition-colors duration-200 ease-out',
        fullScreen ? 'inset-0 bg-background' : 'animate-drawing-open bg-background/25',
        closing && 'pointer-events-none bg-transparent',
      )}
      style={frame ?? undefined}
    >
      <section
        data-testid="drawing-frame"
        aria-label="Drawing"
        className="sprawl-drawing absolute inset-0 isolate"
      >
        {loaded && (
          <DrawingEditorLoader.Component
            drawingId={drawingId}
            itemId={itemId}
            offset={offset}
            onReady={(c) => (controller.current = c)}
            onState={setState}
          />
        )}
      </section>
      <div
        className={cn(
          'absolute top-4 left-1/2 z-10 flex -translate-x-1/2 flex-col items-center gap-2.5 transition-opacity duration-150',
          closing && 'opacity-0',
        )}
      >
        <DrawingToolbar
          tool={state.tool}
          ink={state.ink}
          fullScreen={fullScreen}
          onTool={(t) => controller.current?.setTool(t.type)}
          onInk={(ink) => controller.current?.setInk(ink.color)}
          onFullScreen={toggleFullScreen}
          onDone={finish}
        />
        {!fullScreen && (
          <p className="pointer-events-none m-0 text-[13px] text-muted-foreground">
            Draw anywhere.{' '}
            <kbd className="rounded-[4px] border border-border bg-muted px-[5px] py-px font-mono text-kbd">
              Esc
            </kbd>{' '}
            or Done to finish.
          </p>
        )}
      </div>
    </div>,
    document.body,
  )
}

/**
 * Drawing on the canvas (PRODUCT §3.5, UI_SPEC §4.6): the open drawing card's scene in
 * Excalidraw, laid transparent over the whole canvas (or filling the window in full screen) with
 * its view locked to the canvas's, and the drawing tool bar on top. Esc, Done or a click outside
 * ends drawing; the card snaps to what's drawn and shows its new thumbnail.
 */
export function DrawInPlace({ canvasRef }: { canvasRef: RefObject<HTMLElement | null> }) {
  const editing = useDrawingStore((s) => s.editing)
  const refId = useCanvasStore((s) => (editing ? s.items.get(editing)?.refId : undefined))

  // The card went away (undone or deleted elsewhere): drawing ends with it.
  useEffect(() => {
    if (editing && !refId) useDrawingStore.getState().stop()
  }, [editing, refId])

  if (!editing || !refId) return null
  return <OpenDrawing key={editing} itemId={editing} drawingId={refId} canvasRef={canvasRef} />
}
