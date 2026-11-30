import { useEffect, useRef, useState, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { matchesShortcut } from '@/lib/shortcuts'
import { cn } from '@/lib/utils'
import { useCanvasStore } from '@/stores/canvasStore'
import { useDrawingStore } from '@/stores/drawingStore'
import { useSelectionStore } from '@/stores/selectionStore'
import { useUiStore } from '@/stores/uiStore'
import type { DrawingController } from './DrawingEditor'
import { DrawingHeader } from './DrawingHeader'
import { DrawingEditorLoader } from './drawingLoader'

const ESCAPE_KEY = { codes: ['Escape'] }

interface Box {
  left: number
  top: number
  width: number
  height: number
}

/**
 * True once Excalidraw's chunk is in (it's preloaded once the canvas is idle, so this is
 * usually at once). The editor is rendered only then: rendered while loading, it would mount
 * once lazily and again as the loaded component, throwing the first scene away mid-stroke.
 */
function useEditorLoaded(): boolean {
  const [loaded, setLoaded] = useState(DrawingEditorLoader.isLoaded)
  useEffect(() => {
    if (loaded) return
    let live = true
    DrawingEditorLoader.preload().then(
      () => live && setLoaded(true),
      (err: unknown) => console.error('[drawing] editor failed to load', err),
    )
    return () => {
      live = false
    }
  }, [loaded])
  return loaded
}

/**
 * The part of the window the editor fills: all of the canvas, top bar included, left of a note
 * panel floating over its right side. It follows the canvas as it resizes, so the editor slides
 * along with the sidebar collapsing or expanding.
 */
function useDrawingArea(canvasRef: RefObject<HTMLElement | null>): Box | null {
  const panel = useUiStore((s) => s.openNoteId !== null)
  const [area, setArea] = useState<Box | null>(null)
  useEffect(() => {
    const el = canvasRef.current
    if (!el) return
    const measure = (): void => {
      const r = el.getBoundingClientRect()
      const side = document.querySelector('[data-note-panel]')?.getBoundingClientRect()
      const right = side && side.left > r.left && side.left < r.right ? side.left : r.right
      setArea((was) =>
        was &&
        was.left === r.left &&
        was.top === r.top &&
        was.width === right - r.left &&
        was.height === r.height
          ? was
          : { left: r.left, top: r.top, width: right - r.left, height: r.height },
      )
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [canvasRef, panel])
  return area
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
  const closing = useDrawingStore((s) => s.closing)
  const [fresh] = useState(() => useDrawingStore.getState().created !== null)
  const [shown, setShown] = useState(false)
  const loaded = useEditorLoaded()
  const area = useDrawingArea(canvasRef)

  // A press anywhere outside the editor (the sidebar, a note panel) ends drawing; collapsing or
  // expanding the sidebar doesn't, the editor just follows the canvas.
  useEffect(() => {
    const onPointerDown = (e: PointerEvent): void => {
      const target = e.target instanceof Element ? e.target : null
      if (!target || rootRef.current?.contains(target)) return
      // Tooltips and Excalidraw's menus live in portals of their own.
      if (target.closest('[data-radix-popper-content-wrapper], .excalidraw, [data-keeps-drawing]'))
        return
      useDrawingStore.getState().stop()
    }
    document.addEventListener('pointerdown', onPointerDown, true)
    return () => document.removeEventListener('pointerdown', onPointerDown, true)
  }, [])

  const finish = (): void => {
    useDrawingStore.getState().stop()
    useSelectionStore.getState().select([itemId])
  }

  // Esc ends drawing unless Excalidraw has a use for it (or the title is being renamed, where
  // it cancels). Caught before Excalidraw sees it.
  const onKeyDownCapture = (e: React.KeyboardEvent): void => {
    if (!matchesShortcut(e.nativeEvent, ESCAPE_KEY) || controller.current?.wantsEscape()) return
    if (e.target instanceof Element && e.target.closest('[data-drawing-title]')) return
    e.preventDefault()
    e.stopPropagation()
    finish()
  }

  if (!area) return null

  return createPortal(
    <div
      ref={rootRef}
      data-testid="drawing-editor"
      data-drawing-editor
      data-canvas-chrome
      data-closing={closing || undefined}
      onKeyDownCapture={onKeyDownCapture}
      className={cn(
        'fixed z-40 flex animate-drawing-open flex-col overflow-hidden bg-background transition-opacity duration-150 ease-out',
        closing && 'pointer-events-none opacity-0',
      )}
      style={area}
    >
      <DrawingHeader itemId={itemId} onDone={finish} />
      <section
        data-testid="drawing-frame"
        aria-label="Drawing"
        className={cn(
          'sprawl-drawing relative isolate min-h-0 flex-1 transition-opacity duration-150 ease-out',
          !shown && 'opacity-0',
        )}
      >
        {loaded && (
          <DrawingEditorLoader.Component
            drawingId={drawingId}
            itemId={itemId}
            fresh={fresh}
            onReady={(c) => (controller.current = c)}
            onShown={() => setShown(true)}
          />
        )}
      </section>
    </div>,
    document.body,
  )
}

/**
 * The drawing editor (PRODUCT §3.5, UI_SPEC §4.6): the open drawing card's scene in Excalidraw,
 * on an empty canvas of its own that fills the canvas area. Done, Esc or a click outside ends
 * drawing; the card fits what's drawn and shows its new thumbnail.
 */
export function DrawInPlace({ canvasRef }: { canvasRef: RefObject<HTMLElement | null> }) {
  const editing = useDrawingStore((s) => s.editing)

  // Excalidraw is fetched once the canvas is idle, so the first drawing opens at once.
  useEffect(() => {
    const id = requestIdleCallback(() => void DrawingEditorLoader.preload(), { timeout: 3000 })
    return () => cancelIdleCallback(id)
  }, [])
  const refId = useCanvasStore((s) => (editing ? s.items.get(editing)?.refId : undefined))

  // The card went away (undone or deleted elsewhere): drawing ends with it.
  useEffect(() => {
    if (editing && !refId) useDrawingStore.getState().stop()
  }, [editing, refId])

  if (!editing || !refId) return null
  return <OpenDrawing key={editing} itemId={editing} drawingId={refId} canvasRef={canvasRef} />
}
