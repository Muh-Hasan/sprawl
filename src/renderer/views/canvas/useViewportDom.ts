import { useEffect, type RefObject } from 'react'
import { useCanvasStore } from '@/stores/canvasStore'
import { useSelectionStore } from '@/stores/selectionStore'
import { dotGridSpacing, dotLayerPosition, type Viewport } from './Viewport'

/** How long after the last pan or zoom the world layer stays promoted. */
const SETTLE_MS = 150

/** `n` mod `m`, always in [0, m). */
const wrap = (n: number, m: number): number => ((n % m) + m) % m

/**
 * Writes the viewport straight to the DOM rather than through React (ARCHITECTURE §6). A pan
 * only moves two compositor layers per frame, the world and the dot grid, so nothing is
 * restyled or repainted: the grid is a tile one step bigger than the canvas on every side,
 * shifted by less than a step.
 *
 * A zoom repaints the grid. It also changes `--inv-zoom`, which selection outlines and handles
 * divide by to stay the same size on screen; every card inherits it, so it's only written while
 * something is selected, and otherwise once the zoom settles.
 */
export function useViewportDom(
  rootRef: RefObject<HTMLDivElement | null>,
  worldRef: RefObject<HTMLDivElement | null>,
  dotsRef: RefObject<HTMLDivElement | null>,
): void {
  useEffect(() => {
    const root = rootRef.current
    const world = worldRef.current
    const dots = dotsRef.current
    if (!root || !world || !dots) return
    let settle: ReturnType<typeof setTimeout> | undefined
    let shownZoom = NaN
    let invZoom = NaN
    let spacing = 0

    const writeInvZoom = (): void => {
      if (invZoom === shownZoom) return
      invZoom = shownZoom
      world.style.setProperty('--inv-zoom', String(1 / shownZoom))
    }
    const selecting = (): boolean => {
      const s = useSelectionStore.getState()
      return s.selected.size > 0 || s.gesture !== null
    }

    const write = (vp: Viewport, moving: boolean): void => {
      world.style.transform = `translate(${vp.x}px, ${vp.y}px) scale(${vp.zoom})`
      if (vp.zoom !== shownZoom) {
        shownZoom = vp.zoom
        if (!moving || selecting()) writeInvZoom()
        spacing = dotGridSpacing(vp.zoom)
        dots.style.inset = `${-spacing}px`
        dots.style.backgroundSize = `${spacing}px ${spacing}px`
      }
      const dx = wrap(dotLayerPosition(vp.x, spacing), spacing)
      const dy = wrap(dotLayerPosition(vp.y, spacing), spacing)
      dots.style.transform = `translate3d(${dx}px, ${dy}px, 0)`
      root.dataset.x = String(vp.x)
      root.dataset.y = String(vp.y)
      root.dataset.zoom = String(vp.zoom)
      // While moving, the world is its own compositor layer so frames are cheap. Once it
      // settles the hint is dropped, so text re-rasterizes crisply at the new zoom.
      if (!moving) return
      world.style.willChange = 'transform'
      clearTimeout(settle)
      settle = setTimeout(() => {
        world.style.willChange = ''
        writeInvZoom()
      }, SETTLE_MS)
    }

    write(useCanvasStore.getState().viewport, false)
    const offCanvas = useCanvasStore.subscribe((s, prev) => {
      if (s.viewport !== prev.viewport) write(s.viewport, true)
    })
    const offSelection = useSelectionStore.subscribe(() => {
      if (selecting()) writeInvZoom()
    })
    return () => {
      offCanvas()
      offSelection()
      clearTimeout(settle)
    }
  }, [rootRef, worldRef, dotsRef])
}
