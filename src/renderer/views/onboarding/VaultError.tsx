import { useState } from 'react'
import { IconDatabaseExclamation, IconDatabaseX, IconLock } from '@tabler/icons-react'
import { Button } from '@/components/ui/button'
import { useVaultStore } from '@/stores/vaultStore'
import type { VaultProblem } from '@shared/api'
import { OnboardingFrame } from './OnboardingFrame'
import { VaultPath } from './VaultPath'

/** What each problem means and how to get out of it. */
const PROBLEMS: Record<VaultProblem, { icon: typeof IconLock; text: string }> = {
  locked: {
    icon: IconLock,
    text: 'Another program is using its database. Close that program, then choose this folder again.',
  },
  corrupt: {
    icon: IconDatabaseX,
    text: 'Its database is damaged. Unzip the newest backup into a new folder, then choose that folder.',
  },
  newer: {
    icon: IconDatabaseExclamation,
    text: 'A newer version of Sprawl made it. Update Sprawl to open it, or choose another vault.',
  },
}

/**
 * The recovery screen (PRODUCT §5): the remembered vault's database is locked, damaged or from
 * a newer Sprawl. Open backup folder shows its backups in Explorer; Choose another vault opens
 * any folder, this one included once it's free again.
 */
export function VaultError({ path, problem }: { path: string; problem: VaultProblem }) {
  const open = useVaultStore((s) => s.open)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { icon: Icon, text } = PROBLEMS[problem]

  const choose = async () => {
    const picked = await window.sprawl.app.pickVaultFolder()
    if (!picked) return
    setBusy(true)
    setError(null)
    try {
      await open(picked)
    } catch {
      setError("Couldn't open a vault there. Choose another folder.")
      setBusy(false)
    }
  }

  return (
    <OnboardingFrame testId="vault-error" label="Can't open your vault">
      <span
        aria-hidden
        className="flex size-14 items-center justify-center rounded-2xl border border-border bg-background"
      >
        <Icon className="size-7 text-destructive" stroke={1.75} />
      </span>
      <h1 className="mt-6 font-brand text-2xl leading-8 tracking-[-0.02em]">
        Sprawl can't open your vault
      </h1>
      <p
        data-testid="vault-error-text"
        className="mt-2.5 text-[15px] leading-6 text-muted-foreground"
      >
        {text}
      </p>
      <div className="mt-7 w-full text-left">
        <label htmlFor="vault-error-path" className="mb-2 block text-xs font-medium">
          Vault folder
        </label>
        <div className="flex">
          <VaultPath id="vault-error-path" path={path} testId="vault-error-path" />
        </div>
        {error && (
          <p role="alert" className="mt-2 text-xs text-destructive">
            {error}
          </p>
        )}
      </div>
      <div className="mt-6 flex w-full gap-2">
        <Button
          variant="secondary"
          data-testid="vault-error-backups"
          className="h-[42px] flex-1 rounded-[10px] border border-border"
          onClick={() => void window.sprawl.vault.openBackupFolder()}
        >
          Open backup folder
        </Button>
        <Button
          data-testid="vault-error-choose"
          className="h-[42px] flex-1 rounded-[10px] font-semibold"
          disabled={busy}
          onClick={() => void choose()}
        >
          Choose another vault
        </Button>
      </div>
    </OnboardingFrame>
  )
}
