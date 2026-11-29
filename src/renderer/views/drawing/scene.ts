import { exportToBlob, getNonDeletedElements, serializeAsJSON } from '@excalidraw/excalidraw'
import type {
  AppState,
  BinaryFiles,
  ExcalidrawInitialDataState,
} from '@excalidraw/excalidraw/types'
import type { OrderedExcalidrawElement } from '@excalidraw/excalidraw/element/types'
import { thumbDimensions, type DrawingSnapshot } from './drawingSave'
import { SCENE_PADDING } from './sceneFrame'

/*
 * The open drawing's scene going in and out of Excalidraw (part of the lazy drawing chunk):
 * loading it, and taking snapshots to save.
 */

/** Waits (briefly) for an image to be decoded, so it shows the moment it's put on screen. */
export async function decoded(url: string | null | undefined): Promise<void> {
  if (!url) return
  const img = new Image()
  img.src = url
  const wait = new Promise<void>((resolve) => setTimeout(resolve, 500))
  await Promise.race([img.decode().catch(() => undefined), wait])
}

/**
 * A drawing just made: empty, so Excalidraw opens with it at once instead of waiting for main.
 * The background is transparent, so the editor's own shows through.
 */
export function emptyScene(): ExcalidrawInitialDataState {
  return { elements: [], files: {}, appState: { viewBackgroundColor: 'transparent' } }
}

/** The saved scene, ready for Excalidraw, centered in view. */
export async function loadScene(drawingId: string): Promise<ExcalidrawInitialDataState> {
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
      // Excalidraw's own defaults for what's drawn next (its hand-drawn style), or what the
      // drawing last used.
      ...(fresh ? {} : scene.appState),
      viewBackgroundColor: 'transparent',
    },
    scrollToContent: !fresh,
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
        // In Excalidraw's dark mode, as the scene shows: the card's thumbnail matches it.
        appState: { ...appState, exportBackground: false, exportWithDarkMode: true },
        files,
        mimeType: 'image/png',
        exportPadding: SCENE_PADDING,
        getDimensions: thumbDimensions,
      })
      return new Uint8Array(await blob.arrayBuffer())
    },
  }
}
