import { mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { startSprawl, type Host, type TrayState } from './app'
import { env } from './env'
import { broadcast, sendTo, type WindowKind } from './ipc/router'
import { RecordingNotifier } from './services/notify'

/**
 * The E2E host (ARCHITECTURE §10.3): Sprawl's real core and server with no native windows.
 * Playwright opens the pages in Chromium; everything the desktop would do (toasts, opening
 * files and links, the capture window, the tray) is recorded and read back through the test
 * hooks at `POST /__test/<hook>`.
 *
 * Run with Bun: `bun src/main/e2e.ts`. Prints one JSON line, `{ origin, pages, token }`, once
 * it listens.
 */

if (!env.userData) throw new Error('SPRAWL_USER_DATA is required in E2E mode')
mkdirSync(env.userData, { recursive: true })

const tokens: Record<WindowKind, string> = {
  main: process.env['SPRAWL_E2E_TOKEN'] ?? crypto.randomUUID(),
  capture: crypto.randomUUID(),
}
const recorder = new RecordingNotifier()
const openedFiles: { id: string; how: 'open' | 'reveal' }[] = []
const openedUrls: string[] = []
let captureVisible = false
let trayState: TrayState = { shortcut: null, paused: false, overdue: 0 }
let picked: string | null = null
const closeWaiters = new Map<WindowKind, () => void>()

const host: Host = {
  notifier: recorder,
  notificationStatus: async () => 'granted',
  openNotificationSettings: async () => {},
  openExternal: async (url) => void openedUrls.push(url),
  openPath: (_path, how, id) => void openedFiles.push({ id, how }),
  pickFolder: async () => picked,
  pickFile: async () => picked,
  mainContentSize: () => ({ width: 1440, height: 900 }),
  windowControl: () => {},
  readyToClose: (window) => closeWaiters.get(window)?.(),
  focusMain: () => {},
  applyTextSize: () => {},
  showCapture: () => {
    captureVisible = true
    sendTo('capture', 'capture:show', { mode: sprawl.settings.get('captureDefaultMode') })
  },
  hideCapture: () => void (captureVisible = false),
  setCaptureHeight: () => {},
  setShortcut: () => true,
  pauseShortcut: () => {},
  updateTray: (state) => void (trayState = state),
  setOpenAtLogin: () => {},
}

const sprawl = startSprawl({
  host,
  userData: env.userData,
  documentsDir: join(env.userData, 'Documents'),
  envVault: env.vault,
  rendererDir: resolve(import.meta.dir, '../../out/renderer'),
  e2e: {
    tokens,
    hooks: {
      setNow: (ms) => {
        sprawl.clock.set(ms as number | null)
        broadcast('clock:changed', { now: ms as number | null })
        sprawl.scheduler.check()
      },
      notifications: () => recorder.shown,
      triggerCapture: () => host.showCapture(),
      openLink: (url) => sprawl.route(url as string),
      checkReminders: () => sprawl.scheduler.check(),
      trayState: () => trayState,
      captureVisible: () => captureVisible,
      openedFiles: () => openedFiles,
      openedUrls: () => openedUrls,
      /** Makes the next folder or file picker answer `path` (null: cancelled). */
      pick: (path) => void (picked = path as string | null),
      /** Runs the close handshake on the main page, as closing the window would. */
      close: () =>
        new Promise<void>((done) => {
          const finish = (): void => {
            closeWaiters.delete('main')
            done()
          }
          closeWaiters.set('main', finish)
          setTimeout(finish, 2000)
          sendTo('main', 'app:before-close', undefined)
        }),
      fixedNow: () => sprawl.clock.fixedAt,
    },
  },
})

const shutdown = (): void => {
  sprawl.shutdown()
  process.exit(0)
}
process.on('SIGTERM', shutdown)
process.on('SIGINT', shutdown)
// Playwright closes our stdin when it's done with us.
process.stdin.on('end', shutdown)
process.stdin.resume()

console.log(
  JSON.stringify({
    origin: sprawl.server.origin,
    pages: { main: sprawl.server.pageUrl('main'), capture: sprawl.server.pageUrl('capture') },
    token: tokens.main,
  }),
)
