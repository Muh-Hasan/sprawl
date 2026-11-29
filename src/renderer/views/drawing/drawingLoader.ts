import { preloadable } from '@/lib/preloadable'

declare global {
  interface Window {
    /** Where Excalidraw loads its fonts from (ARCHITECTURE §6). */
    EXCALIDRAW_ASSET_PATH?: string | string[]
  }
}

/** A font source on Excalidraw's CDN, as it appends one after the local file of each face. */
const CDN_SOURCE = /,\s*url\(https:\/\/esm\.sh\/[^)]*\)(\s*format\([^)]*\))?/g

/**
 * Excalidraw gives every font face its CDN as a fallback source, with no option to leave it
 * out. The CSP would block it anyway, but Chromium still logs (and the network panel lists) a
 * blocked request for each of its ~230 faces. Its faces are made with `new FontFace`, so a
 * subclass that drops the CDN source leaves just the local file.
 */
let fontsKeptLocal = false
function keepFontsLocal(): void {
  if (fontsKeptLocal) return
  fontsKeptLocal = true
  const Native = window.FontFace
  window.FontFace = class LocalFontFace extends Native {
    constructor(family: string, source: string | BufferSource, descriptors?: FontFaceDescriptors) {
      super(
        family,
        typeof source === 'string' ? source.replace(CDN_SOURCE, '') : source,
        descriptors,
      )
    }
  }
}

/**
 * The drawing editor (Excalidraw), loaded the first time a drawing opens: it's a chunk of its
 * own, kept out of the main bundle. Its fonts are served next to the app's pages
 * (`excalidraw-assets/`, copied in by the build), never from its CDN.
 */
export const DrawingEditorLoader = preloadable(() => {
  window.EXCALIDRAW_ASSET_PATH = new URL('excalidraw-assets/', window.location.href).href
  keepFontsLocal()
  return import('./DrawingEditor').then((m) => m.default)
})
