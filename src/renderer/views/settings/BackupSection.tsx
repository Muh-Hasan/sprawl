import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { exportVault } from '@/lib/exportVault'
import { SettingsRow, SettingsSection } from './SettingsLayout'
import type { SectionProps } from './useSettings'

/**
 * Settings → Backup and export (UI_SPEC §9). Export works; the backup rows show "Coming soon"
 * and stay disabled. later: phase-11 (backup).
 */
export function BackupSection({ settings }: SectionProps) {
  const [exporting, setExporting] = useState(false)
  return (
    <SettingsSection
      title="Backup and export"
      blurb="Your data stays yours, in plain files."
      testId="settings-backup"
    >
      <SettingsRow
        label="Daily backup"
        description="Keeps the last 7 as zip files in your vault."
        soon
      >
        <Switch
          data-testid="settings-auto-backup"
          aria-label="Daily backup"
          checked={settings?.autoBackup ?? false}
          disabled
        />
      </SettingsRow>
      <SettingsRow label="Back up now" description="Saves a zip of everything right away." soon>
        <Button variant="secondary" data-testid="settings-backup-now" disabled>
          Back up now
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
