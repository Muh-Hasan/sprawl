import { join } from 'node:path'
import type { NotificationStatus, WindowAction } from '@shared/api'
import { SIDEBAR_WIDTH, WINDOW_DEFAULT } from '@shared/constants'
import { findDeepLink, parseDeepLink, type DeepLink } from '@shared/deepLink'
import { TEXT_SIZE_ZOOM, type TextSize } from '@shared/textSize'
import { ConfigStore } from './config'
import { registerIpc, type FileFilter } from './ipc/register'
import { IpcRouter, sendTo, type WindowKind } from './ipc/router'
import { startServer, type SprawlServer } from './server'
import { CanvasService } from './services/canvas'
import { CaptureService, viewCenterOf } from './services/capture'
import { Clock } from './services/clock'
import { DrawingsService } from './services/drawings'
import { FilesService, howToOpen } from './services/files'
import { LogService } from './services/log'
import { NotesService, purgeDeleted } from './services/notes'
import type { Notifier } from './services/notify'
import { RefsService } from './services/refs'
import { ReminderScheduler } from './services/reminders'
import { SettingsService } from './services/settings'
import { VaultService } from './services/vault'

/** What the tray shows (ARCHITECTURE §2). */
export interface TrayState {
  shortcut: string | null
  paused: boolean
  overdue: number
}

/**
 * Everything Sprawl needs from the desktop (ARCHITECTURE §2). The Electrobun host
 * (`main/index.ts`) does it for real; the E2E host (`main/e2e.ts`) records it instead.
 */
export interface Host {
  notifier: Notifier
  notificationStatus(): Promise<NotificationStatus>
  openNotificationSettings(): Promise<void>
  openExternal(url: string): Promise<void>
  /** Opens a file with its app, or shows it in its folder. */
  openPath(path: string, how: 'open' | 'reveal', attachmentId: string): void
  pickFolder(title: string, defaultPath: string | undefined): Promise<string | null>
  pickFile(title: string, filters: FileFilter[]): Promise<string | null>
  /** The main window's content size in device-independent px. */
  mainContentSize(): { width: number; height: number } | null
  windowControl(action: WindowAction): void
  /** The page in `window` answered the close handshake. */
  readyToClose(window: WindowKind): void
  focusMain(): void
  applyTextSize(size: TextSize): void
  showCapture(): void
  hideCapture(): void
  setCaptureHeight(px: number): void
  /** Registers the global capture shortcut; false when another app has it. */
  setShortcut(accel: string): boolean
  pauseShortcut(paused: boolean): void
  updateTray(state: TrayState): void
  setOpenAtLogin(open: boolean): void
}

export interface SprawlOptions {
  host: Host
  userData: string
  documentsDir: string
  /** SPRAWL_VAULT: use this vault without remembering it. */
  envVault: string | null
  rendererDir: string
  /** A second launch handed over its argv (single instance). */
  instance?: { token: string; onArgv: (argv: string[]) => void }
  /** E2E: fixed tokens and port, and the test hooks on the server. */
  e2e?: { tokens: Record<WindowKind, string>; port?: number; hooks: Record<string, (...args: unknown[]) => unknown> }
}

export interface Sprawl {
  server: SprawlServer
  clock: Clock
  settings: SettingsService
  scheduler: ReminderScheduler
  /** Routes a `sprawl://` link (a toast click, a second launch). */
  route(url: string): void
  /** Routes the link in a process argv, if there is one. */
  routeArgv(argv: readonly string[]): void
  trayState(): TrayState
  pauseNotifications(minutes: number): void
  togglePause(): void
  shutdown(): void
}

const randomToken = (): string => crypto.randomUUID().replaceAll('-', '')

/** Builds the services, IPC and server (the old `main/index.ts` minus Electron). */
export function startSprawl({
  host,
  userData,
  documentsDir,
  envVault,
  rendererDir,
  instance,
  e2e,
}: SprawlOptions): Sprawl {
  const clock = new Clock()
  const now = (): number => clock.now()
  const config = new ConfigStore(join(userData, 'config.json'))
  let scheduler: ReminderScheduler | null = null
  const vault = new VaultService({
    config,
    documentsDir,
    envVault,
    // On launch and on every vault switch (ARCHITECTURE §4).
    onOpen: (handle) => {
      purgeDeleted(handle, now())
      scheduler?.vaultChanged()
    },
  })
  vault.restore()
  const db = (): ReturnType<VaultService['db']> => vault.db()
  const settings: SettingsService = new SettingsService({
    config,
    db,
    onChange: (key) => followSetting(key),
  })
  const notes = new NotesService({ db, now })
  const canvas = new CanvasService({ db, now })
  const log = new LogService({ db, now })
  const drawings = new DrawingsService({ db, now })
  const refs = new RefsService({ db })
  const files = new FilesService({ db, root: () => vault.info().path, now })

  const openAttachment = (id: string): void => {
    const file = files.resolve(id)
    if (!file) return // missing from disk: nothing to open
    host.openPath(file.path, howToOpen(file.path), id)
  }

  const route = (url: string): void => {
    const link = parseDeepLink(url)
    if (link) routeDeepLink(link)
  }
  const routeDeepLink = (link: DeepLink): void => {
    host.focusMain()
    if (link.type === 'open-note') sendTo('main', 'nav:open-note', { id: link.id })
    else sendTo('main', 'nav:open-list-due', undefined)
  }

  // tray -----------------------------------------------------------------------------------
  const pausedNow = (): boolean => (settings.get('notificationsPausedUntil') ?? 0) > now()
  const pauseNotifications = (minutes: number): void =>
    settings.set('notificationsPausedUntil', minutes === 0 ? null : now() + minutes * 60_000)
  let shortcutAccel: string | null = null
  let trayState: TrayState = { shortcut: null, paused: false, overdue: 0 }
  const refreshTray = (): void => {
    if (!vault.db()) return
    trayState = { shortcut: shortcutAccel, paused: pausedNow(), overdue: notes.overdueCount() }
    host.updateTray(trayState)
  }
  const setShortcut = (accel: string): boolean => {
    if (!host.setShortcut(accel)) return false
    shortcutAccel = accel
    return true
  }

  scheduler = new ReminderScheduler({
    db,
    now,
    notifier: host.notifier,
    settings,
    afterCheck: refreshTray,
  })

  // quick capture --------------------------------------------------------------------------
  const viewCenter = (): { x: number; y: number } => {
    const size = host.mainContentSize() ?? WINDOW_DEFAULT
    // The content size is in device-independent px; the canvas works in zoomed CSS px.
    const zoom = TEXT_SIZE_ZOOM[settings.get('textSize')]
    const sidebar = SIDEBAR_WIDTH[settings.get('sidebarCollapsed') ? 'collapsed' : 'open']
    return viewCenterOf(settings.get('viewport'), {
      width: Math.max(0, size.width / zoom - sidebar),
      height: size.height / zoom,
    })
  }
  const capture = new CaptureService({ db, now, canvas, log, viewCenter })

  function followSetting(key: string): void {
    if (key === 'remindersOn' || key === 'morningSummary' || key === 'notificationsPausedUntil')
      scheduler?.check()
    if (key === 'captureShortcut') {
      setShortcut(settings.get('captureShortcut'))
      refreshTray()
    }
    if (key === 'openAtLogin') host.setOpenAtLogin(settings.get('openAtLogin'))
    if (key === 'textSize') host.applyTextSize(settings.get('textSize'))
  }

  const router = new IpcRouter()
  registerIpc({
    router,
    vault,
    settings,
    notes,
    canvas,
    log,
    drawings,
    refs,
    files,
    onReadyToClose: (window) => host.readyToClose(window),
    openExternal: (url) => host.openExternal(url),
    openAttachment,
    windowControl: (action) => host.windowControl(action),
    pickFolder: (title, defaultPath) => host.pickFolder(title, defaultPath),
    pickFile: (title, filters) => host.pickFile(title, filters),
    capture,
    hideCapture: () => host.hideCapture(),
    setCaptureHeight: (px) => host.setCaptureHeight(px),
    viewCenter,
    afterWrite: () => scheduler?.check(),
    system: {
      testNotification: () =>
        host.notifier.show({
          title: 'Sprawl',
          body: 'Notifications are working. Reminders will look like this.',
          link: 'sprawl://list/due',
        }),
      notificationStatus: () => host.notificationStatus(),
      openNotificationSettings: () => host.openNotificationSettings(),
      setShortcut: (accel) => {
        if (!setShortcut(accel)) return { ok: false, conflict: true }
        settings.set('captureShortcut', accel)
        return { ok: true }
      },
      pauseShortcut: (paused) => host.pauseShortcut(paused),
      pauseNotifications,
    },
  })

  const server = startServer({
    router,
    files: { attachment: (id) => files.resolve(id), thumb: (id) => drawings.thumb(id) },
    rendererDir,
    tokens: e2e?.tokens ?? { main: randomToken(), capture: randomToken() },
    testHooks: e2e?.hooks,
    port: e2e?.port,
    instance,
  })

  setShortcut(settings.get('captureShortcut'))
  host.setOpenAtLogin(settings.get('openAtLogin'))
  scheduler.start()

  return {
    server,
    clock,
    settings,
    scheduler,
    route,
    routeArgv: (argv) => {
      const link = findDeepLink(argv)
      if (link) routeDeepLink(link)
    },
    trayState: () => trayState,
    pauseNotifications,
    togglePause: () => pauseNotifications(pausedNow() ? 0 : 60),
    shutdown: () => {
      scheduler?.stop()
      server.stop()
      vault.close()
    },
  }
}

