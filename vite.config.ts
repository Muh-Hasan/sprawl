import { cpSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig, type Plugin } from 'vite'

/**
 * The renderer build (both pages). Main runs on Bun and is bundled by Electrobun
 * (`electrobun.config.ts`); the pages are served by main's local server, so every URL they
 * use is same-origin.
 */

/** The Content-Security-Policy <meta>: everything comes from main's server, nothing else. */
function cspPlugin(): Plugin {
  const policy = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "media-src 'self' blob:",
    "font-src 'self' data:",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
  ].join('; ')
  return {
    name: 'sprawl-csp',
    transformIndexHtml: (html) =>
      html.replace('<!-- csp -->', `<meta http-equiv="Content-Security-Policy" content="${policy}" />`),
  }
}

/** Excalidraw's fonts, copied next to the pages so drawing never reaches for its CDN. */
const EXCALIDRAW_ASSETS = 'excalidraw-assets'
const excalidrawFonts = resolve(import.meta.dirname, 'node_modules/@excalidraw/excalidraw/dist/prod/fonts')

function excalidrawAssetsPlugin(): Plugin {
  let outDir = ''
  return {
    name: 'sprawl-excalidraw-assets',
    configResolved(config) {
      outDir = config.build.outDir
    },
    closeBundle() {
      if (existsSync(excalidrawFonts)) {
        cpSync(excalidrawFonts, resolve(outDir, EXCALIDRAW_ASSETS, 'fonts'), { recursive: true })
      }
    },
  }
}

export default defineConfig(({ mode }) => ({
  root: resolve(import.meta.dirname, 'src/renderer'),
  base: '/',
  resolve: {
    alias: {
      '@shared': resolve(import.meta.dirname, 'src/shared'),
      '@': resolve(import.meta.dirname, 'src/renderer'),
    },
  },
  plugins: [react(), tailwindcss(), cspPlugin(), excalidrawAssetsPlugin()],
  build: {
    outDir: resolve(import.meta.dirname, 'out/renderer'),
    emptyOutDir: true,
    minify: mode !== 'development',
    sourcemap: mode === 'development',
    rollupOptions: {
      input: {
        index: resolve(import.meta.dirname, 'src/renderer/index.html'),
        capture: resolve(import.meta.dirname, 'src/renderer/capture.html'),
      },
    },
  },
}))
