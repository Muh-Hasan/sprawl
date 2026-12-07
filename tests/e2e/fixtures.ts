import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import {
  _electron as electron,
  expect,
  test as base,
  type ElectronApplication,
  type Page,
} from '@playwright/test'
import { KNOWN_WARNINGS } from './known-warnings'

export const MAIN_ENTRY = resolve(__dirname, '../../out/main/index.js')

/**
 * GitHub's Windows runners have a 1024x768 display, smaller than the default 1440x900 window,
 * so Windows clamps the window and size-dependent specs fail. At half scale that display is
 * 2048x1536 DIPs. Specs measure in DIPs, so nothing else changes.
 */
const CI_ARGS = process.env['CI'] ? ['--force-device-scale-factor=0.5'] : []

export interface TestDirs {
  /** The temp folder holding both; anything else a test creates should go in here too. */
  root: string
  /** The vault folder (SPRAWL_VAULT). */
  vault: string
  /** Electron's userData folder (SPRAWL_USER_DATA): config.json, single-instance lock. */
  userData: string
}

export interface LaunchOptions {
  /** Pass `false` to leave SPRAWL_VAULT unset, so onboarding runs (vault.spec.ts). */
  useVault?: boolean
  env?: Record<string, string>
}

/** The environment the app is launched with: this process's env plus the SPRAWL_ variables. */
export function appEnv(
  dirs: TestDirs,
  { useVault = true, env = {} }: LaunchOptions = {},
): Record<string, string> {
  const childEnv: Record<string, string> = {}
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined && !key.startsWith('SPRAWL_')) childEnv[key] = value
  }
  // ELECTRON_RUN_AS_NODE would turn the app into a plain Node process.
  delete childEnv['ELECTRON_RUN_AS_NODE']
  return {
    ...childEnv,
    SPRAWL_E2E: '1',
    SPRAWL_USER_DATA: dirs.userData,
    ...(useVault ? { SPRAWL_VAULT: dirs.vault } : {}),
    ...env,
  }
}

/**
 * Launches the built app against the given temp dirs. Exported so specs can relaunch
 * the same vault (persistence tests) after closing the first instance.
 */
export async function launchApp(
  dirs: TestDirs,
  options: LaunchOptions = {},
): Promise<ElectronApplication> {
  return electron.launch({ args: [MAIN_ENTRY, ...CI_ARGS], env: appEnv(dirs, options) })
}

/**
 * Launches the app again on the same dirs (after the first instance closed), runs `fn`, and
 * always closes it, so a failed assertion can't leave SQLite files locked for the teardown.
 */
export async function relaunch(
  dirs: TestDirs,
  consoleProblems: string[],
  fn: (app: ElectronApplication, page: Page) => Promise<void>,
  options: LaunchOptions = {},
): Promise<void> {
  const app = await launchApp(dirs, options)
  try {
    const page = await app.firstWindow()
    watchConsole(page, consoleProblems)
    await page.waitForLoadState('domcontentloaded')
    await fn(app, page)
  } finally {
    await app.close()
  }
}

/**
 * Closes the main window the way a user does (the title-bar X), which fires its `close` event
 * and the save handshake, and waits for the app to quit. Playwright's `app.close()` would skip
 * the close-time save.
 */
export async function closeLikeAUser(app: ElectronApplication): Promise<void> {
  const quit = app.waitForEvent('close')
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()
      .find((w) => w.getTitle() !== 'Sprawl quick capture')
      ?.close(),
  )
  await quit
}

/**
 * The font families Chromium actually rendered the element's text with (DevTools' "Rendered
 * Fonts"), via the CDP. Proves a face is used, not just declared. Chromium reports the face's
 * full name, so a family comes back as e.g. "Geist Thin" (a variable font's default
 * instance name; the weight axis still applies) or "Sora SemiBold". Returns the family part.
 */
export async function renderedFonts(page: Page, selector: string): Promise<string[]> {
  const cdp = await page.context().newCDPSession(page)
  try {
    await cdp.send('DOM.enable')
    await cdp.send('CSS.enable')
    const { root } = await cdp.send('DOM.getDocument', { depth: -1 })
    const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector })
    const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId })
    return fonts.map((f) => f.familyName.replace(/ (Thin|SemiBold|Regular)$/, ''))
  } finally {
    await cdp.detach()
  }
}

/** Makes the native save dialog answer `path` without showing a dialog. */
export async function stubSaveDialog(app: ElectronApplication, path: string): Promise<void> {
  await app.evaluate(({ dialog }, picked) => {
    Object.assign(dialog, { showSaveDialog: async () => ({ canceled: false, filePath: picked }) })
  }, path)
}

/** Makes the native folder picker answer `path` without showing a dialog. */
export async function stubFolderPicker(app: ElectronApplication, path: string): Promise<void> {
  await app.evaluate(({ dialog }, picked) => {
    Object.assign(dialog, {
      showOpenDialog: async () => ({ canceled: false, filePaths: [picked] }),
    })
  }, path)
}

/**
 * Fixes main's injectable clock at `ms` (ARCHITECTURE §10.3), and waits until the window has
 * heard, so "today" in the renderer matches main's.
 */
export async function setNow(app: ElectronApplication, page: Page, ms: number): Promise<void> {
  await app.evaluate((_electron, t) => {
    const hooks = (globalThis as { __sprawlTest?: { setNow(ms: number | null): void } })
      .__sprawlTest
    if (!hooks) throw new Error('The E2E test hooks are not registered')
    hooks.setNow(t)
  }, ms)
  await expect(page.locator('html')).toHaveAttribute('data-fixed-now', String(ms))
}

export interface RecordedToast {
  title: string
  body: string
  link: string
  silent?: boolean
}

interface Hooks {
  notifications(): RecordedToast[]
  triggerCapture(): void
  openLink(url: string): void
  checkReminders(): void
  captureVisible(): boolean
  trayState(): { shortcut: string | null; paused: boolean; overdue: number }
  openedFiles(): { id: string; how: 'open' | 'reveal' }[]
  openedUrls(): string[]
  revealed(): string[]
  setPages(pages: Record<string, { html: string; contentType?: string }>): void
  fetchedPages(): string[]
  dailyBackup(): Promise<string | null>
}

/** Calls one of main's E2E test hooks (ARCHITECTURE §10.3). */
async function hook<K extends keyof Hooks>(
  app: ElectronApplication,
  name: K,
  ...args: Parameters<Hooks[K]>
): Promise<ReturnType<Hooks[K]>> {
  return app.evaluate(
    (_electron, [n, a]) => {
      const hooks = (globalThis as { __sprawlTest?: Record<string, (...x: unknown[]) => unknown> })
        .__sprawlTest
      if (!hooks) throw new Error('The E2E test hooks are not registered')
      return hooks[n]!(...a)
    },
    [name, args] as [string, unknown[]],
  ) as Promise<ReturnType<Hooks[K]>>
}

/** The toasts main would have shown so far (E2E mode records instead of showing). */
export const notifications = (app: ElectronApplication): Promise<RecordedToast[]> =>
  hook(app, 'notifications')

/** Routes a `sprawl://` link as if a toast was clicked. */
export const openLink = (app: ElectronApplication, url: string): Promise<void> =>
  hook(app, 'openLink', url)

export const captureVisible = (app: ElectronApplication): Promise<boolean> =>
  hook(app, 'captureVisible')

export const trayState = (app: ElectronApplication) => hook(app, 'trayState')

/** The attachments main was asked to open (E2E mode records instead of opening). */
export const openedFiles = (app: ElectronApplication) => hook(app, 'openedFiles')

/** The links main was asked to open in the browser (E2E mode records instead of opening). */
export const openedUrls = (app: ElectronApplication) => hook(app, 'openedUrls')

/** The exports main was asked to show in Explorer (E2E mode records instead). */
export const revealed = (app: ElectronApplication) => hook(app, 'revealed')

/**
 * The pages link previews see, by URL, as HTML (E2E never reaches the web: any other URL can't
 * be reached).
 */
export const setPages = (app: ElectronApplication, pages: Record<string, string>) =>
  hook(
    app,
    'setPages',
    Object.fromEntries(Object.entries(pages).map(([url, html]) => [url, { html }])),
  )

/** The URLs link previews fetched, in order. */
export const fetchedPages = (app: ElectronApplication) => hook(app, 'fetchedPages')

/** Runs main's daily backup check now (E2E never starts its timer); resolves to the new zip. */
export const dailyBackup = (app: ElectronApplication) => hook(app, 'dailyBackup')

/**
 * Opens quick capture as the global shortcut would, and returns its page (the app's second
 * window), watched for console problems like the main one.
 */
export async function openCapture(app: ElectronApplication, problems: string[]): Promise<Page> {
  await hook(app, 'triggerCapture')
  await expect.poll(() => captureVisible(app)).toBe(true)
  const page = app.windows().find((w) => w.url().endsWith('capture.html'))
  if (!page) throw new Error('The capture window has no page')
  if (!watched.has(page)) {
    watched.add(page)
    watchConsole(page, problems)
  }
  return page
}
const watched = new WeakSet<Page>()

/** Records console errors/warnings and uncaught page errors that aren't on the allow list. */
export function watchConsole(page: Page, problems: string[]): void {
  page.on('console', (msg) => {
    const type = msg.type()
    if (type !== 'error' && type !== 'warning') return
    const text = msg.text()
    if (KNOWN_WARNINGS.some((re) => re.test(text))) return
    problems.push(`[console.${type}] ${text}`)
  })
  page.on('pageerror', (err) => problems.push(`[pageerror] ${err.message}`))
}

interface Fixtures {
  dirs: TestDirs
  appLaunch: LaunchOptions
  app: ElectronApplication
  window: Page
  consoleProblems: string[]
}

export const test = base.extend<Fixtures>({
  dirs: async ({}, use) => {
    const root = await mkdtemp(join(tmpdir(), 'sprawl-e2e-'))
    const dirs = { root, vault: join(root, 'vault'), userData: join(root, 'userData') }
    await use(dirs)
    // Windows can briefly keep SQLite files locked after the app exits.
    await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
  },

  appLaunch: [{}, { option: true }],

  consoleProblems: async ({}, use) => {
    const problems: string[] = []
    await use(problems)
    expect(problems, 'console errors or warnings during the test').toEqual([])
  },

  app: async ({ dirs, appLaunch }, use) => {
    const app = await launchApp(dirs, appLaunch)
    await use(app)
    await app.close()
  },

  window: async ({ app, consoleProblems }, use) => {
    const page = await app.firstWindow()
    watchConsole(page, consoleProblems)
    await page.waitForLoadState('domcontentloaded')
    await use(page)
  },
})

export { expect }
