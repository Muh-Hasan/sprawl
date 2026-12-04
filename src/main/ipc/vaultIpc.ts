import { resolve } from 'node:path'
import { BrowserWindow, dialog } from 'electron'
import { IPC } from '@shared/api'
import { revealInput } from '@shared/schemas'
import type { ExportService } from '../services/export/vaultExport'
import type { VaultService } from '../services/vault'
import { handle, noInput } from './register'

export interface VaultIpcDeps {
  vault: VaultService
  exporter: ExportService
  /** Opens a folder in Explorer; E2E records it instead. */
  openFolder: (path: string) => void
}

/** Export (and, later, backup): the `vault` namespace (ARCHITECTURE §5). */
export function registerVaultIpc({ vault, exporter, openFolder }: VaultIpcDeps): void {
  /** What Sprawl wrote this session: the only folders `reveal` opens. */
  const written = new Set<string>()

  // The user picks the folder in a native dialog, so main writes only where they chose.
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
    written.add(resolve(folder))
    return folder
  })

  handle(IPC.vault.reveal, revealInput, (path) => {
    if (!written.has(resolve(path))) throw new Error('Sprawl only opens folders it wrote')
    openFolder(path)
  })
}
