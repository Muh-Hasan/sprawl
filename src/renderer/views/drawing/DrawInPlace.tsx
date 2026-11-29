import { useEffect, useRef, useState, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { matchesShortcut } from '@/lib/shortcuts'
import { cn } from '@/lib/utils'
import { useCanvasStore } from '@/stores/canvasStore'
import { useDrawingStore } from '@/stores/drawingStore'
import { useSelectionStore } from '@/stores/selectionStore'
import { worldToScreen } from '../canvas/Viewport'
import type { DrawingController } from './DrawingEditor'
import { DrawingEditorLoader } from './drawingLoader'
import { DrawingToolbar } from './DrawingToolbar'
import type { DrawingInkId, DrawingToolId } from './inks'

/** The tool bar sits this far above the drawing, and never higher than under the top bar. */
const TOOLBAR_GAP = 16
const TOOLBAR_HEIGHT = 48
const TOOLBAR_MIN_TOP = 52

const FULL_SCREEN_KEY = { codes: ['KeyF'] }
const ESCAPE_KEY = { codes: ['Escape'] }

interface Box {
  left: number
  top: number
  width: number
  height: number
}

/** The drawing card's box on screen, relative to the canvas, following moves and resizes. */
function useCardBox(itemId: string): Box | null {
  const item = useCanvasStore((s) => s.items.get(itemId))
  const viewport = useCanvasStore((s) => s.viewport)
  const transient = useSelectionStore((s) => s.transient?.get(itemId))
  const rect = transient ?? item
  if (!rect) return null
  const at = worldToScreen(viewport, rect)
  return { left: at.x, top: at.y, width: rect.w * viewport.zoom, height: rect.h * viewport.zoom }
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

/** The canvas element's box in the window, kept in step with its size. */
function useCanvasBounds(canvasRef: RefObject<HTMLElement | null>): Box | null {
  const size = useCanvasStore((s) => s.size)
  const [bounds, setBounds] = useState<Box | null>(null)
  useEffect(() => {
    const r = canvasRef.current?.getBoundingClientRect()
    if (r) setBounds({ left: r.left, top: r.top, width: r.width, height: r.height })
  }, [canvasRef, size])
  return bounds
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
  const loaded = useEditorLoaded()
  const box = useCardBox(itemId)
  const bounds = useCanvasBounds(canvasRef)

  // Going in or out of full screen keeps the drawing in the middle of its frame.
  const firstFrame = useRef(true)
  useEffect(() => {
    if (firstFrame.current) {
      firstFrame.current = false
      return
    }
    const frame = requestAnimationFrame(() => controller.current?.recenter())
    return () => cancelAnimationFrame(frame)
  }, [fullScreen])

  // A press anywhere outside the drawing (and its card's resize handles) ends drawing.
  useEffect(() => {
    const onPointerDown = (e: PointerEvent): void => {
      const target = e.target instanceof Element ? e.target : null
      if (!target || rootRef.current?.contains(target)) return
      if (target.closest(`[data-card-id="${itemId}"]`)) return
      // Tooltips and Excalidraw's menus live in portals of their own.
      if (target.closest('[data-radix-popper-content-wrapper], .excalidraw')) return
      useDrawingStore.getState().stop()
    }
    document.addEventListener('pointerdown', onPointerDown, true)
    return () => document.removeEventListener('pointerdown', onPointerDown, true)
  }, [itemId])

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

  if (!box || !bounds) return null
  const frame: Box = fullScreen ? { left: 0, top: 0, width: 0, height: 0 } : box
  const toolbarTop = Math.max(TOOLBAR_MIN_TOP, frame.top - TOOLBAR_GAP - TOOLBAR_HEIGHT)

  return createPortal(
    <div
      ref={rootRef}
      data-testid="drawing-editor"
      data-drawing-editor
      data-canvas-chrome
      data-full-screen={fullScreen || undefined}
      onKeyDownCapture={onKeyDownCapture}
      className={cn(
        'pointer-events-none fixed z-40 overflow-hidden',
        fullScreen && 'bg-background',
      )}
      style={
        fullScreen
          ? { inset: 0 }
          : { left: bounds.left, top: bounds.top, width: bounds.width, height: bounds.height }
      }
    >
      <section
        data-testid="drawing-frame"
        aria-label="Drawing"
        className={cn(
          'sprawl-drawing pointer-events-auto absolute overflow-hidden',
          fullScreen
            ? 'inset-0'
            : 'animate-drawing-open rounded-[14px] bg-inset/95 shadow-[0_0_0_1.5px_var(--selection),var(--shadow-lift)]',
        )}
        style={fullScreen ? undefined : frame}
      >
        {loaded && (
          <DrawingEditorLoader.Component
            drawingId={drawingId}
            onReady={(c) => (controller.current = c)}
            onState={setState}
          />
        )}
      </section>
      <div
        className={cn(
          'pointer-events-auto absolute',
          fullScreen && 'left-1/2 top-4 -translate-x-1/2',
        )}
        style={fullScreen ? undefined : { left: Math.max(12, frame.left), top: toolbarTop }}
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
      </div>
      {!fullScreen && (
        <p
          className="absolute m-0 text-[13px] text-muted-foreground"
          style={{ left: frame.left, top: frame.top + frame.height + 14 }}
        >
          Drawing in place.{' '}
          <kbd className="rounded-[4px] border border-border bg-muted px-[5px] py-px font-mono text-kbd">
            Esc
          </kbd>{' '}
          or click outside to finish. Drag a corner to make room.
        </p>
      )}
    </div>,
    document.body,
  )
}

/**
 * Drawing in place (PRODUCT §3.5, UI_SPEC §4.6): the open drawing card's scene in Excalidraw,
 * laid over the card on the canvas (or filling the window in full screen), with the drawing tool
 * bar above it. Esc, Done or a click outside ends drawing; the card shows the new thumbnail.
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
