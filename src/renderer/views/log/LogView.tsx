import { useEffect, useRef } from 'react'
import { IconNotebook, IconTrash } from '@tabler/icons-react'
import { AnimatePresence, motion } from 'motion/react'
import { dayKey } from '@shared/due'
import type { LogEntry } from '@shared/types'
import { EmptyState } from '@/components/EmptyState'
import { RowMotion } from '@/components/RowMotion'
import { TopBar } from '@/components/TopBar'
import { showToast } from '@/components/toasts'
import { LOG_SHORTCUTS, matchesShortcut } from '@/lib/shortcuts'
import { useClockStore } from '@/stores/clockStore'
import { useLogStore } from '@/stores/logStore'
import { PANEL_INSET } from '@/lib/panelInset'
import { cn } from '@/lib/utils'
import { useUiStore } from '@/stores/uiStore'
import { CarriedOver } from './CarriedOver'
import { Composer } from './Composer'
import { stepDay, stripDays } from './days'
import { Entry, type EntryActions } from './Entry'
import { LogHeader } from './LogHeader'
import { LogSummary } from './LogSummary'
import { type LogData, useDaysWithEntries, useLogDay } from './useLogData'
import { WeekStrip } from './WeekStrip'

/** Shows a day, or today with null (so the view follows midnight). */
function pickDay(day: string | null, today: string): void {
  useLogStore.getState().setDay(day === null || day === today ? null : day)
}

/** Ctrl+[ and Ctrl+] step through the days while the log is showing (PRODUCT §4). */
function useDayKeys(day: string, today: string): void {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      const dir = matchesShortcut(e, LOG_SHORTCUTS.prevDay)
        ? -1
        : matchesShortcut(e, LOG_SHORTCUTS.nextDay)
          ? 1
          : 0
      if (dir === 0 || e.defaultPrevented) return
      // The note panel has its own keys; leave its editor alone.
      if (e.target instanceof Element && e.target.closest('[data-note-panel]')) return
      e.preventDefault()
      pickDay(stepDay(day, dir, today), today)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [day, today])
}

/** Brings the entry a palette result landed on into view, once its day has loaded. */
function useScrollToTarget(data: LogData): void {
  // Keyed on the load, not the id, so landing on the same entry again scrolls again.
  useEffect(() => {
    if (data.target === null) return
    document
      .querySelector(`[data-testid="log-entry"][data-entry-id="${CSS.escape(data.target)}"]`)
      ?.scrollIntoView({ block: 'center' })
  }, [data])
}

/**
 * The daily log (UI_SPEC §6): a page per local day with the header, the week strip, the summary
 * tiles, the entries in time order, what was carried over from yesterday, and the composer
 * floating at the bottom.
 */
export function LogView() {
  const today = useClockStore((s) => dayKey(s.now))
  const day = useLogStore((s) => s.day) ?? today
  const { data, reload } = useLogDay(day)
  const strip = stripDays(day, today)
  const marked = useDaysWithEntries(strip, data)
  useDayKeys(day, today)
  useScrollToTarget(data)

  const entries = data.day === day ? data.entries : []
  const done = entries.filter((e) => e.kind === 'done').length
  const order = entries.map((e) => e.id).join()
  const streak = data.day === day ? data.streak : null

  const composer = useRef<HTMLInputElement>(null)
  const actions: EntryActions = {
    openNote: (id) => useUiStore.getState().openNote(id),
    update: (id, patch) => void window.sprawl.log.update(id, patch).then(reload),
    remove: (entry: LogEntry) => {
      void window.sprawl.log.remove(entry.id).then(reload)
      showToast('Deleted', {
        icon: IconTrash,
        onUndo: () =>
          void window.sprawl.log.addManual(entry.day, entry.text, entry.at).then(reload),
      })
    },
  }

  return (
    <div className="flex h-full flex-col bg-background">
      <TopBar left="Daily log" />
      <div className={cn('relative min-h-0 flex-1', PANEL_INSET)}>
        <motion.div layoutScroll className="h-full overflow-y-auto">
          <div
            data-testid="log-page"
            data-day={day}
            className="mx-auto w-full max-w-[720px] px-10 pt-9 pb-[140px]"
          >
            <LogHeader
              day={day}
              today={today}
              onPick={(d) => pickDay(d, today)}
              onStep={(dir) => pickDay(stepDay(day, dir, today), today)}
            />
            <WeekStrip
              days={strip}
              selected={day}
              today={today}
              marked={marked}
              onPick={(d) => pickDay(d, today)}
            />
            <LogSummary done={done} logged={entries.length - done} streak={streak} />
            {data.day === day && entries.length === 0 ? (
              <div className="mt-7">
                <EmptyState
                  icon={IconNotebook}
                  title="Nothing logged yet"
                  testId="log-empty"
                  action={{
                    label: 'Log something',
                    testId: 'log-empty-write',
                    onClick: () => composer.current?.focus(),
                  }}
                >
                  Mark a note done, or write what you just did below.
                </EmptyState>
              </div>
            ) : (
              <div
                key={day}
                data-testid="log-entries"
                className="relative mt-7 flex flex-col gap-0.5"
              >
                <AnimatePresence mode="popLayout">
                  {entries.map((entry, i) => (
                    <RowMotion key={entry.id} order={order} delay={Math.min(i, 8) * 0.025}>
                      <Entry entry={entry} fresh={data.fresh.has(entry.id)} {...actions} />
                    </RowMotion>
                  ))}
                </AnimatePresence>
              </div>
            )}
            {data.day === day && <CarriedOver notes={data.carried} onOpen={actions.openNote} />}
          </div>
        </motion.div>
        <div className="pointer-events-none absolute bottom-0 left-0 right-[var(--canvas-inset-right,0px)] bg-linear-to-b from-transparent to-background to-40% pt-8 pb-5 transition-[right] duration-340 ease-(--ease-glide)">
          <div className="pointer-events-auto mx-auto w-full max-w-[720px] px-10">
            <Composer
              inputRef={composer}
              onSubmit={async (text) => {
                await window.sprawl.log.addManual(day, text)
                reload()
              }}
            />
          </div>
        </div>
      </div>
    </div>
  )
}
