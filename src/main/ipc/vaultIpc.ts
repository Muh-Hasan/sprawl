import { join, resolve } from 'node:path'
import { app, BrowserWindow, dialog } from 'electron'
import { IPC } from '@shared/api'
import { noteIdInput, revealInput } from '@shared/schemas'
import type { BackupService } from '../services/backup'
import type { ExportService } from '../services/export/vaultExport'
import type { VaultService } from '../services/vault'
import { handle, noInput } from './register'

export interface VaultIpcDeps {
  vault: VaultService
  exporter: ExportService
  backups: BackupService
  /** Opens a folder in Explorer, or shows a file selected in its folder; E2E records it. */
  reveal: (path: string, kind: 'folder' | 'file') => void
}

/** Export and backup: the `vault` namespace (ARCHITECTURE §5). */
export function registerVaultIpc({ vault, exporter, backups, reveal }: VaultIpcDeps): void {
  /** What Sprawl exported or backed up this session: the only paths `reveal` shows. */
  const written = new Map<string, 'folder' | 'file'>()

  // The user picks the place in a native dialog, so main writes only where they chose.
  handle(IPC.vault.exportMarkdown, noInput, async (_input, event) => {
    const parent = BrowserWindow.fromWebContents(event.sender)
    const options: Electron.OpenDialogOptions = {
      title: 'Choose where to export your notes',
      defaultPath: vault.info().path ?? vault.defaultPath,
      properties: ['openDirectory', 'createDirectory'],
    }
    const result = parent
      ? await dialog.showOpenDialog(parent, options)
      : await dialog.showOpenDialog(options)
    const dir = result.canceled ? undefined : result.filePaths[0]
    if (!dir) return null
    const folder = await exporter.exportVault(dir)
    written.set(resolve(folder), 'folder')
    return folder
  })

  handle(IPC.vault.exportNote, noteIdInput, async (id, event) => {
    const parent = BrowserWindow.fromWebContents(event.sender)
    const options: Electron.SaveDialogOptions = {
      title: 'Export note as markdown',
      defaultPath: join(app.getPath('documents'), exporter.noteFileName(id)),
      filters: [{ name: 'Markdown', extensions: ['md'] }],
      properties: ['showOverwriteConfirmation'],
    }
    const result = parent
      ? await dialog.showSaveDialog(parent, options)
      : await dialog.showSaveDialog(options)
    if (result.canceled || !result.filePath) return null
    const file = await exporter.exportNote(id, result.filePath)
    written.set(resolve(file), 'file')
    return file
  })

  handle(IPC.vault.backupNow, noInput, async () => {
    const zip = await backups.backupNow()
    written.set(resolve(zip), 'file')
    return zip
  })

  handle(IPC.vault.reveal, revealInput, (path) => {
    const kind = written.get(resolve(path))
    if (!kind) throw new Error('Sprawl only shows what it exported or backed up')
    reveal(path, kind)
  })

  // The folder comes from main (the vault that failed to open), never from the renderer.
  handle(IPC.vault.openBackupFolder, noInput, () => {
    const folder = vault.backupFolder()
    if (!folder) throw new Error('No vault failed to open')
    reveal(folder, 'folder')
  })
}
