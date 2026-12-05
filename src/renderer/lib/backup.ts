import { IconArchive } from '@tabler/icons-react'
import { toast } from 'sonner'
import { showToast } from '@/components/toasts'

/**
 * Back up now (PRODUCT §3.6), from Settings and the palette: main zips the vault into its
 * `backups/` folder, and a toast offers to show the zip. Resolves once it's done.
 */
export async function backupNow(): Promise<void> {
  let zip: string
  try {
    zip = await window.sprawl.vault.backupNow()
  } catch (err) {
    console.warn('[backup] failed', err)
    toast.error("Couldn't back up your vault")
    return
  }
  showToast('Saved backup', {
    icon: IconArchive,
    action: {
      label: 'Show in folder',
      testId: 'toast-show-file',
      run: () => void window.sprawl.vault.reveal(zip),
    },
  })
}
