import { useEffect, type RefObject } from 'react'
import { cameraGliding, useCanvasStore } from '@/stores/canvasStore'
import { reducedMotion } from '@/stores/motionStore'
import { panBy, wheelDeltaPx, wheelZoomFactor, zoomAt, type Viewport } from './Viewport'
import {
  addNotch,
  glideStep,
  isWheelNotch,
  throwGlide,
  type PanSample,
  type WheelGlide,
} from './wheelGlide'
import { setCanvasWheel } from './wheelForward'

/**
 * Pan and zoom input on the canvas element (PRODUCT §3.1, ARCHITECTURE §6). Wheel input works
 * over the whole canvas, floating controls and an open drawing included (`wheelForward.ts`);
 * drags only start on the board itself.
 *
 * - wheel pans; ctrl+wheel (also what a touchpad pinch sends) zooms around the cursor
 * - a middle-mouse drag pans, and so does a left drag in Hand mode or with space held
 *
 * Input events can arrive faster than the screen refreshes, so they're folded into one
 * viewport update per animation frame. A mouse wheel's notches glide over the next few frames
 * instead of jumping (`wheelGlide.ts`), and a drag-pan let go while moving coasts on; while
 * either runs the canvas has `data-gliding`. Pressing on the board stops it.
 */
/** True if the wheel is over a card editor that can still scroll that way. */
function scrollsItself(target: EventTarget | null, deltaY: number): boolean {
  if (!(target instanceof Element)) return false
  const box = target.closest<HTMLElement>('[data-card-editor]')
  if (!box || box.scrollHeight <= box.clientHeight) return false
  return deltaY < 0 ? box.scrollTop > 0 : box.scrollTop + box.clientHeight < box.scrollHeight
}

export function useViewportGestures(ref: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const store = useCanvasStore

    let pending: Viewport | null = null
    let glide: WheelGlide | null = null
    let frame = 0
    let lastFrame = 0

    const onFrame = (t: number): void => {
      frame = 0
      // A camera move (zoom to fit, a jump to a card) takes over from the wheel.
      if (glide && !pending && cameraGliding()) glide = null
      let vp = pending
      if (glide) {
        const dt = lastFrame ? Math.min(50, Math.max(1, t - lastFrame)) : 1000 / 60
        const step = glideStep(vp ?? store.getState().viewport, glide, dt)
        vp = step.viewport
        glide = step.rest
      }
      pending = null
      if (vp) store.getState().setViewport(vp)
      lastFrame = glide ? t : 0
      if (glide) frame = requestAnimationFrame(onFrame)
      else delete el.dataset.gliding
    }
    const schedule = (): void => {
      if (!frame) frame = requestAnimationFrame(onFrame)
    }
    const update = (fn: (vp: Viewport) => Viewport): void => {
      pending = fn(pending ?? store.getState().viewport)
      schedule()
    }
    const glideBy = (notch: Parameters<typeof addNotch>[1]): void => {
      glide = addNotch(glide, notch)
      el.dataset.gliding = 'true'
      schedule()
    }

    const local = (e: { clientX: number; clientY: number }) => {
      const r = el.getBoundingClientRect()
      return { x: e.clientX - r.left, y: e.clientY - r.top }
    }

    // Non-passive, so ctrl+wheel (pinch) can't zoom the page instead (ARCHITECTURE §2).
    const onWheel = (e: WheelEvent): void => {
      // A card being written in scrolls its own text (pinch still zooms).
      if (!e.ctrlKey && scrollsItself(e.target, e.deltaY)) return
      e.preventDefault()
      const page = el.clientHeight
      let dx = wheelDeltaPx(e.deltaX, e.deltaMode, page)
      let dy = wheelDeltaPx(e.deltaY, e.deltaMode, page)
      const notch = isWheelNotch(e) && !reducedMotion()
      if (e.ctrlKey) {
        const anchor = local(e)
        if (notch) glideBy({ zoomLog: Math.log(wheelZoomFactor(dy)), anchor })
        else update((vp) => zoomAt(vp, anchor, vp.zoom * wheelZoomFactor(dy)))
        return
      }
      // Shift+wheel on a mouse scrolls sideways.
      if (e.shiftKey && dx === 0) [dx, dy] = [dy, 0]
      if (notch) glideBy({ dx: -dx, dy: -dy })
      else update((vp) => panBy(vp, -dx, -dy))
    }

    let panPointer: number | null = null
    let last = { x: 0, y: 0 }
    let samples: PanSample[] = []

    const onPointerDown = (e: PointerEvent): void => {
      // The toolbar, zoom pill and top bar sit over the board but aren't part of it.
      if (e.target instanceof Element && e.target.closest('[data-canvas-chrome]')) return
      // A press catches a coasting board, as a hand would.
      if (glide?.tau) {
        glide = null
        delete el.dataset.gliding
      }
      const { tool, spaceHeld } = store.getState()
      const panButton = e.button === 1 || (e.button === 0 && (tool === 'hand' || spaceHeld))
      if (!panButton || panPointer !== null) return
      e.preventDefault()
      el.setPointerCapture(e.pointerId)
      panPointer = e.pointerId
      last = { x: e.clientX, y: e.clientY }
      samples = [{ ...last, t: e.timeStamp }]
      store.getState().setPanning(true)
    }

    const onPointerMove = (e: PointerEvent): void => {
      if (e.pointerId !== panPointer) return
      const dx = e.clientX - last.x
      const dy = e.clientY - last.y
      last = { x: e.clientX, y: e.clientY }
      samples.push({ ...last, t: e.timeStamp })
      if (samples.length > 12) samples.shift()
      update((vp) => panBy(vp, dx, dy))
    }

    const endPan = (e: PointerEvent): void => {
      if (e.pointerId !== panPointer) return
      panPointer = null
      if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId)
      store.getState().setPanning(false)
      const thrown = e.type === 'pointerup' && !reducedMotion() && throwGlide(samples, e.timeStamp)
      samples = []
      if (thrown) {
        glide = thrown
        el.dataset.gliding = 'true'
        schedule()
      }
    }

    // Stops Chromium's middle-click autoscroll.
    const onMouseDown = (e: MouseEvent): void => {
      if (e.button === 1) e.preventDefault()
    }

    el.addEventListener('wheel', onWheel, { passive: false })
    const unforward = setCanvasWheel(onWheel)
    el.addEventListener('pointerdown', onPointerDown)
    el.addEventListener('pointermove', onPointerMove)
    el.addEventListener('pointerup', endPan)
    el.addEventListener('pointercancel', endPan)
    el.addEventListener('mousedown', onMouseDown)
    return () => {
      el.removeEventListener('wheel', onWheel)
      unforward()
      el.removeEventListener('pointerdown', onPointerDown)
      el.removeEventListener('pointermove', onPointerMove)
      el.removeEventListener('pointerup', endPan)
      el.removeEventListener('pointercancel', endPan)
      el.removeEventListener('mousedown', onMouseDown)
      if (frame) cancelAnimationFrame(frame)
      // Lands where the glide was heading.
      let vp = pending
      while (glide) {
        const step = glideStep(vp ?? store.getState().viewport, glide, 1000)
        vp = step.viewport
        glide = step.rest
      }
      if (vp) store.getState().setViewport(vp)
      store.getState().setPanning(false)
    }
  }, [ref])
}
