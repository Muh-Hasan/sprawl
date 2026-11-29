import { useEffect, useMemo, useRef } from 'react'
import {
  CaptureUpdateAction,
  Excalidraw,
  exportToBlob,
  getNonDeletedElements,
  hashElementsVersion,
  newElementWith,
  serializeAsJSON,
} from '@excalidraw/excalidraw'
import type {
  AppState,
  BinaryFiles,
  ExcalidrawImperativeAPI,
  ExcalidrawInitialDataState,
} from '@excalidraw/excalidraw/types'
import type { OrderedExcalidrawElement } from '@excalidraw/excalidraw/element/types'
import '@excalidraw/excalidraw/index.css'
import './drawing.css'
import { registerFlush } from '@/lib/flushes'
import { useCanvasStore } from '@/stores/canvasStore'
import { createDrawingSaver, thumbDimensions, type DrawingSnapshot } from './drawingSave'
import {
  DRAWING_INKS,
  inkOfColor,
  toolOfType,
  type DrawingInkId,
  type DrawingToolId,
  type ExcalidrawToolType,
} from './inks'

/** What the tool bar drives: Excalidraw's tool and stroke color, and the saves. */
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
  /** Centers the drawing in its frame (after going in or out of full screen). */
  recenter(): void
  /** Saves what's pending now. */
  finish(): Promise<void>
}

export interface DrawingEditorProps {
  drawingId: string
  /**
   * Excalidraw is up. An empty drawing starts with the pen, one with something in it with
   * Select.
   */
  onReady(controller: DrawingController): void
  /** The tool bar shows Excalidraw's tool and ink as they change. */
  onState(state: { tool: DrawingToolId | null; ink: DrawingInkId | null }): void
}

/** Scene styling for new elements: clean lines in the white ink (UI_SPEC §4.6). */
const NEW_ELEMENTS: Partial<AppState> = {
  currentItemStrokeColor: DRAWING_INKS[0].color,
  currentItemBackgroundColor: 'transparent',
  currentItemRoughness: 0,
  currentItemStrokeWidth: 2,
  currentItemRoundness: 'round',
}

/** The saved scene, ready for Excalidraw. The background is the card's (`drawing.css`). */
async function loadScene(drawingId: string): Promise<ExcalidrawInitialDataState> {
  const drawing = await window.sprawl.drawings.get(drawingId)
  let scene: ExcalidrawInitialDataState = {}
  try {
    scene = JSON.parse(drawing.sceneJson) as ExcalidrawInitialDataState
  } catch (err) {
    console.error('[drawing] scene unreadable; starting empty', err)
  }
  const fresh = !scene.elements?.length
  return {
    elements: scene.elements ?? [],
    files: scene.files ?? {},
    appState: {
      ...(fresh ? NEW_ELEMENTS : { ...NEW_ELEMENTS, ...scene.appState }),
      viewBackgroundColor: 'transparent',
    },
    scrollToContent: !fresh,
  }
}

function snapshotOf(
  elements: readonly OrderedExcalidrawElement[],
  appState: AppState,
  files: BinaryFiles,
): DrawingSnapshot {
  const live = getNonDeletedElements(elements)
  return {
    scene: serializeAsJSON(elements, appState, files, 'local'),
    empty: live.length === 0,
    thumb: async () => {
      const blob = await exportToBlob({
        elements: live,
        appState: { ...appState, exportBackground: false, exportWithDarkMode: false },
        files,
        mimeType: 'image/png',
        exportPadding: 16,
        getDimensions: thumbDimensions,
      })
      return new Uint8Array(await blob.arrayBuffer())
    },
  }
}

/**
 * Excalidraw for one drawing (ARCHITECTURE §6, loaded lazily with its fonts from
 * `excalidraw-assets`): dark, with its own menus and tool bar hidden for Sprawl's. Changes save a
 * second after the last one, with a thumbnail; closing saves what's pending.
 */
export default function DrawingEditor({ drawingId, onReady, onState }: DrawingEditorProps) {
  const apiRef = useRef<ExcalidrawImperativeAPI | null>(null)
  const callbacks = useRef({ onReady, onState })
  useEffect(() => {
    callbacks.current = { onReady, onState }
  })
  /** The elements' version when the scene finished loading, then after each change. */
  const version = useRef<number | null>(null)
  const shown = useRef<{ tool: DrawingToolId | null; ink: DrawingInkId | null } | null>(null)

  const initialData = useMemo(() => loadScene(drawingId), [drawingId])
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
      recenter: () => {
        // The frame just changed size: Excalidraw measures it again (a state update), and the
        // drawing is centered once that's in.
        api.refresh()
        requestAnimationFrame(() => {
          const elements = api.getSceneElements()
          if (elements.length > 0) api.scrollToContent(elements, { animate: false })
        })
      },
      finish: () => saver.finish(),
    }
    callbacks.current.onReady(controller)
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
