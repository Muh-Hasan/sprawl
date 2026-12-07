import { join } from 'node:path'
import { app, Menu, powerMonitor, shell, type BrowserWindow } from 'electron'
import { APP_USER_MODEL_ID, SIDEBAR_WIDTH, WINDOW_DEFAULT } from '@shared/constants'
import { parseDeepLink } from '@shared/deepLink'
import { TEXT_SIZE_ZOOM } from '@shared/textSize'
import { CaptureShortcut, CaptureWindow } from './captureWindow'
import { guardClose, readyToClose } from './closeGuard'
import { ConfigStore } from './config'
import { registerProtocol, routeArgv, routeDeepLink } from './deepLinks'
import { env } from './env'
import { handleFileProtocol, registerFileScheme } from './fileProtocol'
import { broadcast, registerIpc } from './ipc/register'
import { registerVaultIpc } from './ipc/vaultIpc'
import { registerTestHooks } from './ipc/testHooks'
import { fetchPage } from './pageFetch'
import { BackupService } from './services/backup'
import { CanvasService } from './services/canvas'
import { CaptureService, viewCenterOf } from './services/capture'
import { Clock } from './services/clock'
import { DrawingsService } from './services/drawings'
import { RefsService } from './services/refs'
import { SearchService } from './services/search'
import { FilesService, howToOpen } from './services/files'
import { ExportService } from './services/export/vaultExport'
import { LinkPreviewService, type FetchedPage } from './services/linkPreview'
import { LogService } from './services/log'
import { NotesService, purgeDeleted } from './services/notes'
import { notificationStatus, RecordingNotifier, WindowsNotifier } from './services/notify'
import { ReminderScheduler } from './services/reminders'
import { SettingsService } from './services/settings'
import { VaultService } from './services/vault'
import { AppTray, type TrayState } from './tray'
import { applyTextSize, createMainWindow, focusWindow } from './window'

// Must happen before anything else: userData also keys the single-instance lock, so tests
// (and a second profile) never collide with your own running copy.
if (env.userData) app.setPath('userData', env.userData)

// A second launch (or a toast's protocol activation) hands its argv to the first instance
// through `second-instance` and exits.
if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  start()
}

function start(): void {
  // Windows needs an AppUserModelId for toasts. The installer's Start-menu shortcut carries
  // the same ID; unpackaged, Windows only shows toasts for the exe path (ARCHITECTURE §2).
  const appId = app.isPackaged ? APP_USER_MODEL_ID : process.execPath
  app.setAppUserModelId(appId)

  // No application menu: Electron's default one would steal Ctrl+0 / Ctrl+= / Ctrl+- (page zoom),
  // Ctrl+R (reload) and Ctrl+Shift+I (devtools). See ARCHITECTURE §2.
  Menu.setApplicationMenu(null)

  if (!env.e2e) registerProtocol()
  registerFileScheme()

  let mainWindow: BrowserWindow | null = null
  /** Set once Sprawl is really quitting, so closing the window no longer hides it to the tray. */
  let quitting = false
  const quit = (): void => {
    quitting = true
    app.quit()
  }
  app.on('before-quit', () => void (quitting = true))

  const route = (url: string): void => {
    const link = parseDeepLink(url)
    if (link && mainWindow && !mainWindow.isDestroyed()) routeDeepLink(mainWindow, link)
  }

  app.on('second-instance', (_event, argv) => {
    if (!mainWindow || mainWindow.isDestroyed()) return
    focusWindow(mainWindow)
    routeArgv(mainWindow, argv)
  })

  void app.whenReady().then(() => {
    const clock = new Clock()
    const now = (): number => clock.now()
    const config = new ConfigStore(join(app.getPath('userData'), 'config.json'))
    let scheduler: ReminderScheduler | null = null
    const vault = new VaultService({
      config,
      documentsDir: app.getPath('documents'),
      envVault: env.vault,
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
    const canvas = new CanvasService({ db, now, snap: () => settings.get('snap') })
    const log = new LogService({ db, now })
    const drawings = new DrawingsService({ db, now })
    const refs = new RefsService({ db })
    const search = new SearchService({ db })
    const files = new FilesService({ db, root: () => vault.info().path, now })
    /** E2E runs never reach the web: link previews see the pages a test sets. */
    let testPages: Record<string, { html: string; contentType?: string }> = {}
    const fetchedPages: string[] = []
    const fetchTestPage = (url: string): Promise<FetchedPage | null> => {
      fetchedPages.push(url)
      const page = testPages[url]
      return Promise.resolve(
        page
          ? { url, ok: true, contentType: page.contentType ?? 'text/html', html: page.html }
          : null,
      )
    }
    const previews = new LinkPreviewService({
      db,
      now,
      fetchPage: env.e2e ? fetchTestPage : fetchPage,
    })
    const root = (): string | null => vault.info().path
    const backups = new BackupService({ db, root, now, daily: () => settings.get('autoBackup') })
    const dailyBackup = (): Promise<string | null> =>
      backups.daily().catch((err: unknown) => {
        console.error('[backup] daily backup failed', err)
        return null
      })
    handleFileProtocol({
      attachment: (id) => files.resolve(id),
      thumb: (id) => drawings.thumb(id),
    })
    /** The attachments E2E runs asked to open (nothing really opens there). */
    const openedFiles: { id: string; how: 'open' | 'reveal' }[] = []
    const openAttachment = (id: string): void => {
      const file = files.resolve(id)
      if (!file) return // missing from disk: nothing to open
      const how = howToOpen(file.path)
      if (env.e2e) openedFiles.push({ id, how })
      else if (how === 'reveal') shell.showItemInFolder(file.path)
      else void shell.openPath(file.path)
    }
    /** The links E2E runs asked to open in the browser (nothing really opens there). */
    const openedUrls: string[] = []
    const openExternal = async (url: string): Promise<void> => {
      if (env.e2e) openedUrls.push(url)
      else await shell.openExternal(url)
    }
    /** The exports (folders and notes) E2E runs asked to show (nothing really opens there). */
    const revealed: string[] = []

    // Toasts are recorded in E2E mode (ARCHITECTURE §10.3), never shown.
    const recorder = env.e2e ? new RecordingNotifier() : null
    const notifier = recorder ?? new WindowsNotifier(route)

    // tray ---------------------------------------------------------------------------------
    const pausedNow = (): boolean => (settings.get('notificationsPausedUntil') ?? 0) > now()
    const pauseNotifications = (minutes: number): void =>
      settings.set('notificationsPausedUntil', minutes === 0 ? null : now() + minutes * 60_000)
    const tray = env.e2e
      ? null
      : new AppTray({
          open: () => mainWindow && focusWindow(mainWindow),
          capture: () => captureWindow.show(),
          togglePause: () => pauseNotifications(pausedNow() ? 0 : 60),
          quit,
        })
    let trayState: TrayState = { shortcut: null, paused: false, overdue: 0 }
    const refreshTray = (): void => {
      if (!vault.db()) return
      trayState = {
        shortcut: shortcut.accelerator,
        paused: pausedNow(),
        overdue: notes.overdueCount(),
      }
      tray?.update(trayState)
    }

    scheduler = new ReminderScheduler({ db, now, notifier, settings, afterCheck: refreshTray })

    // quick capture ------------------------------------------------------------------------
    const captureWindow = new CaptureWindow({
      e2e: env.e2e,
      defaultMode: () => settings.get('captureDefaultMode'),
      textSize: () => settings.get('textSize'),
      // A capture window that loaded after a test fixed the clock hasn't heard of it yet.
      beforeShow: env.e2e
        ? (contents) => contents.send('clock:changed', { now: clock.fixedAt })
        : undefined,
    })
    const shortcut = new CaptureShortcut(() => captureWindow.show(), !env.e2e)
    const viewCenter = (): { x: number; y: number } => {
      const win = mainWindow && !mainWindow.isDestroyed() ? mainWindow : null
      const [width, height] = win?.getContentSize() ?? [WINDOW_DEFAULT.width, WINDOW_DEFAULT.height]
      // The content size is in device-independent px; the canvas works in zoomed CSS px.
      const zoom = TEXT_SIZE_ZOOM[settings.get('textSize')]
      const sidebar = SIDEBAR_WIDTH[settings.get('sidebarCollapsed') ? 'collapsed' : 'open']
      return viewCenterOf(settings.get('viewport'), {
        width: Math.max(0, (width ?? 0) / zoom - sidebar),
        height: (height ?? 0) / zoom,
      })
    }
    const capture = new CaptureService({ db, now, canvas, log, viewCenter })

    // system -------------------------------------------------------------------------------
    /** Start at login, hidden in the tray (ARCHITECTURE §2). Never from E2E runs. */
    const syncLoginItem = (): void => {
      if (env.e2e) return
      // Unpackaged, Electron needs the app folder; that starts the last `npm run build`.
      const args = app.isPackaged ? ['--hidden'] : [app.getAppPath(), '--hidden']
      app.setLoginItemSettings({
        openAtLogin: settings.get('openAtLogin'),
        path: process.execPath,
        args,
      })
    }

    function followSetting(key: string): void {
      if (key === 'remindersOn' || key === 'morningSummary' || key === 'notificationsPausedUntil')
        scheduler?.check()
      if (key === 'captureShortcut') {
        shortcut.set(settings.get('captureShortcut'))
        refreshTray()
      }
      if (key === 'openAtLogin') syncLoginItem()
      if (key === 'autoBackup') void dailyBackup()
      if (key === 'textSize') {
        const size = settings.get('textSize')
        if (mainWindow && !mainWindow.isDestroyed()) applyTextSize(mainWindow, size)
        captureWindow.applyTextSize()
      }
    }

    registerIpc({
      vault,
      settings,
      notes,
      canvas,
      log,
      drawings,
      refs,
      search,
      files,
      previews,
      onReadyToClose: readyToClose,
      openExternal,
      capture,
      isCaptureWindow: (sender) => sender === captureWindow.webContents,
      hideCapture: () => captureWindow.hide(),
      setCaptureHeight: (px) => captureWindow.setHeight(px),
      viewCenter,
      afterWrite: () => scheduler?.check(),
      system: {
        testNotification: () =>
          notifier.show({
            title: 'Sprawl',
            body: 'Notifications are working. Reminders will look like this.',
            link: 'sprawl://list/due',
          }),
        notificationStatus: () =>
          env.e2e ? Promise.resolve('granted') : notificationStatus(appId),
        openNotificationSettings: () => shell.openExternal('ms-settings:notifications'),
        setShortcut: (accel) => {
          if (!shortcut.set(accel)) return { ok: false, conflict: true }
          settings.set('captureShortcut', accel)
          return { ok: true }
        },
        pauseShortcut: (paused) => shortcut.pause(paused),
        pauseNotifications,
      },
    })
    registerVaultIpc({
      vault,
      exporter: new ExportService({ db, root, now }),
      backups,
      reveal: (path, kind) => {
        if (env.e2e) revealed.push(path)
        else if (kind === 'file') shell.showItemInFolder(path)
        else void shell.openPath(path)
      },
    })

    if (env.e2e) {
      registerTestHooks({
        setNow: (ms) => {
          clock.set(ms)
          broadcast('clock:changed', { now: ms })
          scheduler?.check()
        },
        notifications: () => recorder?.shown ?? [],
        triggerCapture: () => captureWindow.show(),
        openLink: route,
        checkReminders: () => scheduler?.check(),
        trayState: () => trayState,
        captureVisible: () => captureWindow.isVisible(),
        openedFiles: () => openedFiles,
        openedUrls: () => openedUrls,
        revealed: () => revealed,
        setPages: (pages) => void (testPages = pages),
        fetchedPages: () => fetchedPages,
        dailyBackup,
      })
    }

    // windows ------------------------------------------------------------------------------
    /** Started at login: stay in the tray until opened (only where there is a tray). */
    const hidden = process.argv.includes('--hidden') && tray !== null
    const openWindow = (): BrowserWindow => {
      const win = createMainWindow({
        saved: config.get().window,
        onStateChange: (state) => config.update((c) => void (c.window = state)),
        hidden,
        textSize: settings.get('textSize'),
        openAttachment,
        openExternal,
      })
      guardClose(win, {
        // "Keep Sprawl running in the background": closing hides to the tray. Off in E2E.
        hideInstead: () => !quitting && !env.e2e && settings.get('keepInTray'),
      })
      win.on('closed', () => {
        if (mainWindow === win) mainWindow = null
        // The capture window would otherwise keep a closed Sprawl running.
        quit()
      })
      // Created once the main window has painted (so it never slows the first paint), which
      // also keeps it the app's second window. `ready-to-show` fires for a hidden start too.
      win.once('ready-to-show', () => setImmediate(() => captureWindow.create()))
      return win
    }
    mainWindow = openWindow()
    routeArgv(mainWindow, process.argv)

    tray?.create(trayState)
    shortcut.set(settings.get('captureShortcut'))
    syncLoginItem()
    scheduler.start()
    // The daily backup a minute after launch, then hourly. E2E runs it through a test hook.
    if (!env.e2e) backups.start(dailyBackup)
    // Timers stop while the PC sleeps (ARCHITECTURE §2).
    powerMonitor.on('resume', () => scheduler?.check())
    powerMonitor.on('unlock-screen', () => scheduler?.check())

    app.on('will-quit', () => {
      scheduler?.stop()
      backups.stop()
      shortcut.dispose()
      tray?.destroy()
      captureWindow.destroy()
      vault.close()
    })
  })

  app.on('window-all-closed', () => quit())
}
