import { create } from 'zustand'

const SYSTEM_QUERY = '(prefers-reduced-motion: reduce)'

interface MotionState {
  /** The `reduceMotion` setting (Settings → Appearance): motion is off whatever Windows says. */
  setting: boolean
  /** Windows has "Animation effects" off, which Chromium reports as `prefers-reduced-motion`. */
  system: boolean
  /** Reads the saved setting (on start, and in quick capture each time it shows). */
  load(): Promise<void>
  /** Shows and saves the setting. */
  set(on: boolean): void
}

/**
 * Reduce motion (DESIGN_SYSTEM §6). Either the setting or Windows turns it on, and the window's
 * root then carries `data-reduce-motion`, which the CSS (`motion-reduce:`, `motion-safe:` and
 * the base rules in `globals.css`) and the canvas camera key off.
 */
export const useMotionStore = create<MotionState>()((set, get) => ({
  setting: false,
  system: false,
  load: async () => {
    const setting = await window.sprawl.settings.get('reduceMotion').catch(() => get().setting)
    set({ setting })
  },
  set: (setting) => {
    if (setting === get().setting) return
    set({ setting })
    void window.sprawl.settings.set('reduceMotion', setting)
  },
}))

function mirror({ setting, system }: Pick<MotionState, 'setting' | 'system'>): void {
  document.documentElement.toggleAttribute('data-reduce-motion', setting || system)
}

/** True while motion is reduced, by the setting or by Windows. */
export function reducedMotion(): boolean {
  return document.documentElement.hasAttribute('data-reduce-motion')
}

/**
 * Follows Windows' setting and the saved one, keeping `data-reduce-motion` in step. Call once
 * per window, as early as possible; returns the cleanup.
 */
export function startMotion(): () => void {
  const media = window.matchMedia?.(SYSTEM_QUERY)
  const follow = (): void => useMotionStore.setState({ system: media?.matches ?? false })
  follow()
  media?.addEventListener('change', follow)
  mirror(useMotionStore.getState())
  const unsubscribe = useMotionStore.subscribe(mirror)
  void useMotionStore.getState().load()
  return () => {
    media?.removeEventListener('change', follow)
    unsubscribe()
  }
}
