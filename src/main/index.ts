import { existsSync, mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { BrowserWindow, GlobalShortcut, Screen, Tray, Utils } from 'electrobun/bun'
import type { WindowAction } from '@shared/api'
import { APP_USER_MODEL_ID, CAPTURE_WINDOW, WINDOW_MIN } from '@shared/constants'
import { TEXT_SIZE_ZOOM, toWindowPx, type TextSize } from '@shared/textSize'
import { startSprawl, type Host, type Sprawl, type TrayState } from './app'
import { ConfigStore } from './config'
import { env } from './env'
import { sendTo, type WindowKind } from './ipc/router'
import { notificationStatus, WindowsNotifier } from './services/notify'
import {
  claimInstance,
  handOff,
  registerAppId,
  registerProtocol,
  setOpenAtLogin,
} from './windowsIntegration'
import { initialBounds } from './windowState'

/**
 * Sprawl's main process on Electrobun (ARCHITECTURE §2): the windows, tray, global shortcut and
 * Windows integration around the host-free core in `app.ts`. The pages talk to the core over the
 * local server (`server.ts`), not Electrobun's RPC.
 */

/** How long a closing window waits for its page to save before it closes anyway. */
const CLOSE_TIMEOUT_MS = 2000

const userData = env.userData ?? join(process.env['APPDATA'] ?? homedir(), 'Sprawl')
mkdirSync(userData, { recursive: true })

/** Electrobun's layout: `bin/bun.exe` runs us, `bin/launcher.exe` starts the app. */
const binDir = dirname(process.execPath)
const launcher = join(binDir, 'launcher.exe')
const resourcesDir = join(binDir, '..', 'Resources')
const rendererDir = join(resourcesDir, 'app', 'views', 'renderer')
const iconPath = (name: string): string | null => {
  const path = join(resourcesDir, 'app', 'views', 'assets', name)
  return existsSync(path) ? path : null
}

// A second launch (or a toast's sprawl:// link) hands its argv to the running Sprawl and exits.
if (await handOff(userData, process.argv)) process.exit(0)

const instanceToken = crypto.randomUUID()
const config = new ConfigStore(join(userData, 'config.json'))
let quitting = false
let sprawl: Sprawl | null = null
let mainWindow: BrowserWindow | null = null
let captureWindow: BrowserWindow | null = null
let captureHeight: number = CAPTURE_WINDOW.minHeight
let tray: Tray | null = null
let shortcut: string | null = null
let shortcutPaused = false
const closeWaiters = new Map<WindowKind, () => void>()

const textSize = (): TextSize => sprawl?.settings.get('textSize') ?? 'default'

// main window ---------------------------------------------------------------------------------

function createMainWindow(hidden: boolean): BrowserWindow {
  const displays = Screen.getAllDisplays().map((d) => d.workArea)
  const bounds = initialBounds(config.get().window, displays)
  const primary = Screen.getPrimaryDisplay().workArea
  const x = bounds.x ?? Math.round(primary.x + (primary.width - bounds.width) / 2)
  const y = bounds.y ?? Math.round(primary.y + (primary.height - bounds.height) / 2)
  const win = new BrowserWindow({
    title: 'Sprawl',
    url: sprawl!.server.pageUrl('main'),
    frame: { x, y, width: bounds.width, height: bounds.height },
    titleBarStyle: 'hidden',
    hidden,
  })
  win.webview.setPageZoom(TEXT_SIZE_ZOOM[textSize()])
  if (!hidden && bounds.maximized) win.maximize()

  let saveTimer: ReturnType<typeof setTimeout> | null = null
  const saveState = (): void => {
    saveTimer = null
    if (win !== mainWindow || win.isMinimized()) return
    const maximized = win.isMaximized()
    // A maximized window keeps the size it had before, so restoring it lands there.
    const frame = maximized ? config.get().window : win.getFrame()
    if (!frame) return
    const width = Math.max(Math.round(frame.width), WINDOW_MIN.width)
    const height = Math.max(Math.round(frame.height), WINDOW_MIN.height)
    config.update((c) => {
      c.window = { x: Math.round(frame.x), y: Math.round(frame.y), width, height, maximized }
    })
    sendTo('main', 'window:maximized', { maximized })
  }
  const scheduleSave = (): void => {
    if (saveTimer) clearTimeout(saveTimer)
    saveTimer = setTimeout(saveState, 400)
  }
  win.on('resize', scheduleSave)
  win.on('move', scheduleSave)
  win.on('close', () => {
    if (mainWindow !== win) return
    mainWindow = null
    // Closed from outside (Alt+F4, the taskbar): the page flushed on pagehide.
    if (!quitting && !keepInTray()) quit()
  })
  return win
}

function keepInTray(): boolean {
  return !env.e2e && (sprawl?.settings.get('keepInTray') ?? false) && tray !== null
}

function focusMain(): void {
  if (!mainWindow) mainWindow = createMainWindow(false)
  const win = mainWindow
  if (win.isMinimized()) win.unminimize()
  if (!win.isVisible()) win.show()
  win.focus()
}

/** Asks `window`'s page to save, then runs `then` (or after the timeout). */
function afterSave(window: WindowKind, then: () => void): void {
  let done = false
  const finish = (): void => {
    if (done) return
    done = true
    closeWaiters.delete(window)
    then()
  }
  closeWaiters.set(window, finish)
  setTimeout(finish, CLOSE_TIMEOUT_MS)
  sendTo(window, 'app:before-close', undefined)
}

function windowControl(action: WindowAction): void {
  const win = mainWindow
  if (!win) return
  if (action === 'minimize') win.minimize()
  else if (action === 'toggle-maximize') {
    if (win.isMaximized()) win.unmaximize()
    else win.maximize()
    sendTo('main', 'window:maximized', { maximized: win.isMaximized() })
  } else if (keepInTray()) win.hide()
  else afterSave('main', quit)
}

// quick capture -------------------------------------------------------------------------------

function captureSize(): { width: number; height: number } {
  const size = textSize()
  const css = Math.min(CAPTURE_WINDOW.maxHeight, Math.max(CAPTURE_WINDOW.minHeight, captureHeight))
  return { width: toWindowPx(CAPTURE_WINDOW.width, size), height: toWindowPx(css, size) }
}

function ensureCapture(): BrowserWindow {
  if (captureWindow) return captureWindow
  const { width, height } = captureSize()
  const win = new BrowserWindow({
    title: 'Sprawl quick capture',
    url: sprawl!.server.pageUrl('capture'),
    frame: { x: 0, y: 0, width, height },
    titleBarStyle: 'hidden',
    transparent: true,
    hidden: true,
    activate: false,
  })
  win.setAlwaysOnTop(true)
  win.webview.setPageZoom(TEXT_SIZE_ZOOM[textSize()])
  if (!env.e2e) win.on('blur', () => hideCapture())
  win.on('close', () => {
    if (captureWindow === win) captureWindow = null
  })
  captureWindow = win
  return win
}

function placeCapture(win: BrowserWindow): void {
  const cursor = Screen.getCursorScreenPoint()
  const display =
    Screen.getAllDisplays().find(
      (d) =>
        cursor.x >= d.bounds.x &&
        cursor.x < d.bounds.x + d.bounds.width &&
        cursor.y >= d.bounds.y &&
        cursor.y < d.bounds.y + d.bounds.height,
    ) ?? Screen.getPrimaryDisplay()
  const area = display.workArea
  const { width, height } = captureSize()
  const x = Math.round(area.x + (area.width - width) / 2)
  const y = Math.round(area.y + area.height * CAPTURE_WINDOW.top)
  win.setFrame(x, y, width, height)
}

function showCapture(): void {
  const win = ensureCapture()
  sendTo('capture', 'capture:show', { mode: sprawl!.settings.get('captureDefaultMode') })
  placeCapture(win)
  win.show()
  win.focus()
}

function hideCapture(): void {
  if (captureWindow?.isVisible()) captureWindow.hide()
}

function setCaptureHeight(px: number): void {
  captureHeight = px
  const win = captureWindow
  if (!win) return
  const frame = win.getFrame()
  const { height } = captureSize()
  if (frame.height !== height) win.setFrame(frame.x, frame.y, frame.width, height)
}

function applyTextSize(size: TextSize): void {
  mainWindow?.webview.setPageZoom(TEXT_SIZE_ZOOM[size])
  const win = captureWindow
  if (!win) return
  win.webview.setPageZoom(TEXT_SIZE_ZOOM[size])
  const frame = win.getFrame()
  const { width, height } = captureSize()
  win.setFrame(Math.round(frame.x + (frame.width - width) / 2), frame.y, width, height)
}

// tray and shortcut ---------------------------------------------------------------------------

function renderTray(state: TrayState): void {
  if (!tray) return
  tray.setTitle(state.overdue > 0 ? `Sprawl · ${state.overdue} overdue` : 'Sprawl')
  tray.setMenu([
    { type: 'normal', label: 'Open Sprawl', action: 'open' },
    {
      type: 'normal',
      label: state.shortcut ? `Quick capture  (${state.shortcut})` : 'Quick capture',
      action: 'capture',
    },
    { type: 'divider' },
    {
      type: 'normal',
      label: state.paused ? 'Resume notifications' : 'Pause notifications for 1 hour',
      action: 'pause',
    },
    { type: 'divider' },
    { type: 'normal', label: 'Quit Sprawl', action: 'quit' },
  ])
}

function createTray(): void {
  if (env.e2e) return
  tray = new Tray({ title: 'Sprawl', image: iconPath('tray.ico') ?? '', template: false })
  tray.on('tray-clicked', (event) => {
    const action = (event as { data?: { action?: string } }).data?.action ?? ''
    if (action === 'capture') showCapture()
    else if (action === 'pause') sprawl?.togglePause()
    else if (action === 'quit') quit()
    else focusMain()
  })
}

function registerShortcut(accel: string): boolean {
  try {
    return GlobalShortcut.register(accel, showCapture)
  } catch {
    return false
  }
}

function unregisterShortcut(accel: string): void {
  if (GlobalShortcut.isRegistered(accel)) GlobalShortcut.unregister(accel)
}

/** The capture shortcut; when the new one is taken, the old one stays. */
function setShortcut(accel: string): boolean {
  if (env.e2e) {
    shortcut = accel
    return true
  }
  if (accel === shortcut && !shortcutPaused) return true
  const previous = shortcut
  if (previous && !shortcutPaused) unregisterShortcut(previous)
  shortcutPaused = false
  if (registerShortcut(accel)) {
    shortcut = accel
    return true
  }
  if (previous) registerShortcut(previous)
  return false
}

function pauseShortcut(paused: boolean): void {
  if (env.e2e || paused === shortcutPaused) return
  shortcutPaused = paused
  if (!shortcut) return
  if (paused) unregisterShortcut(shortcut)
  else registerShortcut(shortcut)
}

// start ---------------------------------------------------------------------------------------

let releaseInstance = (): void => {}

function quit(): void {
  if (quitting) return
  quitting = true
  if (!env.e2e) GlobalShortcut.unregisterAll()
  tray?.remove()
  sprawl?.shutdown()
  releaseInstance()
  Utils.quit()
}

const host: Host = {
  notifier: new WindowsNotifier(APP_USER_MODEL_ID),
  notificationStatus: () => notificationStatus(APP_USER_MODEL_ID),
  openNotificationSettings: async () => void Utils.openExternal('ms-settings:notifications'),
  openExternal: async (url) => void Utils.openExternal(url),
  openPath: (path, how) => {
    if (how === 'reveal') Utils.showItemInFolder(path)
    else Utils.openPath(path)
  },
  pickFolder: async (_title, defaultPath) => {
    const picked = await Utils.openFileDialog({
      startingFolder: defaultPath ?? homedir(),
      canChooseFiles: false,
      canChooseDirectory: true,
      allowsMultipleSelection: false,
    })
    return picked.find((p) => p.trim() !== '') ?? null
  },
  pickFile: async (_title, filters) => {
    const extensions = filters.flatMap((f) => f.extensions).filter((e) => e !== '*')
    const picked = await Utils.openFileDialog({
      startingFolder: homedir(),
      allowedFileTypes: extensions.length > 0 ? extensions.join(',') : '*',
      canChooseFiles: true,
      canChooseDirectory: false,
      allowsMultipleSelection: false,
    })
    return picked.find((p) => p.trim() !== '') ?? null
  },
  mainContentSize: () => (mainWindow ? mainWindow.getSize() : null),
  windowControl,
  readyToClose: (window) => closeWaiters.get(window)?.(),
  focusMain,
  applyTextSize,
  showCapture,
  hideCapture,
  setCaptureHeight,
  setShortcut,
  pauseShortcut,
  updateTray: renderTray,
  setOpenAtLogin: (open) => {
    if (!env.e2e) setOpenAtLogin(open, launcher)
  },
}

if (!env.e2e) {
  registerAppId(APP_USER_MODEL_ID, 'Sprawl', iconPath('icon.ico'))
  if (process.env['SPRAWL_NO_PROTOCOL'] !== '1') registerProtocol(launcher)
}

sprawl = startSprawl({
  host,
  userData,
  documentsDir: join(homedir(), 'Documents'),
  envVault: env.vault,
  rendererDir,
  instance: {
    token: instanceToken,
    onArgv: (argv) => {
      focusMain()
      sprawl?.routeArgv(argv)
    },
  },
})
releaseInstance = claimInstance(userData, sprawl.server.origin, instanceToken)

createTray()
renderTray(sprawl.trayState())
/** Started at login: stay in the tray until opened (only where there is a tray). */
const hidden = process.argv.includes('--hidden') && tray !== null
mainWindow = createMainWindow(hidden)
sprawl.routeArgv(process.argv)
// Created after the main window, so it never slows the first paint.
setTimeout(() => ensureCapture(), 1500)
