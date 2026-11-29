import { nanoid } from 'nanoid'
import { toast } from 'sonner'
import { create } from 'zustand'
import { cascadeSpot } from '@shared/placement'
import type { CanvasRect } from '@shared/types'
import { pastedUrl } from '@/lib/urls'
import { shownItems, useCanvasStore } from '@/stores/canvasStore'
import { useSelectionStore } from '@/stores/selectionStore'
import { createNoteFromText, viewCenter } from './actions'
import { revealRect } from './camera'
import { markFresh } from './fresh'
import { LINK_SIZE, snapTo, topZ } from './ops'
import { pointerWorld } from './pointer'
import type { Point } from './Viewport'

/**
 * Link cards (UI_SPEC §4.8): a URL pasted or dropped on the canvas, or typed into the card the
 * Link tool (L) places. Each change is one `canvas.apply` batch, so one Ctrl+Z undoes it.
 */

const canvas = () => useCanvasStore.getState()

interface LinkDraftState {
  /** Where the Link tool was clicked: a card asking for a URL there (world px), or null. */
  rect: CanvasRect | null
  open(rect: CanvasRect): void
  close(): void
}

export const useLinkDraft = create<LinkDraftState>()((set) => ({
  rect: null,
  open: (rect) => set({ rect }),
  close: () => set({ rect: null }),
}))

/** A link card's rect centered on `at` (world), snapped like every new card. */
export function linkRectAt(at: Point): CanvasRect {
  const place = (v: number) => (canvas().snap ? snapTo(v) : Math.round(v))
  return { x: place(at.x - LINK_SIZE.w / 2), y: place(at.y - LINK_SIZE.h / 2), ...LINK_SIZE }
}

/** Creates a link card in `rect` (world), selects it and glides the view to it if need be. */
export function createLinkIn(rect: CanvasRect, url: string): string {
  const { items, apply } = canvas()
  const id = nanoid()
  markFresh(id)
  apply([
    {
      op: 'create',
      item: { id, kind: 'link', refId: null, url, title: null, ...rect, z: topZ(items.values()) },
    },
  ])
  useSelectionStore.getState().select([id])
  revealRect(rect)
  return id
}

/**
 * Creates a link card centered on `at`. A paste or drop onto a card fans out 40px down and
 * right of it, as pasted notes do.
 */
export function createLinkAt(url: string, at: Point): string {
  const start = linkRectAt(at)
  return createLinkIn({ ...start, ...cascadeSpot(start, shownItems().values()) }, url)
}

/** Opens a link card's URL in the browser (Ctrl+click, the card's open button, the menu). */
export function openLink(url: string): void {
  window.sprawl.app.openExternal(url).catch((err: unknown) => {
    console.error('[canvas] open link failed', err)
    toast.error(`Couldn't open that link.`)
  })
}

/** Sets a link card's label; an empty one goes back to showing the address. */
export function setLinkLabel(itemId: string, label: string): void {
  const item = canvas().items.get(itemId)
  if (item?.kind !== 'link') return
  const title = label.replace(/\s+/g, ' ').trim() || null
  if (title === item.title) return
  canvas().apply([{ op: 'update', id: itemId, patch: { title } }])
}

/**
 * Text pasted on the canvas (Ctrl+V, the menu's Paste): a link becomes a link card, anything
 * else a note. It lands at `at` (else under the pointer or in the middle of the view), fanning
 * out from a card already there.
 */
export function pasteText(text: string, at?: Point): void {
  const url = pastedUrl(text)
  if (url) createLinkAt(url, at ?? pointerWorld() ?? viewCenter())
  else createNoteFromText(text, at)
}
