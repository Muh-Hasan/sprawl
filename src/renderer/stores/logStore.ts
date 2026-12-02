import { create } from 'zustand'

interface LogState {
  /** Bumped whenever the log changes (a note marked done or not), so log views refetch. */
  rev: number
  changed(): void
  /** The day the log view shows (`YYYY-MM-DD`), or null for today. */
  day: string | null
  setDay(day: string | null): void
  /** A log entry to scroll to and flash once its day has loaded (a palette result). */
  target: string | null
  /** Shows `day` (null for today) and lands on entry `id` there. */
  landOn(day: string | null, id: string): void
  /** The view reached the target: it's not to be landed on again. */
  clearTarget(): void
}

/**
 * The daily log's shared state: which day the view shows (and an entry to land on), and a
 * revision that the canvas and the panel bump after marking notes done, so the log and the status
 * pill stay current.
 */
export const useLogStore = create<LogState>()((set) => ({
  rev: 0,
  changed: () => set((s) => ({ rev: s.rev + 1 })),
  day: null,
  setDay: (day) => set({ day }),
  target: null,
  // The rev bump reloads the day even when it already shows, so the view finds the target.
  landOn: (day, id) => set((s) => ({ day, target: id, rev: s.rev + 1 })),
  clearTarget: () => set({ target: null }),
}))
