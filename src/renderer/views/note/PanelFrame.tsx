import { Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { PANEL_WIDTH } from '@shared/constants'
import { debounce } from '@/lib/debounce'
import { leaveGhost } from '@/lib/ghost'
import { preloadable } from '@/lib/preloadable'
import { cssEasing } from '@/lib/motion'
import { registerFlush } from '@/lib/flushes'
import { cn } from '@/lib/utils'
import { reducedMotion } from '@/stores/motionStore'
import { useNoteStore } from '@/stores/noteStore'
import { PANEL_INSET_PX as INSET, useUiStore } from '@/stores/uiStore'
import { preloadEditor } from './editorLoader'
import { PanelResizeHandle } from './PanelResizeHandle'

/**
 * The note panel (with its date picker, menus and the editor behind it) loads the first time a
 * note opens, so none of it weighs on the cold start (ARCHITECTURE §6).
 */
const NotePanel = preloadable(() => import('./NotePanel').then((m) => m.NotePanel))

/**
 * Fetches the panel and the editor once the app is idle after starting, so the first note opened
 * slides in with its content like every later one, instead of empty with the content popping in.
 */
function usePreloadPanel(): void {
  useEffect(() => {
    const idle = (fn: () => void): unknown =>
      'requestIdleCallback' in window ? window.requestIdleCallback(fn) : setTimeout(fn, 1)
    const timer = setTimeout(
      () =>
        idle(() => {
          void NotePanel.preload()
          void preloadEditor()
        }),
      1500,
    )
    return () => clearTimeout(timer)
  }, [])
}

interface Box {
  top: number
  left: number
  width: number
  height: number
}

function boxIn(el: HTMLElement): Box {
  return { top: el.offsetTop, left: el.offsetLeft, width: el.offsetWidth, height: el.offsetHeight }
}

const px = (b: Box) => ({
  top: `${b.top}px`,
  left: `${b.left}px`,
  width: `${b.width}px`,
  height: `${b.height}px`,
})

/**
 * Side panel ↔ full page (DESIGN_SYSTEM §6): the panel grows from where it floats to cover the
 * main area, or shrinks back, rather than jumping, like Notion's "open as page". Its content
 * fades out and back in over the move.
 */
function useModeGlide(
  slot: React.RefObject<HTMLElement | null>,
  shown: boolean,
  full: boolean,
): void {
  const last = useRef<{ full: boolean; box: Box } | null>(null)
  useLayoutEffect(() => {
    const el = slot.current
    if (!shown || !el) {
      last.current = null
      return
    }
    const box = boxIn(el)
    const before = last.current
    last.current = { full, box }
    if (!before || before.full === full || reducedMotion()) return
    el.animate([px(before.box), px(box)], { duration: 340, easing: cssEasing('--ease-glide') })
    // The note's layout changes at once (a centered column, or not), so its text is hidden from
    // the first frame and fades back in as the panel lands, rather than jumping across.
    el.querySelector('[data-panel-content]')?.animate(
      [{ opacity: 0 }, { opacity: 0, offset: 0.35 }, { opacity: 1 }],
      { duration: 340, easing: 'linear' },
    )
  }, [slot, shown, full])
}

/**
 * The panel opening (DESIGN_SYSTEM §6): it slides in from 24px right as it fades (in full page
 * it only fades), and what follows its edge moves with it. It's held on its first keyframe until
 * the note has loaded and two frames have been drawn with it: the frame that builds the note and
 * its editor can be slow, and a slide started before it would be eaten by it and appear to jump
 * in, or arrive empty. Returns whether it has started, which lets the edge follow.
 */
function useEntrance(slot: React.RefObject<HTMLElement | null>, shown: boolean): boolean {
  const [entered, setEntered] = useState(false)
  const [lastShown, setLastShown] = useState(shown)
  if (shown !== lastShown) {
    setLastShown(shown)
    if (!shown) setEntered(false)
  }
  // The note is in: the panel would otherwise slide in empty and its content pop in after.
  const loaded = useNoteStore(
    (s) => s.note !== null && s.note.id === useUiStore.getState().openNoteId,
  )
  const anim = useRef<Animation | null>(null)
  useLayoutEffect(() => {
    const el = slot.current
    if (!shown || !el) return
    const still = reducedMotion() || useUiStore.getState().panelMode === 'full'
    const a = el.animate(
      [
        { opacity: 0, translate: still ? '0 0' : '24px 0' },
        { opacity: 1, translate: '0 0' },
      ],
      { duration: 340, easing: cssEasing('--ease-glide'), fill: 'backwards' },
    )
    a.pause()
    anim.current = a
    return () => {
      // Closed before it got going (or StrictMode's rehearsal in development): don't leave a
      // paused copy holding the panel on its first keyframe.
      if (a.playState === 'paused') a.cancel()
      anim.current = null
    }
  }, [slot, shown])
  useEffect(() => {
    const a = anim.current
    if (!shown || !a || a.playState !== 'paused') return
    let frame = 0
    const go = (): void => {
      frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(() => {
          if (a.playState === 'paused') a.play()
          setEntered(true)
        })
      })
    }
    // A note that takes long to load doesn't hold the panel back for more than 300ms.
    const wait = loaded ? undefined : setTimeout(go, 300)
    if (loaded) go()
    return () => {
      clearTimeout(wait)
      cancelAnimationFrame(frame)
    }
  }, [shown, loaded])
  return entered
}

function clampWidth(px: number): number {
  return Math.round(Math.min(PANEL_WIDTH.max, Math.max(PANEL_WIDTH.min, px)))
}

/**
 * The panel width: the saved `panelWidth` setting, changed live while resizing and saved once
 * the drag ends (or 400ms after the last arrow key), never on every pointer move.
 */
function usePanelWidth() {
  const width = useUiStore((s) => s.panelWidth)
  const setWidth = useUiStore((s) => s.setPanelWidth)
  useEffect(() => {
    void window.sprawl.settings.get('panelWidth').then(setWidth)
  }, [setWidth])
  const save = useMemo(
    () => debounce((px: number) => void window.sprawl.settings.set('panelWidth', px), 400),
    [],
  )
  useEffect(() => registerFlush(save.flush), [save])
  return {
    width,
    resize: (px: number) => setWidth(clampWidth(px)),
    save: (px: number, now: boolean) => {
      save(clampWidth(px))
      if (now) save.flush()
    },
  }
}

/**
 * The main area with the note panel floating over its right side (UI_SPEC §5): 12px from the
 * top bar, the right and the bottom, resizable from its left edge. While it's open in side mode,
 * `--canvas-inset-right` holds the width it covers, so the canvas toolbar, the zoom control and
 * the list and log columns center on what's left. Full page covers the whole main area.
 */
export function PanelFrame({ children }: { children: React.ReactNode }) {
  const open = useUiStore((s) => s.openNoteId !== null)
  const full = useUiStore((s) => s.panelMode === 'full')
  const { width, resize, save } = usePanelWidth()
  usePreloadPanel()
  // One element for every render, so resizing doesn't re-render the editor on each move.
  const panel = useMemo(() => <NotePanel.Component />, [])
  const shown = open && width !== null
  const slotEl = useRef<HTMLDivElement | null>(null)
  const entered = useEntrance(slotEl, shown)
  // `100%` resolves where the variable is used: the canvas, the list and the log all span the
  // main area, so a panel squeezed by a narrow window never reports more than it covers.
  const inset =
    shown && entered ? `calc(min(${width}px, 100% - ${2 * INSET}px) + ${INSET}px)` : undefined
  const frameRef = useRef<HTMLDivElement>(null)
  // The panel closing (DESIGN_SYSTEM §6): its note is gone from the stores by the time the
  // slot unmounts, so a still copy of it plays the exit. React 19 runs a ref's cleanup as the
  // slot unmounts, while it still holds the panel.
  const slotRef = useCallback((slot: HTMLDivElement | null) => {
    slotEl.current = slot
    if (slot) return () => leaveGhost(slot, frameRef.current, 'panel')
  }, [])
  useModeGlide(slotEl, shown, full)

  return (
    <div
      ref={frameRef}
      className="relative h-full min-w-0 flex-1"
      style={{ '--canvas-inset-right': inset } as React.CSSProperties}
    >
      {children}
      {shown && (
        <div
          ref={slotRef}
          data-testid="note-panel-slot"
          className={cn(
            'absolute z-30',
            full ? 'inset-0' : 'top-13 right-3 bottom-3 max-w-[calc(100%-24px)]',
          )}
          style={full ? undefined : { width }}
        >
          <Suspense
            fallback={
              <div
                className={cn(
                  'h-full',
                  full
                    ? 'bg-surface'
                    : 'rounded-2xl border border-border bg-card shadow-(--shadow-panel)',
                )}
              />
            }
          >
            {panel}
          </Suspense>
          {!full && (
            <PanelResizeHandle
              width={width}
              onResize={(px) => {
                // What follows the panel's edge keeps up with the drag, without easing.
                if (frameRef.current) frameRef.current.dataset.resizing = ''
                resize(px)
              }}
              onCommit={(px, now) => {
                delete frameRef.current?.dataset.resizing
                save(px, now)
              }}
            />
          )}
        </div>
      )}
    </div>
  )
}
