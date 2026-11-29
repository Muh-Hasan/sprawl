import { exportToBlob, getNonDeletedElements, serializeAsJSON } from '@excalidraw/excalidraw'
import type {
  AppState,
  BinaryFiles,
  ExcalidrawInitialDataState,
  NormalizedZoomValue,
} from '@excalidraw/excalidraw/types'
import type { OrderedExcalidrawElement } from '@excalidraw/excalidraw/element/types'
import { thumbDimensions, type DrawingSnapshot } from './drawingSave'
import { DRAWING_INKS } from './inks'
import { SCENE_PADDING, type SceneScroll } from './sceneFrame'

/*
 * The open drawing's scene going in and out of Excalidraw (part of the lazy drawing chunk):
 * loading it in view, and taking snapshots to save.
 */

/** Scene styling for new elements: clean lines in the white ink (UI_SPEC §4.6). */
const NEW_ELEMENTS: Partial<AppState> = {
  currentItemStrokeColor: DRAWING_INKS[0].color,
  currentItemBackgroundColor: 'transparent',
  currentItemRoughness: 0,
  currentItemStrokeWidth: 2,
  currentItemRoundness: 'round',
}

/** Excalidraw's scroll and zoom, as its app state takes them. */
export function scrollState({ scrollX, scrollY, zoom }: SceneScroll) {
  return { scrollX, scrollY, zoom: { value: zoom as NormalizedZoomValue } }
}

/** Waits (briefly) for an image to be decoded, so it shows the moment it's put on screen. */
export async function decoded(url: string | null | undefined): Promise<void> {
  if (!url) return
  const img = new Image()
  img.src = url
  const wait = new Promise<void>((resolve) => setTimeout(resolve, 500))
  await Promise.race([img.decode().catch(() => undefined), wait])
}

/**
 * The saved scene, ready for Excalidraw, in view where the canvas shows its card (`view`, read
 * once it's loaded). The background is transparent, so the canvas shows through.
 */
export async function loadScene(
  drawingId: string,
  view: () => SceneScroll,
): Promise<ExcalidrawInitialDataState> {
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
      ...scrollState(view()),
    },
    scrollToContent: false,
  }
}

export function snapshotOf(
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
        exportPadding: SCENE_PADDING,
        getDimensions: thumbDimensions,
      })
      return new Uint8Array(await blob.arrayBuffer())
    },
  }
}
