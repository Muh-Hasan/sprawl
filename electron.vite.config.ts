import { cpSync, createReadStream, existsSync, readFileSync } from 'node:fs'
import { resolve, sep } from 'node:path'
import { defineConfig } from 'electron-vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import type { Plugin } from 'vite'

const sharedAlias = { '@shared': resolve(__dirname, 'src/shared') }

/** The app version from package.json, baked into the renderer for Settings → About. */
const { version } = JSON.parse(readFileSync(resolve(__dirname, 'package.json'), 'utf8')) as {
  version: string
}

/**
 * Injects the Content-Security-Policy <meta>. The production policy is strict;
 * dev additionally allows Vite's inline React-refresh preamble and its HMR websocket.
 */
function cspPlugin(): Plugin {
  const base = [
    "default-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    // https: for link previews' images and icons, loaded from the web when a card shows them.
    "img-src 'self' data: blob: sprawl-file: https:",
    "font-src 'self' data:",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
  ]
  return {
    name: 'sprawl-csp',
    transformIndexHtml(html, ctx) {
      const dev = Boolean(ctx.server)
      const policy = [
        ...base,
        dev ? "script-src 'self' 'unsafe-inline'" : "script-src 'self'",
        dev ? "connect-src 'self' ws://localhost:* http://localhost:*" : "connect-src 'self'",
      ].join('; ')
      return html.replace(
        '<!-- csp -->',
        `<meta http-equiv="Content-Security-Policy" content="${policy}" />`,
      )
    },
  }
}

/** Where Excalidraw's fonts are served from, next to the renderer's pages (ARCHITECTURE §6). */
const EXCALIDRAW_ASSETS = 'excalidraw-assets'
const excalidrawFonts = resolve(__dirname, 'node_modules/@excalidraw/excalidraw/dist/prod/fonts')

/**
 * Serves Excalidraw's fonts locally, so drawing never reaches for its CDN (no network, and the
 * CSP allows only `'self'` fonts). Dev serves them from node_modules; a build copies them into
 * the renderer output as `excalidraw-assets/fonts/`.
 */
function excalidrawAssetsPlugin(): Plugin {
  let outDir = ''
  return {
    name: 'sprawl-excalidraw-assets',
    configResolved(config) {
      outDir = config.build.outDir
    },
    configureServer(server) {
      server.middlewares.use(`/${EXCALIDRAW_ASSETS}/fonts/`, (req, res, next) => {
        const path = resolve(
          excalidrawFonts,
          decodeURIComponent((req.url ?? '').split('?')[0]!).slice(1),
        )
        if (!path.startsWith(excalidrawFonts + sep) || !existsSync(path)) return next()
        res.setHeader('Content-Type', 'font/woff2')
        createReadStream(path).pipe(res)
      })
    },
    closeBundle() {
      cpSync(excalidrawFonts, resolve(outDir, EXCALIDRAW_ASSETS, 'fonts'), { recursive: true })
    },
  }
}

export default defineConfig({
  main: {
    resolve: { alias: sharedAlias },
  },
  preload: {
    resolve: { alias: sharedAlias },
  },
  renderer: {
    define: { __APP_VERSION__: JSON.stringify(version) },
    resolve: {
      alias: [
        // shadcn's components import `cn` bare: give them Sprawl's configured merger.
        { find: /^cn$/, replacement: resolve(__dirname, 'src/renderer/lib/cn.ts') },
        { find: '@shared', replacement: sharedAlias['@shared'] },
        { find: '@', replacement: resolve(__dirname, 'src/renderer') },
      ],
    },
    plugins: [react(), tailwindcss(), cspPlugin(), excalidrawAssetsPlugin()],
    build: {
      // electron-vite doesn't minify by default; a smaller bundle parses faster on cold start.
      minify: true,
      // Two pages: the app, and the quick-capture window (ARCHITECTURE §2).
      rollupOptions: {
        input: {
          index: resolve(__dirname, 'src/renderer/index.html'),
          capture: resolve(__dirname, 'src/renderer/capture.html'),
        },
      },
    },
  },
})
