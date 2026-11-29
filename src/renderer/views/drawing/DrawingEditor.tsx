import { useEffect, useMemo, useRef, useState } from 'react'
import {
  CaptureUpdateAction,
  Excalidraw,
  getCommonBounds,
  getNonDeletedElements,
  hashElementsVersion,
  newElementWith,
} from '@excalidraw/excalidraw'
import type { AppState, BinaryFiles, ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types'
import type { OrderedExcalidrawElement } from '@excalidraw/excalidraw/element/types'
import '@excalidraw/excalidraw/index.css'
import './drawing.css'
import { registerFlush } from '@/lib/flushes'
import { useCanvasStore } from '@/stores/canvasStore'
import { onDrawingEnd, useDrawingStore } from '@/stores/drawingStore'
import { discardDrawing } from '../canvas/drawings'
import { clampZoom, type Point } from '../canvas/Viewport'
import { createDrawingSaver } from './drawingSave'
import {
  inkOfColor,
  toolOfType,
  type DrawingInkId,
  type DrawingToolId,
  type ExcalidrawToolType,
} from './inks'
import { decoded, loadScene, scrollState, snapshotOf } from './scene'
import {
  sameScroll,
  sceneOrigin,
  sceneScroll,
  snapCard,
  viewportOfScroll,
  type SceneScroll,
} from './sceneFrame'

/** What the tool bar drives: Excalidraw's tool and stroke color. */
export interface DrawingController {
  setTool(type: ExcalidrawToolType): void
  /** The ink for what's drawn next, and for what's selected. */
  setInk(color: string): void
  /**
   * True while Esc means something to Excalidraw: typing text or drawing a line. Otherwise Esc
   * steps out (a selection doesn't hold it: Excalidraw's Esc doesn't clear one).
   */
  wantsEscape(): boolean
  /** True while text is being typed in the scene (F types an F). */
  typing(): boolean
}

export interface DrawingEditorProps {
  drawingId: string
  /** The drawing's card: the scene's origin is its thumbnail area, and it snaps to the drawing. */
  itemId: string
  /** The canvas element's corner less the editor's, in window px (it moves in full screen). */
  offset: Point
  /**
   * Excalidraw is up. An empty drawing starts with the pen, one with something in it with
   * Select.
   */
  onReady(controller: DrawingController): void
  /** The tool bar shows Excalidraw's tool and ink as they change. */
  onState(state: { tool: DrawingToolId | null; ink: DrawingInkId | null }): void
}

/**
 * The scene's place on the canvas while one drawing is open: its origin in the world (the card's
 * thumbnail area as it opened, until the snap moves it) and Excalidraw's place against the
 * canvas element.
 */
function createSceneView(itemId: string, offset: Point) {
  const card = useCanvasStore.getState().items.get(itemId)
  let origin: Point = card ? sceneOrigin(card) : { x: 0, y: 0 }
  let at = offset
  return {
    origin: (): Point => origin,
    moveOrigin: (to: Point): void => {
      origin = to
    },
    setOffset: (to: Point): void => {
      at = to
    },
    /** The view that shows the scene where the canvas shows the world now. */
    now: (): SceneScroll => sceneScroll(useCanvasStore.getState().viewport, origin, at),
    /** The canvas viewport for a view Excalidraw moved to. */
    viewportOf: (scroll: SceneScroll) => viewportOfScroll(scroll, origin, at),
  }
}

/**
 * Excalidraw for one drawing (ARCHITECTURE §6, loaded lazily with its fonts from
 * `excalidraw-assets`): dark, with its own menus and tool bar hidden for Sprawl's. Its view is
 * locked to the canvas's: the scene sits where its card is, and the canvas's pan and zoom move
 * it (a pan Excalidraw makes itself moves the canvas). Changes save a second after the last one,
 * with a thumbnail. When drawing ends, the card snaps to what's drawn.
 */
export default function DrawingEditor({
  drawingId,
  itemId,
  offset,
  onReady,
  onState,
}: DrawingEditorProps) {
  const apiRef = useRef<ExcalidrawImperativeAPI | null>(null)
  const callbacks = useRef({ onReady, onState })
  useEffect(() => {
    callbacks.current = { onReady, onState }
  })
  /** The elements' version when the scene finished loading, then after each change. */
  const version = useRef<number | null>(null)
  const shown = useRef<{ tool: DrawingToolId | null; ink: DrawingInkId | null } | null>(null)
  const [view] = useState(() => createSceneView(itemId, offset))

  const initialData = useMemo(() => loadScene(drawingId, view.now), [drawingId, view])
  const saver = useMemo(
    () =>
      createDrawingSaver({
        save: (scene, thumb) => window.sprawl.drawings.save(drawingId, scene, thumb),
        // The card shows the new title and thumbnail.
        onSaved: ({ title, updatedAt, thumbUrl }) =>
          useCanvasStore.getState().syncDrawing(drawingId, { title, updatedAt, thumbUrl }),
      }),
    [drawingId],
  )

  // Closing the editor saves what's pending; closing the window can't wait for a thumbnail.
  useEffect(() => {
    const unregister = registerFlush(saver.flush)
    const onBlur = (): void => void saver.finish()
    window.addEventListener('blur', onBlur)
    return () => {
      unregister()
      window.removeEventListener('blur', onBlur)
      void saver.finish()
    }
  }, [saver])

  // The canvas is in charge of the view: Excalidraw follows its pan and zoom, and its own place
  // on screen (going in or out of full screen moves it).
  useEffect(() => {
    view.setOffset(offset)
    const follow = (): void => {
      const api = apiRef.current
      if (!api) return
      const want = view.now()
      const s = api.getAppState()
      if (sameScroll({ scrollX: s.scrollX, scrollY: s.scrollY, zoom: s.zoom.value }, want)) return
      api.updateScene({ appState: scrollState(want), captureUpdate: CaptureUpdateAction.NEVER })
    }
    apiRef.current?.refresh()
    follow()
    return useCanvasStore.subscribe((s, prev) => {
      if (s.viewport !== prev.viewport) follow()
    })
  }, [offset, view])

  // Ending drawing: the scene moves so its origin is the snapped card's thumbnail area (the
  // strokes stay put on the canvas) and saves, and the card snaps to it once its new thumbnail
  // is ready to show. For a drawing made just now, the snap joins the step that made it.
  useEffect(
    () =>
      onDrawingEnd(async () => {
        const api = apiRef.current
        const card = useCanvasStore.getState().items.get(itemId)
        const live = api?.getSceneElements() ?? []
        if (!api || !card || live.length === 0) {
          await saver.finish()
          const step = useDrawingStore.getState().created
          if (card && live.length === 0 && step !== null) discardDrawing(itemId, step)
          return
        }
        const from = view.origin()
        const snap = snapCard(from, getCommonBounds(live))
        const dx = from.x - snap.origin.x
        const dy = from.y - snap.origin.y
        if (dx !== 0 || dy !== 0) {
          const elements = api
            .getSceneElementsIncludingDeleted()
            .map((el) => newElementWith(el, { x: el.x + dx, y: el.y + dy }))
          view.moveOrigin(snap.origin)
          version.current = hashElementsVersion(elements)
          api.updateScene({
            elements,
            appState: scrollState(view.now()),
            captureUpdate: CaptureUpdateAction.NEVER,
          })
          const appState = api.getAppState()
          const files = api.getFiles()
          saver.change(() => snapshotOf(elements, appState, files))
        }
        await saver.finish()
        await decoded(useCanvasStore.getState().items.get(itemId)?.drawing?.thumbUrl)
        const now = useCanvasStore.getState().items.get(itemId)
        const { x, y, w, h } = snap.card
        if (!now || (now.x === x && now.y === y && now.w === w && now.h === h)) return
        useCanvasStore.getState().apply([{ op: 'update', id: itemId, patch: snap.card }], {
          record: useDrawingStore.getState().created === null,
        })
      }),
    [itemId, saver, view],
  )

  const onApi = (api: ExcalidrawImperativeAPI): void => {
    apiRef.current = api
    const controller: DrawingController = {
      setTool: (type) => api.setActiveTool({ type }),
      setInk: (color) => {
        const { selectedElementIds } = api.getAppState()
        const elements = api.getSceneElementsIncludingDeleted()
        const recolor = elements.some((el) => selectedElementIds[el.id] && !el.isDeleted)
        api.updateScene({
          appState: { currentItemStrokeColor: color },
          ...(recolor && {
            elements: elements.map((el) =>
              selectedElementIds[el.id] ? newElementWith(el, { strokeColor: color }) : el,
            ),
          }),
          captureUpdate: recolor ? CaptureUpdateAction.IMMEDIATELY : CaptureUpdateAction.NEVER,
        })
      },
      wantsEscape: () => {
        const s = api.getAppState()
        return s.editingTextElement !== null || s.newElement !== null || s.multiElement !== null
      },
      typing: () => api.getAppState().editingTextElement !== null,
    }
    callbacks.current.onReady(controller)
  }

  /** Excalidraw moved its own view (a middle-drag, space-drag or zoom key): the canvas follows. */
  const onScrollChange = (scrollX: number, scrollY: number, zoom: { value: number }): void => {
    const scroll = { scrollX, scrollY, zoom: zoom.value }
    if (sameScroll(scroll, view.now())) return
    const vp = view.viewportOf(scroll)
    useCanvasStore.getState().setViewport({ ...vp, zoom: clampZoom(vp.zoom) })
  }

  const onChange = (
    elements: readonly OrderedExcalidrawElement[],
    appState: AppState,
    files: BinaryFiles,
  ): void => {
    if (appState.isLoading) return
    const state = {
      tool: toolOfType(appState.activeTool.type),
      ink: inkOfColor(appState.currentItemStrokeColor),
    }
    const prev = shown.current
    if (!prev || prev.tool !== state.tool || prev.ink !== state.ink) {
      shown.current = state
      callbacks.current.onState(state)
    }
    const next = hashElementsVersion(elements)
    if (version.current === null) {
      // The loaded scene: nothing to save yet, but a thumbnail on hand for a quick close.
      version.current = next
      saver.prime(snapshotOf(elements, appState, files))
      const api = apiRef.current
      if (api && getNonDeletedElements(elements).length === 0)
        api.setActiveTool({ type: 'freedraw' })
      return
    }
    if (next === version.current) return
    version.current = next
    saver.change(() => snapshotOf(elements, appState, files))
  }

  return (
    <Excalidraw
      excalidrawAPI={onApi}
      initialData={initialData}
      onChange={onChange}
      onScrollChange={onScrollChange}
      theme="dark"
      autoFocus
      handleKeyboardGlobally={false}
      detectScroll={false}
      UIOptions={{
        tools: { image: false },
        canvasActions: {
          changeViewBackgroundColor: false,
          clearCanvas: false,
          export: false,
          loadScene: false,
          saveAsImage: false,
          saveToActiveFile: false,
          toggleTheme: false,
        },
      }}
    />
  )
}
