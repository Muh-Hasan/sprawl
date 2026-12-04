import { IconFileExport } from '@tabler/icons-react'
import { toast } from 'sonner'
import { showToast } from '@/components/toasts'

/**
 * Export as markdown (PRODUCT §3.6), from Settings and the palette: main asks where, writes
 * the folder, and a toast offers to show it. Resolves once it's done (or cancelled).
 */
export async function exportVault(): Promise<void> {
  let folder: string | null
  try {
    folder = await window.sprawl.vault.exportMarkdown()
  } catch (err) {
    console.warn('[export] failed', err)
    toast.error("Couldn't export your notes")
    return
  }
  if (!folder) return // cancelled
  showToast('Exported your notes', {
    icon: IconFileExport,
    action: {
      label: 'Show folder',
      testId: 'toast-show-folder',
      run: () => void window.sprawl.vault.reveal(folder),
    },
  })
}
