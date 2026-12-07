import type { ReactNode } from 'react'
import { OnboardingBackdrop } from './OnboardingBackdrop'

/**
 * The full window behind onboarding and the recovery screen (UI_SPEC §10): the backdrop, a
 * drag strip for the title bar, and one card centered, rising in when it appears.
 */
export function OnboardingFrame({
  testId,
  label,
  children,
}: {
  testId: string
  label: string
  children: ReactNode
}) {
  return (
    <main data-testid={testId} className="relative flex h-full flex-col bg-background">
      <OnboardingBackdrop />
      <div className="relative h-11 shrink-0 [-webkit-app-region:drag]" />
      <div className="relative flex flex-1 items-center justify-center pb-11">
        <section
          aria-label={label}
          data-testid={`${testId}-card`}
          className="flex w-[440px] flex-col items-center rounded-[22px] border border-border bg-card/90 p-10 text-center shadow-(--shadow-palette) backdrop-blur-sm animate-in duration-500 fade-in-0 motion-safe:slide-in-from-bottom-3"
        >
          {children}
        </section>
      </div>
    </main>
  )
}
