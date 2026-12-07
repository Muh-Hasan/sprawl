import { readFile, stat } from 'node:fs/promises'
import { extname } from 'node:path'
import { BrowserWindow, dialog, ipcMain, type IpcMainInvokeEvent } from 'electron'
import { z } from 'zod'
import { IPC, type MainEventName, type MainEvents, type NotificationStatus } from '@shared/api'
import { MAX_ATTACHMENT_BYTES } from '@shared/attachments'
import {
  canvasApplyInput,
  captureHeightInput,
  captureSubmitInput,
  drawingIdInput,
  drawingsCreateInput,
  drawingsPlaceInput,
  drawingsRenameInput,
  drawingsSaveInput,
  filesImportBufferInput,
  filesLocateInput,
  linkPreviewInput,
  linksAddInput,
  linksReorderInput,
  linksUpdateInput,
  logAddManualInput,
  logDayInput,
  logMonthInput,
  logUpdateInput,
  noteIdInput,
  notesCreateInput,
  notesCountsInput,
  notesListInput,
  notesPlaceInput,
  notesSetDoneInput,
  notesSetPinnedInput,
  notesUpdateInput,
  openExternalInput,
  openVaultInput,
  pauseNotificationsInput,
  refsLookupInput,
  refsTargetsInput,
  searchQueryInput,
  setShortcutInput,
  settingsGetInput,
  settingsSetInput,
  shortcutPausedInput,
  type SettingKey,
  type Settings,
} from '@shared/schemas'
import type { CaptureService } from '../services/capture'
import type { CanvasService } from '../services/canvas'
import type { DrawingsService } from '../services/drawings'
import type { RefsService } from '../services/refs'
import type { SearchService } from '../services/search'
import type { FilesService } from '../services/files'
import type { LinkPreviewService } from '../services/linkPreview'
import type { LogService } from '../services/log'
import type { NotesService } from '../services/notes'
import type { SettingsService } from '../services/settings'
import type { VaultService } from '../services/vault'
import { parseInput } from './validate'

/** Only our own windows may call main (not, say, a frame that navigated somewhere else). */
function assertTrustedSender(event: IpcMainInvokeEvent): void {
  if (!BrowserWindow.fromWebContents(event.sender)) throw new Error('Untrusted IPC sender')
}

export function handle<S extends z.ZodType>(
  channel: string,
  schema: S,
  fn: (input: z.infer<S>, event: IpcMainInvokeEvent) => unknown,
): void {
  ipcMain.handle(channel, (event, input: unknown) => {
    assertTrustedSender(event)
    return fn(parseInput(channel, schema, input), event)
  })
}

export const noInput = z.undefined()

/** Sends a main event to every window. */
export function broadcast<E extends MainEventName>(event: E, payload: MainEvents[E]): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send(event, payload)
  }
}

export interface IpcDeps {
  vault: VaultService
  settings: SettingsService
  notes: NotesService
  canvas: CanvasService
  log: LogService
  drawings: DrawingsService
  refs: RefsService
  search: SearchService
  files: FilesService
  previews: LinkPreviewService
  /** The renderer of `sender`'s window has saved everything (the close handshake). */
  onReadyToClose: (sender: Electron.WebContents) => void
  /** Opens an allowed (http, https, mailto) URL in the browser; E2E records it instead. */
  openExternal: (url: string) => Promise<void>
  capture: CaptureService
  /** The quick-capture window's contents (its calls are only taken from there). */
  isCaptureWindow: (sender: Electron.WebContents) => boolean
  hideCapture: () => void
  setCaptureHeight: (px: number) => void
  system: SystemControl
  /** The world point at the middle of the last canvas view (where placed notes go). */
  viewCenter: () => { x: number; y: number }
  /** After every write to notes or the canvas: re-check reminders, refresh the tray. */
  afterWrite: () => void
}

/** Notifications, the capture shortcut and pausing (ARCHITECTURE §5, `system`). */
export interface SystemControl {
  testNotification(): void
  notificationStatus(): Promise<NotificationStatus>
  openNotificationSettings(): Promise<void>
  setShortcut(accel: string): { ok: boolean; conflict?: boolean }
  pauseShortcut(paused: boolean): void
  pauseNotifications(minutes: number): void
}

/** Registers one handler per API method (ARCHITECTURE §5). */
export function registerIpc({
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
  onReadyToClose,
  openExternal,
  capture,
  isCaptureWindow,
  hideCapture,
  setCaptureHeight,
  system,
  viewCenter,
  afterWrite,
}: IpcDeps): void {
  /** A handler that writes: reminders and the tray follow once it's done. */
  const write = <S extends z.ZodType>(
    channel: string,
    schema: S,
    fn: (input: z.infer<S>, event: IpcMainInvokeEvent) => unknown,
  ): void =>
    handle(channel, schema, (input, event) => {
      const result = fn(input, event)
      afterWrite()
      return result
    })

  /** A handler only the quick-capture window may call. */
  const captureOnly = <S extends z.ZodType>(
    channel: string,
    schema: S,
    fn: (input: z.infer<S>) => unknown,
  ): void =>
    handle(channel, schema, (input, event) => {
      if (!isCaptureWindow(event.sender)) throw new Error(`${channel} is for the capture window`)
      return fn(input)
    })

  // app ----------------------------------------------------------------------------------
  handle(IPC.app.getVaultInfo, noInput, () => vault.info())

  handle(IPC.app.pickVaultFolder, noInput, async (_input, event) => {
    const parent = BrowserWindow.fromWebContents(event.sender)
    const options: Electron.OpenDialogOptions = {
      title: 'Choose a folder for your Sprawl vault',
      defaultPath: vault.info().path ?? vault.info().failed?.path ?? vault.defaultPath,
      properties: ['openDirectory', 'createDirectory'],
    }
    const result = parent
      ? await dialog.showOpenDialog(parent, options)
      : await dialog.showOpenDialog(options)
    return result.canceled ? null : (result.filePaths[0] ?? null)
  })

  handle(IPC.app.openVault, openVaultInput, (path) => {
    const info = vault.open(path)
    broadcast('vault:changed', info)
    return info
  })

  handle(IPC.app.openExternal, openExternalInput, (url) => openExternal(url))

  handle(IPC.app.readyToClose, noInput, (_input, event) => onReadyToClose(event.sender))

  // settings -----------------------------------------------------------------------------
  handle(IPC.settings.getAll, noInput, () => settings.getAll())
  handle(IPC.settings.get, settingsGetInput, (key) => settings.get(key))
  handle(IPC.settings.set, settingsSetInput, ({ key, value }) =>
    settings.set(key as SettingKey, value as Settings[SettingKey]),
  )

  // notes --------------------------------------------------------------------------------
  handle(IPC.notes.list, notesListInput, (query) => notes.list(query))
  handle(IPC.notes.listCounts, notesCountsInput, (query) => notes.listCounts(query))
  handle(IPC.notes.overdueCount, noInput, () => notes.overdueCount())
  handle(IPC.notes.pinned, noInput, () => notes.pinned())
  write(IPC.notes.placeOnCanvas, notesPlaceInput, ({ id, at }) =>
    canvas.placeNote(id, at ?? viewCenter()),
  )
  handle(IPC.notes.get, noteIdInput, (id) => notes.get(id))
  write(IPC.notes.create, notesCreateInput, (note) => notes.create(note))
  write(IPC.notes.update, notesUpdateInput, ({ id, patch }) => notes.update(id, patch))
  write(IPC.notes.duplicate, noteIdInput, (id) => notes.duplicate(id))
  write(IPC.notes.setDone, notesSetDoneInput, ({ id, done }) => notes.setDone(id, done))
  handle(IPC.notes.setPinned, notesSetPinnedInput, ({ id, pinned }) => notes.setPinned(id, pinned))
  write(IPC.notes.remove, noteIdInput, (id) => notes.remove(id))
  write(IPC.notes.restore, noteIdInput, (id) => notes.restore(id))
  handle(IPC.notes.backlinks, noteIdInput, (id) => notes.backlinks(id))
  handle(IPC.notes.links.add, linksAddInput, ({ noteId, url, label }) =>
    notes.addLink(noteId, url, label),
  )
  handle(IPC.notes.links.update, linksUpdateInput, ({ id, patch }) => notes.updateLink(id, patch))
  handle(IPC.notes.links.remove, noteIdInput, (id) => notes.removeLink(id))
  handle(IPC.notes.links.reorder, linksReorderInput, ({ noteId, ids }) =>
    notes.reorderLinks(noteId, ids),
  )

  // canvas -------------------------------------------------------------------------------
  handle(IPC.canvas.load, noInput, () => canvas.load())
  write(IPC.canvas.apply, canvasApplyInput, (ops) => canvas.apply(ops))

  // daily log ----------------------------------------------------------------------------
  handle(IPC.log.day, logDayInput, (day) => log.day(day))
  handle(IPC.log.addManual, logAddManualInput, ({ day, text, at }) =>
    log.addManual(day, text.trim(), at),
  )
  handle(IPC.log.update, logUpdateInput, ({ id, patch }) =>
    log.update(id, patch.text === undefined ? patch : { ...patch, text: patch.text.trim() }),
  )
  handle(IPC.log.remove, noteIdInput, (id) => log.remove(id))
  handle(IPC.log.daysWithEntries, logMonthInput, (month) => log.daysWithEntries(month))
  handle(IPC.log.carriedOver, logDayInput, (day) => log.carriedOver(day))
  handle(IPC.log.streak, logDayInput, (day) => log.streak(day))

  // drawings -----------------------------------------------------------------------------
  handle(IPC.drawings.list, noInput, () => drawings.list())
  handle(IPC.drawings.get, drawingIdInput, (id) => drawings.get(id))
  handle(IPC.drawings.create, drawingsCreateInput, (title) => drawings.create(title))
  handle(IPC.drawings.duplicate, drawingIdInput, (id) => drawings.duplicate(id))
  handle(IPC.drawings.placeOnCanvas, drawingsPlaceInput, ({ id, at }) =>
    canvas.placeDrawing(id, at ?? viewCenter()),
  )
  handle(IPC.drawings.save, drawingsSaveInput, ({ id, scene, thumb }) =>
    drawings.save(id, scene, thumb),
  )
  handle(IPC.drawings.rename, drawingsRenameInput, ({ id, title }) => drawings.rename(id, title))
  handle(IPC.drawings.remove, drawingIdInput, (id) => drawings.remove(id))
  handle(IPC.drawings.restore, drawingIdInput, (id) => drawings.restore(id))

  // refs ---------------------------------------------------------------------------------
  handle(IPC.refs.targets, refsTargetsInput, ({ term, exclude }) => refs.targets(term, exclude))
  handle(IPC.refs.lookup, refsLookupInput, (targets) => refs.lookup(targets))

  // search -------------------------------------------------------------------------------
  handle(IPC.search.query, searchQueryInput, ({ q, limit }) => search.query(q, limit))

  // link previews ----------------------------------------------------------------------
  handle(IPC.links.preview, linkPreviewInput, (url) => previews.preview(url))

  // files --------------------------------------------------------------------------------
  handle(IPC.files.importFromBuffer, filesImportBufferInput, ({ name, mime, data }) =>
    files.importFromBuffer(name, mime, data),
  )
  // The user picks the file in a native dialog, so main reads a path only they chose.
  handle(IPC.files.locate, filesLocateInput, async (id, event) => {
    const attachment = files.get(id)
    if (!attachment) return null
    const parent = BrowserWindow.fromWebContents(event.sender)
    const ext = extname(attachment.origName).slice(1)
    const options: Electron.OpenDialogOptions = {
      title: `Locate ${attachment.origName}`,
      properties: ['openFile'],
      filters: ext
        ? [
            { name: ext.toUpperCase(), extensions: [ext] },
            { name: 'All files', extensions: ['*'] },
          ]
        : [],
    }
    const result = parent
      ? await dialog.showOpenDialog(parent, options)
      : await dialog.showOpenDialog(options)
    const path = result.canceled ? undefined : result.filePaths[0]
    if (!path) return null
    const { size } = await stat(path)
    if (size > MAX_ATTACHMENT_BYTES) throw new Error('Files can be up to 100 MB')
    return files.replace(id, new Uint8Array(await readFile(path)))
  })

  // quick capture ------------------------------------------------------------------------
  captureOnly(IPC.capture.submit, captureSubmitInput, ({ mode, text }) => {
    const result = capture.submit(mode, text)
    afterWrite()
    broadcast('data:changed', undefined)
    return result
  })
  captureOnly(IPC.capture.hide, noInput, () => hideCapture())
  captureOnly(IPC.capture.setHeight, captureHeightInput, (px) => setCaptureHeight(px))

  // system -------------------------------------------------------------------------------
  handle(IPC.system.testNotification, noInput, () => system.testNotification())
  handle(IPC.system.notificationStatus, noInput, () => system.notificationStatus())
  handle(IPC.system.openNotificationSettings, noInput, () => system.openNotificationSettings())
  handle(IPC.system.setShortcut, setShortcutInput, (accel) => system.setShortcut(accel))
  handle(IPC.system.pauseShortcut, shortcutPausedInput, (paused) => system.pauseShortcut(paused))
  handle(IPC.system.pauseNotifications, pauseNotificationsInput, (minutes) =>
    system.pauseNotifications(minutes),
  )
}
