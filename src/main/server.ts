import { join, normalize, sep } from 'node:path'
import type { Server, ServerWebSocket } from 'bun'
import { FILES_PATH } from '@shared/attachments'
import { decodeCall, type WireEvent } from '@shared/wire'
import { onEvent, type IpcRouter, type WindowKind } from './ipc/router'
import { routeFileRequest, type FileResolvers } from './services/files'

/**
 * Sprawl's local server (ARCHITECTURE §5): the pages, `window.sprawl` calls, vault files and
 * main's events, on 127.0.0.1 only. It replaces Electron's IPC and `sprawl-file://`: the
 * system webview's own IPC is ~4x slower and can't stream a 100 MB file.
 *
 * - Every page is loaded as `/<page>.html?t=<token>`. Each window has its own token, so main
 *   knows which window called (only quick capture may submit a capture). The token also sets
 *   a cookie, which is what lets `<img>` and `<video>` fetch `/files/...`.
 * - `POST /ipc/<channel>`: one call; the token travels in `x-sprawl-token`. Answers
 *   `{ ok: true, value? }` or `{ ok: false, error }`.
 * - `GET /files/attachment/<id>`, `GET /files/thumb/<id>?v=`: vault files.
 * - `GET /events?t=`: a WebSocket that carries main's events to that window.
 * - `POST /__test/<hook>` (E2E only): the test hooks, with the main window's token.
 * - Requests must name this server as their Host, so a web page can't reach it through DNS
 *   rebinding, and nothing listens beyond loopback.
 */

export const TOKEN_HEADER = 'x-sprawl-token'
const COOKIE = 'sprawl_t'

export interface ServerOptions {
  router: IpcRouter
  files: FileResolvers
  /** The built renderer (index.html, capture.html and their assets). */
  rendererDir: string
  tokens: Record<WindowKind, string>
  /** E2E only: hooks reachable at `/__test/<name>`. */
  testHooks?: Record<string, (...args: unknown[]) => unknown>
  /** A fixed port (E2E); 0 or unset picks a free one. */
  port?: number
  /** A second launch hands its argv here (`POST /__instance` with this token). */
  instance?: { token: string; onArgv: (argv: string[]) => void }
}

export interface SprawlServer {
  port: number
  origin: string
  /** The URL a window of `kind` loads. */
  pageUrl(kind: WindowKind): string
  stop(): void
}

interface SocketData {
  window: WindowKind
}

const PAGES: Record<WindowKind, string> = { main: 'index.html', capture: 'capture.html' }

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  })
}

function cookieToken(req: Request): string | null {
  const header = req.headers.get('cookie') ?? ''
  for (const part of header.split(';')) {
    const [name, ...value] = part.trim().split('=')
    if (name === COOKIE) return value.join('=')
  }
  return null
}

export function startServer(options: ServerOptions): SprawlServer {
  const { router, files, tokens, testHooks } = options
  const rendererDir = normalize(options.rendererDir)
  const windowFor = (token: string | null): WindowKind | null => {
    if (!token) return null
    for (const kind of Object.keys(tokens) as WindowKind[]) if (tokens[kind] === token) return kind
    return null
  }
  const sockets = new Set<ServerWebSocket<SocketData>>()
  /** Events for a window whose page isn't connected yet (loading, or reloading); sent on connect. */
  const pending: Record<WindowKind, string[]> = { main: [], capture: [] }
  let host = ''

  const serveStatic = async (url: URL): Promise<Response> => {
    const rel = url.pathname === '/' ? PAGES.main : decodeURIComponent(url.pathname.slice(1))
    const path = normalize(join(rendererDir, rel))
    if (!path.startsWith(rendererDir + sep)) return new Response(null, { status: 400 })
    const file = Bun.file(path)
    if (!(await file.exists())) return new Response(null, { status: 404 })
    const headers: Record<string, string> = { 'X-Content-Type-Options': 'nosniff' }
    if (path.endsWith('.html')) {
      headers['Cache-Control'] = 'no-store'
      const token = url.searchParams.get('t')
      if (windowFor(token)) {
        headers['Set-Cookie'] = `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Strict`
      }
    }
    return new Response(file, { headers })
  }

  const serveFile = (req: Request, url: URL): Response => {
    if (!windowFor(cookieToken(req))) return new Response(null, { status: 403 })
    const route = routeFileRequest(req.method, url.pathname, files)
    if ('status' in route) return new Response(null, { status: route.status })
    if ('png' in route) {
      // The URL carries the version (`?v=`), so a thumbnail never changes under its URL.
      return new Response(route.png as Uint8Array<ArrayBuffer>, {
        headers: {
          'Content-Type': 'image/png',
          'X-Content-Type-Options': 'nosniff',
          'Cache-Control': 'max-age=31536000, immutable',
        },
      })
    }
    return new Response(Bun.file(route.file.path), {
      headers: {
        'Content-Type': route.file.mime,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'no-cache',
      },
    })
  }

  const serveCall = async (req: Request, channel: string): Promise<Response> => {
    const window = windowFor(req.headers.get(TOKEN_HEADER))
    if (!window) return json({ ok: false, error: 'Untrusted caller' }, 403)
    try {
      const input = decodeCall(new Uint8Array(await req.arrayBuffer()), req.headers.get('content-type'))
      const value = await router.call(channel, input, { window })
      return json(value === undefined ? { ok: true } : { ok: true, value })
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err)
      return json({ ok: false, error })
    }
  }

  const serveTestHook = async (req: Request, name: string): Promise<Response> => {
    const hook = testHooks?.[name]
    if (!hook || req.headers.get(TOKEN_HEADER) !== tokens.main) {
      return new Response(null, { status: 404 })
    }
    const args = (await req.json()) as unknown[]
    try {
      const value = await hook(...args)
      return json(value === undefined ? { ok: true } : { ok: true, value })
    } catch (err) {
      return json({ ok: false, error: err instanceof Error ? err.message : String(err) })
    }
  }

  const server: Server<SocketData> = Bun.serve<SocketData>({
    hostname: '127.0.0.1',
    port: options.port ?? 0,
    // Attachments are up to 100 MB (MAX_ATTACHMENT_BYTES), plus the call's framing.
    maxRequestBodySize: 128 * 1024 * 1024,
    async fetch(req, srv) {
      if (req.headers.get('host') !== host) return new Response(null, { status: 421 })
      const url = new URL(req.url)
      const { pathname } = url
      if (pathname === '/events') {
        const window = windowFor(url.searchParams.get('t'))
        if (!window) return new Response(null, { status: 403 })
        return srv.upgrade(req, { data: { window } })
          ? undefined
          : new Response(null, { status: 400 })
      }
      if (pathname.startsWith('/ipc/') && req.method === 'POST') {
        return serveCall(req, decodeURIComponent(pathname.slice('/ipc/'.length)))
      }
      if (pathname.startsWith(`${FILES_PATH}/`)) return serveFile(req, url)
      if (pathname.startsWith('/__test/') && req.method === 'POST' && testHooks) {
        return serveTestHook(req, pathname.slice('/__test/'.length))
      }
      if (pathname === '/__instance' && req.method === 'POST' && options.instance) {
        if (req.headers.get(TOKEN_HEADER) !== options.instance.token) {
          return new Response(null, { status: 403 })
        }
        options.instance.onArgv((await req.json()) as string[])
        return new Response(null, { status: 204 })
      }
      if (req.method === 'GET' || req.method === 'HEAD') return serveStatic(url)
      return new Response(null, { status: 405 })
    },
    websocket: {
      open: (ws) => {
        sockets.add(ws)
        for (const text of pending[ws.data.window].splice(0)) ws.send(text)
      },
      close: (ws) => void sockets.delete(ws),
      message: () => {},
    },
  })
  const port = server.port!
  host = `127.0.0.1:${port}`
  const origin = `http://${host}`

  const unsubscribe = onEvent((target, event: WireEvent) => {
    const text = JSON.stringify(event)
    for (const kind of Object.keys(pending) as WindowKind[]) {
      if (target !== 'all' && target !== kind) continue
      const open = [...sockets].filter((ws) => ws.data.window === kind)
      if (open.length === 0) {
        // Only what a page must act on is worth keeping; the rest it reads fresh on load.
        if (target === kind) pending[kind].push(text)
        continue
      }
      for (const ws of open) ws.send(text)
    }
  })

  return {
    port,
    origin,
    pageUrl: (kind) => `${origin}/${PAGES[kind]}?t=${tokens[kind]}`,
    stop: () => {
      unsubscribe()
      void server.stop(true)
    },
  }
}
