import type { TablerIcon } from '@tabler/icons-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { ToastIcon } from './ToastIcon'

interface ToastAction {
  label: string
  testId: string
  run: () => void
}

interface ToastOptions {
  icon: TablerIcon
  /** The icon in `--foreground` (Marked done) rather than `--muted-foreground`. */
  strong?: boolean
  /** Adds an Undo button that runs this and closes the toast. */
  onUndo?: () => void
  /** Adds a button (Show folder) that runs this and closes the toast. Not with `onUndo`. */
  action?: ToastAction
}

/**
 * Shows a toast (UI_SPEC §11): the icon, the message, and Undo (or another action) where it
 * applies. The Toaster puts it at the bottom center for 4 seconds.
 */
export function showToast(
  message: string,
  { icon, strong = false, onUndo, action }: ToastOptions,
): void {
  const button: ToastAction | undefined = onUndo
    ? { label: 'Undo', testId: 'toast-undo', run: onUndo }
    : action
  const id = toast(message, {
    icon: (
      <ToastIcon icon={icon} className={strong ? 'text-foreground' : 'text-muted-foreground'} />
    ),
    action: button && (
      <Button
        data-testid={button.testId}
        variant="ghost"
        size="sm"
        className="ml-auto px-3 font-semibold text-foreground hover:bg-muted"
        onClick={() => {
          button.run()
          toast.dismiss(id)
        }}
      >
        {button.label}
      </Button>
    ),
  })
}
