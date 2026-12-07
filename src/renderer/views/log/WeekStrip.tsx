import { format } from 'date-fns'
import { LayoutGroup, motion } from 'motion/react'
import { useId } from 'react'
import { dayStart } from '@shared/due'
import { SPRING } from '@/lib/motion'
import { cn } from '@/lib/utils'

interface WeekStripProps {
  days: readonly string[]
  selected: string
  today: string
  /** Days that have entries get a dot. */
  marked: ReadonlySet<string>
  onPick: (day: string) => void
}

/**
 * The week strip (UI_SPEC §6): seven equal 68px cells, weekday over day number, a dot under days
 * with entries. The selected day is filled, by one highlight that slides to the day picked
 * (DESIGN_SYSTEM §6); today has a stronger border.
 */
export function WeekStrip({ days, selected, today, marked, onPick }: WeekStripProps) {
  const group = useId()
  return (
    <div data-testid="log-week-strip" className="mt-6 grid grid-cols-7 gap-2">
      <LayoutGroup id={group}>
        {days.map((day) => {
          const date = dayStart(day)
          const isSelected = day === selected
          const isToday = day === today
          const hasEntries = marked.has(day)
          return (
            <button
              key={day}
              type="button"
              data-testid="log-strip-day"
              data-day={day}
              data-selected={isSelected || undefined}
              data-today={isToday || undefined}
              data-has-entries={hasEntries || undefined}
              aria-label={format(date, 'EEE d MMMM')}
              aria-current={isSelected ? 'date' : undefined}
              onClick={() => onPick(day)}
              className={cn(
                'relative flex h-[68px] flex-col items-center justify-center gap-0.5 rounded-xl border border-muted bg-surface outline-none',
                'transition-colors duration-120 hover:bg-popover focus-visible:ring-2 focus-visible:ring-ring/50',
                isSelected && 'hover:bg-surface',
                isToday && 'border-border-strong',
              )}
            >
              {isSelected && (
                <motion.span
                  aria-hidden
                  layoutId="day"
                  transition={SPRING.snappy}
                  style={{ borderRadius: 11 }}
                  className="absolute inset-0 bg-muted"
                />
              )}
              <span
                className={cn(
                  'relative text-2xs font-normal',
                  isSelected ? 'text-muted-foreground' : 'text-subtle-foreground',
                )}
              >
                {format(date, 'EEE')}
              </span>
              {/* Keeps "Mon 7" apart in the button's text, so it matches the label. */}{' '}
              <span className="relative text-[18px] leading-6 font-semibold">
                {format(date, 'd')}
              </span>
              <span
                aria-hidden
                className={cn(
                  'relative size-[5px] rounded-full',
                  hasEntries && 'bg-muted-foreground',
                )}
              />
            </button>
          )
        })}
      </LayoutGroup>
    </div>
  )
}
