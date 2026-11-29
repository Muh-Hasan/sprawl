import { pathToFileURL } from 'node:url'
import { net, protocol } from 'electron'
import { FILE_PROTOCOL } from '@shared/attachments'
import { routeFileRequest, type FileResolvers } from './services/files'

/**
 * The `sprawl-file://` protocol (ARCHITECTURE §3), which is how the renderer shows files from the
 * vault: `sprawl-file://attachment/<id>` streams that attachment's file, and
 * `sprawl-file://thumb/<drawingId>?v=<updated_at>` answers with the drawing's thumbnail PNG.
 */

/** Must run before `app` is ready: a standard, secure scheme that can be fetched and streamed. */
export function registerFileScheme(): void {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: FILE_PROTOCOL,
      privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true },
    },
  ])
}

/** Serves the protocol on the default session (both windows use it). Call once `app` is ready. */
export function handleFileProtocol(resolve: FileResolvers): void {
  protocol.handle(FILE_PROTOCOL, async (request) => {
    const route = routeFileRequest(request.method, request.url, resolve)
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
    const response = await net.fetch(pathToFileURL(route.file.path).toString())
    return new Response(response.body, {
      status: response.status,
      headers: {
        'Content-Type': route.file.mime,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'no-cache',
      },
    })
  })
}
