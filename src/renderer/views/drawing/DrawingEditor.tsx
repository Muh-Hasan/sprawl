import { useEffect, useMemo, useRef } from 'react'
import {
  Excalidraw,
  getCommonBounds,
  getNonDeletedElements,
  hashElementsVersion,
} from '@excalidraw/excalidraw'
import type { AppState, BinaryFiles, ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types'
import type { OrderedExcalidrawElement } from '@excalidraw/excalidraw/element/types'
import '@excalidraw/excalidraw/index.css'
import './drawing.css'
import { registerFlush } from '@/lib/flushes'
import { useCanvasStore } from '@/stores/canvasStore'
import { onDrawingEnd, useDrawingStore } from '@/stores/drawingStore'
import { discardDrawing } from '../canvas/drawings'
import { createDrawingSaver } from './drawingSave'
import { DrawingActions } from './DrawingActions'
import { decoded, emptyScene, loadScene, snapshotOf } from './scene'
import { fitCard } from './sceneFrame'

/** What the editor's frame asks of Excalidraw, for its Esc key. */
export interface DrawingController {
  /**
   * True while Esc means something to Excalidraw: typing text, drawing or editing a line, or a
   * menu, popup, dialog or sidebar of its own that Esc closes. Otherwise Esc ends drawing (a
   * selection doesn't hold it: Excalidraw's Esc doesn't clear one).
   */
  wantsEscape(): boolean
}

export interface DrawingEditorProps {
  drawingId: string
  /** The drawing's card, which fits the drawing when drawing ends. */
  itemId: string
  /** The drawing was made just now: it's empty, so it opens without asking main. */
  fresh: boolean
  /** Excalidraw is up. An empty drawing starts with the pen, one with something in it with Select. */
  onReady(controller: DrawingController): void
  /** The scene is on screen (the frame fades it in). */
  onShown(): void
  onDone(): void
}

/**
 * Excalidraw for one drawing (ARCHITECTURE §6, loaded ahead of time with its fonts from
 * `excalidraw-assets`): its own tool bar, properties panel, pan and zoom, in its dark mode, with
 * Sprawl's Done in its top-right corner. Changes save a second after the last one, with a
 * thumbnail. When drawing ends, the card fits what's drawn.
 */
export default function DrawingEditor({
  drawingId,
  itemId,
  fresh,
  onReady,
  onShown,
  onDone,
}: DrawingEditorProps) {
  const apiRef = useRef<ExcalidrawImperativeAPI | null>(null)
  const callbacks = useRef({ onReady, onShown })
  useEffect(() => {
    callbacks.current = { onReady, onShown }
  })
  /** The elements' version when the scene finished loading, then after each change. */
  const version = useRef<number | null>(null)

  const initialData = useMemo(
    () => (fresh ? emptyScene() : loadScene(drawingId)),
    [drawingId, fresh],
  )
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

  // Ending drawing: the last save goes in, then the card fits the drawing once its new thumbnail
  // is ready to show. For a drawing made just now, that joins the step that made it, and one
  // left empty goes away again.
  useEffect(
    () =>
      onDrawingEnd(async () => {
        const api = apiRef.current
        const card = useCanvasStore.getState().items.get(itemId)
        const live = api?.getSceneElements() ?? []
        const step = useDrawingStore.getState().created
        await saver.finish()
        if (!card) return
        if (live.length === 0) {
          if (step !== null) discardDrawing(itemId, step)
          return
        }
        await decoded(useCanvasStore.getState().items.get(itemId)?.drawing?.thumbUrl)
        const now = useCanvasStore.getState().items.get(itemId)
        if (!now) return
        const rect = fitCard(now, getCommonBounds(live), step !== null ? 'center' : 'corner')
        if (now.x === rect.x && now.y === rect.y && now.w === rect.w && now.h === rect.h) return
        useCanvasStore
          .getState()
          .apply([{ op: 'update', id: itemId, patch: rect }], { record: step === null })
      }),
    [itemId, saver],
  )

  const onApi = (api: ExcalidrawImperativeAPI): void => {
    apiRef.current = api
    callbacks.current.onReady({
      wantsEscape: () => {
        const s = api.getAppState()
        return (
          s.editingTextElement !== null ||
          s.newElement !== null ||
          s.multiElement !== null ||
          s.editingLinearElement !== null ||
          s.openMenu !== null ||
          s.openPopup !== null ||
          s.openDialog !== null ||
          s.openSidebar !== null ||
          s.contextMenu !== null
        )
      },
    })
  }

  const onChange = (
    elements: readonly OrderedExcalidrawElement[],
    appState: AppState,
    files: BinaryFiles,
  ): void => {
    if (appState.isLoading) return
    const next = hashElementsVersion(elements)
    if (version.current === null) {
      // The loaded scene: nothing to save yet, but a thumbnail on hand for a quick close.
      version.current = next
      saver.prime(snapshotOf(elements, appState, files))
      const api = apiRef.current
      if (api && getNonDeletedElements(elements).length === 0)
        api.setActiveTool({ type: 'freedraw' })
      callbacks.current.onShown()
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
      renderTopRightUI={() => <DrawingActions onDone={onDone} />}
      autoFocus
      handleKeyboardGlobally={false}
      // Its AI tools (text to diagram, wireframe to code) call Excalidraw's servers.
      aiEnabled={false}
      detectScroll={false}
      UIOptions={{
        tools: { image: false },
        // Excalidraw's own theme switch, background, file and export actions: the scene is
        // Sprawl's, saved and exported by Sprawl.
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
