import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import { IPC, MAIN_EVENTS, type SprawlAPI } from '@shared/api'

/**
 * The typed bridge (ARCHITECTURE §5). The renderer only ever sees `window.sprawl`; every
 * input is validated again in main, so nothing here is trusted.
 */
const api: SprawlAPI = {
  app: {
    getVaultInfo: () => invoke(IPC.app.getVaultInfo),
    pickVaultFolder: () => invoke(IPC.app.pickVaultFolder),
    openVault: (path) => invoke(IPC.app.openVault, path),
    openExternal: (url) => invoke(IPC.app.openExternal, url),
    readyToClose: () => invoke(IPC.app.readyToClose),
    windowControl: (action) => invoke(IPC.app.windowControl, action),
    openAttachment: (id) => invoke(IPC.app.openAttachment, id),
  },
  settings: {
    getAll: () => invoke(IPC.settings.getAll),
    get: (key) => invoke(IPC.settings.get, key),
    set: (key, value) => invoke(IPC.settings.set, { key, value }),
  },
  notes: {
    list: (query) => invoke(IPC.notes.list, query),
    listCounts: (query) => invoke(IPC.notes.listCounts, query),
    overdueCount: () => invoke(IPC.notes.overdueCount),
    pinned: () => invoke(IPC.notes.pinned),
    placeOnCanvas: (id, at) => invoke(IPC.notes.placeOnCanvas, { id, at }),
    get: (id) => invoke(IPC.notes.get, id),
    create: (note) => invoke(IPC.notes.create, note),
    update: (id, patch) => invoke(IPC.notes.update, { id, patch }),
    duplicate: (id) => invoke(IPC.notes.duplicate, id),
    setDone: (id, done) => invoke(IPC.notes.setDone, { id, done }),
    setPinned: (id, pinned) => invoke(IPC.notes.setPinned, { id, pinned }),
    remove: (id) => invoke(IPC.notes.remove, id),
    restore: (id) => invoke(IPC.notes.restore, id),
    backlinks: (id) => invoke(IPC.notes.backlinks, id),
    links: {
      add: (noteId, url, label) => invoke(IPC.notes.links.add, { noteId, url, label }),
      update: (id, patch) => invoke(IPC.notes.links.update, { id, patch }),
      remove: (id) => invoke(IPC.notes.links.remove, id),
      reorder: (noteId, ids) => invoke(IPC.notes.links.reorder, { noteId, ids }),
    },
  },
  canvas: {
    load: () => invoke(IPC.canvas.load),
    apply: (ops) => invoke(IPC.canvas.apply, ops),
  },
  log: {
    day: (day) => invoke(IPC.log.day, day),
    addManual: (day, text, at) => invoke(IPC.log.addManual, { day, text, at }),
    update: (id, patch) => invoke(IPC.log.update, { id, patch }),
    remove: (id) => invoke(IPC.log.remove, id),
    daysWithEntries: (month) => invoke(IPC.log.daysWithEntries, month),
    carriedOver: (day) => invoke(IPC.log.carriedOver, day),
    streak: (day) => invoke(IPC.log.streak, day),
  },
  drawings: {
    list: () => invoke(IPC.drawings.list),
    get: (id) => invoke(IPC.drawings.get, id),
    create: (title) => invoke(IPC.drawings.create, title),
    duplicate: (id) => invoke(IPC.drawings.duplicate, id),
    placeOnCanvas: (id, at) => invoke(IPC.drawings.placeOnCanvas, { id, at }),
    save: (id, scene, thumb) => invoke(IPC.drawings.save, { id, scene, thumb }),
    rename: (id, title) => invoke(IPC.drawings.rename, { id, title }),
    remove: (id) => invoke(IPC.drawings.remove, id),
    restore: (id) => invoke(IPC.drawings.restore, id),
  },
  refs: {
    targets: (term, exclude) => invoke(IPC.refs.targets, { term, exclude }),
    lookup: (targets) => invoke(IPC.refs.lookup, targets),
  },
  files: {
    importFromBuffer: (name, mime, data) =>
      invoke(IPC.files.importFromBuffer, { name, mime, data }),
    locate: (id) => invoke(IPC.files.locate, id),
  },
  capture: {
    submit: (capture) => invoke(IPC.capture.submit, capture),
    hide: () => invoke(IPC.capture.hide),
    setHeight: (px) => invoke(IPC.capture.setHeight, px),
  },
  system: {
    testNotification: () => invoke(IPC.system.testNotification),
    notificationStatus: () => invoke(IPC.system.notificationStatus),
    openNotificationSettings: () => invoke(IPC.system.openNotificationSettings),
    setShortcut: (accel) => invoke(IPC.system.setShortcut, accel),
    pauseShortcut: (paused) => invoke(IPC.system.pauseShortcut, paused),
    pauseNotifications: (minutes) => invoke(IPC.system.pauseNotifications, minutes),
  },
  on: (event, listener) => {
    if (!MAIN_EVENTS.includes(event)) throw new Error(`Unknown event: ${event}`)
    const name: MainEventName = event
    const wrapped: Listener = (payload) => listener(payload as Parameters<typeof listener>[0])
    let set = listeners.get(name)
    if (!set) listeners.set(name, (set = new Set()))
    set.add(wrapped)
    return () => {
      set.delete(wrapped)
    }
  },
}

window.sprawl = api

/**
 * Links never navigate the window (Electron's will-navigate / window-open guards): an
 * attachment opens with its app, an http(s) or mailto link in the browser (main checks it
 * again), and anything else is dropped.
 */
function openUrl(raw: string): void {
  let url: URL
  try {
    url = new URL(raw, location.href)
  } catch {
    return
  }
  const attachmentId = parseAttachmentUrl(url.origin === location.origin ? url.pathname : url.href)
  if (attachmentId) void api.app.openAttachment(attachmentId).catch(() => undefined)
  else if (url.origin !== location.origin) void api.app.openExternal(url.href).catch(() => undefined)
}

window.open = (url?: string | URL): null => {
  if (url) openUrl(String(url))
  return null
}

const onLinkClick = (event: MouseEvent): void => {
  if (event.defaultPrevented) return
  const anchor = (event.target as Element | null)?.closest?.('a[href]')
  if (!(anchor instanceof HTMLAnchorElement)) return
  const href = anchor.getAttribute('href') ?? ''
  if (href === '' || href.startsWith('#')) return
  event.preventDefault()
  if (event.type === 'click' || event.button === 1) openUrl(anchor.href)
}
document.addEventListener('click', onLinkClick)
document.addEventListener('auxclick', onLinkClick)
