/**
 * E2E-only hooks (ARCHITECTURE §10.3), registered only with `SPRAWL_E2E=1`. They live on a
 * main-process global that Playwright reaches through `app.evaluate`, not on an IPC channel, so
 * nothing test-only is ever reachable from a renderer.
 */
export interface TestHooks {
  /** Fixes the injectable clock at `ms` (or lets it run again with null), then re-checks reminders. */
  setNow(ms: number | null): void
  /** The toasts that would have been shown, in order. */
  notifications(): { title: string; body: string; link: string; silent?: boolean }[]
  /** Opens the capture window as if the global shortcut was pressed. */
  triggerCapture(): void
  /** Routes a `sprawl://` link as if a toast was clicked. */
  openLink(url: string): void
  /** Runs one reminder check now. */
  checkReminders(): void
  /** What the tray would show (the tray itself is off in E2E). */
  trayState(): { shortcut: string | null; paused: boolean; overdue: number }
  /** True while the capture window is shown. */
  captureVisible(): boolean
  /** The attachments asked to open, in order, and how (E2E never opens them for real). */
  openedFiles(): { id: string; how: 'open' | 'reveal' }[]
  /** The links asked to open in the browser, in order (E2E never opens them for real). */
  openedUrls(): string[]
  /** The exports (folders and single notes) asked to show in Explorer, in order. */
  revealed(): string[]
  /**
   * The pages link previews see, by URL (E2E never reaches the web): a URL that isn't here
   * can't be reached. Replaces the earlier set.
   */
  setPages(pages: Record<string, { html: string; contentType?: string }>): void
  /** The URLs link previews fetched, in order. */
  fetchedPages(): string[]
  /** Runs the daily backup check now; resolves to the zip it made, or null. */
  dailyBackup(): Promise<string | null>
}

declare global {
  var __sprawlTest: TestHooks | undefined
}

export function registerTestHooks(hooks: TestHooks): void {
  globalThis.__sprawlTest = hooks
}
