import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import { IPC, MAIN_EVENTS, type SprawlAPI } from '@shared/api'

/**
 * The typed bridge (ARCHITECTURE §5). The renderer only ever sees `window.sprawl`; every
 * input is validated again in main, so nothing here is trusted.
 */
const api: SprawlAPI = {
  app: {
    getVaultInfo: () => ipcRenderer.invoke(IPC.app.getVaultInfo),
    pickVaultFolder: () => ipcRenderer.invoke(IPC.app.pickVaultFolder),
    openVault: (path) => ipcRenderer.invoke(IPC.app.openVault, path),
    openExternal: (url) => ipcRenderer.invoke(IPC.app.openExternal, url),
    readyToClose: () => ipcRenderer.invoke(IPC.app.readyToClose),
  },
  settings: {
    getAll: () => ipcRenderer.invoke(IPC.settings.getAll),
    get: (key) => ipcRenderer.invoke(IPC.settings.get, key),
    set: (key, value) => ipcRenderer.invoke(IPC.settings.set, { key, value }),
  },
  notes: {
    list: (query) => ipcRenderer.invoke(IPC.notes.list, query),
    listCounts: (query) => ipcRenderer.invoke(IPC.notes.listCounts, query),
    overdueCount: () => ipcRenderer.invoke(IPC.notes.overdueCount),
    pinned: () => ipcRenderer.invoke(IPC.notes.pinned),
    placeOnCanvas: (id, at) => ipcRenderer.invoke(IPC.notes.placeOnCanvas, { id, at }),
    get: (id) => ipcRenderer.invoke(IPC.notes.get, id),
    create: (note) => ipcRenderer.invoke(IPC.notes.create, note),
    update: (id, patch) => ipcRenderer.invoke(IPC.notes.update, { id, patch }),
    duplicate: (id) => ipcRenderer.invoke(IPC.notes.duplicate, id),
    setDone: (id, done) => ipcRenderer.invoke(IPC.notes.setDone, { id, done }),
    setPinned: (id, pinned) => ipcRenderer.invoke(IPC.notes.setPinned, { id, pinned }),
    remove: (id) => ipcRenderer.invoke(IPC.notes.remove, id),
    restore: (id) => ipcRenderer.invoke(IPC.notes.restore, id),
    backlinks: (id) => ipcRenderer.invoke(IPC.notes.backlinks, id),
    links: {
      add: (noteId, url, label) => ipcRenderer.invoke(IPC.notes.links.add, { noteId, url, label }),
      update: (id, patch) => ipcRenderer.invoke(IPC.notes.links.update, { id, patch }),
      remove: (id) => ipcRenderer.invoke(IPC.notes.links.remove, id),
      reorder: (noteId, ids) => ipcRenderer.invoke(IPC.notes.links.reorder, { noteId, ids }),
    },
  },
  canvas: {
    load: () => ipcRenderer.invoke(IPC.canvas.load),
    apply: (ops) => ipcRenderer.invoke(IPC.canvas.apply, ops),
  },
  log: {
    day: (day) => ipcRenderer.invoke(IPC.log.day, day),
    addManual: (day, text, at) => ipcRenderer.invoke(IPC.log.addManual, { day, text, at }),
    update: (id, patch) => ipcRenderer.invoke(IPC.log.update, { id, patch }),
    remove: (id) => ipcRenderer.invoke(IPC.log.remove, id),
    daysWithEntries: (month) => ipcRenderer.invoke(IPC.log.daysWithEntries, month),
    carriedOver: (day) => ipcRenderer.invoke(IPC.log.carriedOver, day),
    streak: (day) => ipcRenderer.invoke(IPC.log.streak, day),
  },
  drawings: {
    list: () => ipcRenderer.invoke(IPC.drawings.list),
    get: (id) => ipcRenderer.invoke(IPC.drawings.get, id),
    create: (title) => ipcRenderer.invoke(IPC.drawings.create, title),
    duplicate: (id) => ipcRenderer.invoke(IPC.drawings.duplicate, id),
    placeOnCanvas: (id, at) => ipcRenderer.invoke(IPC.drawings.placeOnCanvas, { id, at }),
    save: (id, scene, thumb) => ipcRenderer.invoke(IPC.drawings.save, { id, scene, thumb }),
    rename: (id, title) => ipcRenderer.invoke(IPC.drawings.rename, { id, title }),
    remove: (id) => ipcRenderer.invoke(IPC.drawings.remove, id),
    restore: (id) => ipcRenderer.invoke(IPC.drawings.restore, id),
  },
  refs: {
    targets: (term, exclude) => ipcRenderer.invoke(IPC.refs.targets, { term, exclude }),
    lookup: (targets) => ipcRenderer.invoke(IPC.refs.lookup, targets),
  },
  search: {
    query: (q, limit) => ipcRenderer.invoke(IPC.search.query, { q, limit }),
  },
  links: {
    preview: (url) => ipcRenderer.invoke(IPC.links.preview, url),
  },
  files: {
    importFromBuffer: (name, mime, data) =>
      ipcRenderer.invoke(IPC.files.importFromBuffer, { name, mime, data }),
    locate: (id) => ipcRenderer.invoke(IPC.files.locate, id),
  },
  capture: {
    submit: (capture) => ipcRenderer.invoke(IPC.capture.submit, capture),
    hide: () => ipcRenderer.invoke(IPC.capture.hide),
    setHeight: (px) => ipcRenderer.invoke(IPC.capture.setHeight, px),
  },
  vault: {
    exportMarkdown: () => ipcRenderer.invoke(IPC.vault.exportMarkdown),
    exportNote: (id) => ipcRenderer.invoke(IPC.vault.exportNote, id),
    backupNow: () => ipcRenderer.invoke(IPC.vault.backupNow),
    reveal: (path) => ipcRenderer.invoke(IPC.vault.reveal, path),
    openBackupFolder: () => ipcRenderer.invoke(IPC.vault.openBackupFolder),
  },
  system: {
    testNotification: () => ipcRenderer.invoke(IPC.system.testNotification),
    notificationStatus: () => ipcRenderer.invoke(IPC.system.notificationStatus),
    openNotificationSettings: () => ipcRenderer.invoke(IPC.system.openNotificationSettings),
    setShortcut: (accel) => ipcRenderer.invoke(IPC.system.setShortcut, accel),
    pauseShortcut: (paused) => ipcRenderer.invoke(IPC.system.pauseShortcut, paused),
    pauseNotifications: (minutes) => ipcRenderer.invoke(IPC.system.pauseNotifications, minutes),
  },
  on: (event, listener) => {
    if (!MAIN_EVENTS.includes(event)) throw new Error(`Unknown event: ${event}`)
    const wrapped = (_e: IpcRendererEvent, payload: unknown): void =>
      listener(payload as Parameters<typeof listener>[0])
    ipcRenderer.on(event, wrapped)
    return () => {
      ipcRenderer.removeListener(event, wrapped)
    }
  },
}

contextBridge.exposeInMainWorld('sprawl', api)
