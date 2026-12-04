import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { backupNow } from '@/lib/backup'
import { exportVault } from '@/lib/exportVault'
import { SettingsRow, SettingsSection } from './SettingsLayout'
import type { SectionProps } from './useSettings'

/** Settings → Backup and export (UI_SPEC §9). */
export function BackupSection({ settings, update }: SectionProps) {
  const [exporting, setExporting] = useState(false)
  const [backingUp, setBackingUp] = useState(false)
  return (
    <SettingsSection
      title="Backup and export"
      blurb="Your data stays yours, in plain files."
      testId="settings-backup"
    >
      <SettingsRow label="Daily backup" description="Keeps the last 7 as zip files in your vault.">
        <Switch
          data-testid="settings-auto-backup"
          aria-label="Daily backup"
          checked={settings?.autoBackup ?? false}
          disabled={!settings}
          onCheckedChange={(on) => update('autoBackup', on)}
        />
      </SettingsRow>
      <SettingsRow label="Back up now" description="Saves a zip of everything right away.">
        <Button
          variant="secondary"
          data-testid="settings-backup-now"
          disabled={backingUp}
          onClick={() => {
            setBackingUp(true)
            void backupNow().finally(() => setBackingUp(false))
          }}
        >
          {backingUp ? 'Backing up…' : 'Back up now'}
        </Button>
      </SettingsRow>
      <SettingsRow
        label="Export as markdown"
        description="A folder of .md notes, .excalidraw drawings and your attachments."
      >
        <Button
          variant="secondary"
          data-testid="settings-export"
          disabled={exporting}
          onClick={() => {
            setExporting(true)
            void exportVault().finally(() => setExporting(false))
          }}
        >
          {exporting ? 'Exporting…' : 'Export…'}
        </Button>
      </SettingsRow>
    </SettingsSection>
  )
}
