import { Switch } from '@/components/ui/switch'
import { useCanvasStore } from '@/stores/canvasStore'
import { SettingsRow, SettingsSection } from './SettingsLayout'
import type { SectionProps } from './useSettings'

/**
 * Settings → Canvas (UI_SPEC §9). "Show done notes" is live; snap to grid shows its stored value
 * but stays disabled. later: phase-11 (snap).
 */
export function CanvasSection({ settings, local }: SectionProps) {
  return (
    <SettingsSection title="Canvas" blurb="How the board behaves." testId="settings-canvas">
      <SettingsRow
        label="Snap to grid"
        description="Cards line up on the 8px grid as you drag them."
        soon
      >
        <Switch
          data-testid="settings-snap"
          aria-label="Snap to grid"
          checked={settings?.snap ?? false}
          disabled
        />
      </SettingsRow>
      <SettingsRow
        label="Show done notes"
        description="Done notes stay on the board, faded and struck through."
      >
        {/* The same setting as the canvas top bar's toggle (PRODUCT §3.1). */}
        <Switch
          data-testid="settings-show-done"
          aria-label="Show done notes"
          checked={settings?.showDone ?? false}
          disabled={!settings}
          onCheckedChange={(showDone) => {
            local('showDone', showDone)
            useCanvasStore.getState().setShowDone(showDone)
          }}
        />
      </SettingsRow>
    </SettingsSection>
  )
}
