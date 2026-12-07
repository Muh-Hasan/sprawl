import { DRAWING_CARD, DRAWING_DEFAULT_TITLE, NOTE_CARD, SNAP_GRID } from '@shared/constants'
import type {
  CanvasItem,
  CanvasItemInput,
  CanvasItemPatch,
  CanvasOp,
  CanvasRect,
  CardDrawing,
  CardNote,
  NewNote,
} from '@shared/types'

/**
 * Pure canvas-op logic (ARCHITECTURE §5–6): the optimistic local copy of what main stores, the
 * inverse of a batch (for undo and redo), and the snap and resize math.
 */

export type Items = ReadonlyMap<string, CanvasItem>

/** Note card sizes (UI_SPEC §4.5). The height is a floor: the card grows to fit its content. */
export const NOTE_SIZE = { ...NOTE_CARD, minW: 160, maxW: 480, minH: 64, maxH: 320 } as const

/**
 * Image card sizes (UI_SPEC §4.7): a new card's longest side is 320, and a resize keeps the
 * image's aspect ratio with each side between 48 and 2,000.
 */
export const IMAGE_SIZE = { longest: 320, min: 48, max: 2000 } as const

/** A new image card's size: the image's aspect ratio, longest side 320 (4:3 when unknown). */
export function imageCardSize(natural: { width: number; height: number } | null): {
  w: number
  h: number
} {
  const { longest } = IMAGE_SIZE
  if (!natural || natural.width <= 0 || natural.height <= 0) return { w: longest, h: 240 }
  const ratio = natural.width / natural.height
  const fit = (v: number) => Math.max(IMAGE_SIZE.min, Math.round(v))
  return ratio >= 1
    ? { w: longest, h: fit(longest / ratio) }
    : { w: fit(longest * ratio), h: longest }
}

/**
 * Drawing card sizes (UI_SPEC §4.6): a click with the Drawing tool makes a 640×420 area, and a
 * drag or a resize keeps each side within these limits.
 */
export const DRAWING_SIZE = {
  ...DRAWING_CARD,
  minW: 200,
  maxW: 2000,
  minH: 140,
  maxH: 2000,
} as const

/** A link card's size (UI_SPEC §4.8). It isn't resized. */
export const LINK_SIZE = { w: 260, h: 60 } as const

/**
 * A link card with a preview image (UI_SPEC §4.8): as wide as a compact one, the image 136 tall
 * (the 1.91:1 of a preview image) over the text.
 */
export const LINK_RICH_W = 260
export const LINK_IMAGE_H = 136

/**
 * A link card's size for its preview: the rich card when the page has an image (taller when it
 * has a description too), else the compact one.
 */
export function linkSize(
  preview: { imageUrl: string | null; description: string | null } | null | undefined,
): {
  w: number
  h: number
} {
  if (!preview?.imageUrl) return LINK_SIZE
  // 10 + label 18 + (2 + two lines of 16) + 8 + domain 16 + 10
  return { w: LINK_RICH_W, h: LINK_IMAGE_H + (preview.description ? 96 : 62) }
}

/** Moves and resizes snap to the 8px grid unless Alt is held (PRODUCT §3.1). */
export { SNAP_GRID }

/** A duplicate lands this far down and right of its original. */
export const DUPLICATE_OFFSET = 24

/** The card fields a client sends, without the ones main sets. */
export function inputOf(item: CanvasItem): CanvasItemInput {
  const { id, kind, refId, url, title, x, y, w, h, z } = item
  return { id, kind, refId, url, title, x, y, w, h, z }
}

/** The note a card shows, looked up when a card comes back (restore) or is copied. */
export type NoteLookup = (noteId: string) => CardNote | undefined

/** The same for a drawing card's drawing. */
export type DrawingLookup = (drawingId: string) => CardDrawing | undefined

/** What the card of a new note shows: blank, a paste's text, or a copy (not the due date). */
export function newCardNote(note: NewNote, source?: CardNote): CardNote {
  return {
    title: note.title,
    color: note.color,
    preview: note.body ?? source?.preview ?? '',
    checkTotal: source?.checkTotal ?? 0,
    checkDone: source?.checkDone ?? 0,
    attachCount: note.file ? 1 : (source?.attachCount ?? 0),
    linkCount: source?.linkCount ?? 0,
    dueDay: null,
    dueTime: null,
    doneAt: null,
    pinnedAt: null,
  }
}

/** Applies one op to `items` in place. */
function applyOp(
  items: Map<string, CanvasItem>,
  op: CanvasOp,
  now: number,
  notes: NoteLookup,
  drawings: DrawingLookup,
) {
  switch (op.op) {
    case 'create': {
      const { note, drawing } = op
      const cardNote = note && newCardNote(note, note.copyOf ? notes(note.copyOf) : undefined)
      const cardDrawing: CardDrawing | undefined = drawing && {
        title: drawing.title ?? DRAWING_DEFAULT_TITLE,
        updatedAt: now,
        thumbUrl: null,
      }
      items.set(op.item.id, {
        ...op.item,
        createdAt: now,
        updatedAt: now,
        note: cardNote,
        drawing: cardDrawing,
      })
      break
    }
    case 'restore': {
      const { refId, kind } = op.item
      const note = refId === null || kind !== 'note' ? undefined : notes(refId)
      const drawing = refId === null || kind !== 'drawing' ? undefined : drawings(refId)
      items.set(op.item.id, { ...op.item, createdAt: now, updatedAt: now, note, drawing })
      break
    }
    case 'update': {
      const item = items.get(op.id)
      if (item) items.set(op.id, { ...item, ...op.patch, updatedAt: now })
      break
    }
    case 'setColor': {
      const item = items.get(op.id)
      if (item?.note) items.set(op.id, { ...item, note: { ...item.note, color: op.color } })
      break
    }
    case 'setDone': {
      const item = items.get(op.id)
      if (!item?.note || (item.note.doneAt !== null) === op.done) break
      items.set(op.id, { ...item, note: { ...item.note, doneAt: op.done ? now : null } })
      break
    }
    case 'delete':
      items.delete(op.id)
      break
  }
}

/** Applies ops to a copy of `items` (the optimistic local copy of what main will store). */
export function reduceOps(
  items: Items,
  ops: readonly CanvasOp[],
  now = Date.now(),
  notes: NoteLookup = () => undefined,
  drawings: DrawingLookup = () => undefined,
): Items {
  const next = new Map(items)
  for (const op of ops) applyOp(next, op, now, notes, drawings)
  return next
}

/** The op that undoes `op`, given the items just before it ran (null if it changes nothing). */
function invertOp(items: Items, op: CanvasOp): CanvasOp | null {
  switch (op.op) {
    case 'create':
    case 'restore':
      return { op: 'delete', id: op.item.id }
    case 'delete': {
      const item = items.get(op.id)
      return item ? { op: 'restore', item: inputOf(item) } : null
    }
    case 'update': {
      const item = items.get(op.id)
      if (!item) return null
      const patch: Record<string, unknown> = {}
      for (const key of Object.keys(op.patch) as (keyof CanvasItemPatch)[]) patch[key] = item[key]
      return { op: 'update', id: op.id, patch: patch as CanvasItemPatch }
    }
    case 'setColor': {
      const color = items.get(op.id)?.note?.color
      return color ? { op: 'setColor', id: op.id, color } : null
    }
    case 'setDone': {
      const note = items.get(op.id)?.note
      if (!note || (note.doneAt !== null) === op.done) return null
      return { op: 'setDone', id: op.id, done: !op.done }
    }
  }
}

/**
 * The batch that undoes `ops` when applied after them. Each op is inverted against the state
 * just before it ran, so a batch that touches one card twice still inverts correctly.
 */
export function invertOps(items: Items, ops: readonly CanvasOp[]): CanvasOp[] {
  const state = new Map(items)
  const inverse: CanvasOp[] = []
  for (const op of ops) {
    const inv = invertOp(state, op)
    if (inv) inverse.push(inv)
    applyOp(
      state,
      op,
      0,
      () => undefined,
      () => undefined,
    )
  }
  return inverse.reverse()
}

export function snapTo(value: number, grid = SNAP_GRID): number {
  return Math.round(value / grid) * grid
}

/**
 * A move of (dx, dy), snapped so `anchor` (the grabbed card's top-left) lands on the grid. Every
 * selected card moves by the same delta, so their spacing never changes.
 */
export function snapMove(
  anchor: { x: number; y: number },
  dx: number,
  dy: number,
  snap: boolean,
): { dx: number; dy: number } {
  if (!snap) return { dx, dy }
  return { dx: snapTo(anchor.x + dx) - anchor.x, dy: snapTo(anchor.y + dy) - anchor.y }
}

export type Corner = 'nw' | 'ne' | 'sw' | 'se'
export const CORNERS: readonly Corner[] = ['nw', 'ne', 'sw', 'se']

export interface SizeLimits {
  minW: number
  maxW: number
  minH: number
  maxH: number
}

/** One axis of a resize: the dragged edge moves, the opposite edge stays put. */
function resizeAxis(
  start: number,
  size: number,
  delta: number,
  movesStart: boolean,
  min: number,
  max: number,
  snap: boolean,
): [number, number] {
  if (movesStart) {
    const end = start + size
    let edge = start + delta
    if (snap) edge = snapTo(edge)
    const next = Math.min(max, Math.max(min, end - edge))
    return [end - next, next]
  }
  let edge = start + size + delta
  if (snap) edge = snapTo(edge)
  return [start, Math.min(max, Math.max(min, edge - start))]
}

/** The rect after dragging `corner` by (dx, dy), within `limits`, with the far corner fixed. */
export function resizeRect(
  rect: CanvasRect,
  corner: Corner,
  dx: number,
  dy: number,
  limits: SizeLimits,
  snap: boolean,
): CanvasRect {
  const [x, w] = resizeAxis(rect.x, rect.w, dx, corner[1] === 'w', limits.minW, limits.maxW, snap)
  const [y, h] = resizeAxis(rect.y, rect.h, dy, corner[0] === 'n', limits.minH, limits.maxH, snap)
  return { x, y, w, h }
}

/**
 * A resize that keeps the rect's aspect ratio (an image card): the dragged corner follows
 * whichever axis moved further, the other follows the ratio, and the far corner stays put.
 * Each side stays within `IMAGE_SIZE`; snapping moves the dragged corner's x onto the grid.
 */
export function resizeKeepingRatio(
  rect: CanvasRect,
  corner: Corner,
  dx: number,
  dy: number,
  snap: boolean,
): CanvasRect {
  const ratio = rect.w / rect.h
  const west = corner[1] === 'w'
  const north = corner[0] === 'n'
  const growX = west ? -dx : dx
  const growY = north ? -dy : dy
  let w = Math.abs(growX) >= Math.abs(growY * ratio) ? rect.w + growX : (rect.h + growY) * ratio
  if (snap) {
    const edge = west ? rect.x + rect.w - w : rect.x + w
    w = west ? rect.x + rect.w - snapTo(edge) : snapTo(edge) - rect.x
  }
  const { min, max } = IMAGE_SIZE
  w = Math.min(w, max, max * ratio)
  w = Math.max(w, min, min * ratio)
  const h = w / ratio
  return {
    x: west ? rect.x + rect.w - w : rect.x,
    y: north ? rect.y + rect.h - h : rect.y,
    w,
    h,
  }
}

/**
 * The card drawn with the Note or Drawing tool from `a` to `b` (world), within `limits` (the
 * note's by default). It grows from the corner where the drag started, whichever way it goes.
 */
export function drawnNoteRect(
  a: { x: number; y: number },
  b: { x: number; y: number },
  snap: boolean,
  limits: SizeLimits = NOTE_SIZE,
): CanvasRect {
  const s = (v: number) => (snap ? snapTo(v) : v)
  const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))
  const ax = s(a.x)
  const ay = s(a.y)
  const w = clamp(Math.abs(s(b.x) - ax), limits.minW, limits.maxW)
  const h = clamp(Math.abs(s(b.y) - ay), limits.minH, limits.maxH)
  return { x: b.x < a.x ? ax - w : ax, y: b.y < a.y ? ay - h : ay, w, h }
}

/** True if two rects overlap (touching edges don't count). */
export function intersects(a: CanvasRect, b: CanvasRect): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
}

/** The rect spanned by two points (a marquee drag), in either direction. */
export function rectFromPoints(a: { x: number; y: number }, b: { x: number; y: number }) {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    w: Math.abs(a.x - b.x),
    h: Math.abs(a.y - b.y),
  }
}

/** The top of the stack: one above the highest card. */
export function topZ(items: Iterable<CanvasItem>): number {
  let max = 0
  for (const item of items) max = Math.max(max, item.z)
  return max + 1
}

/**
 * Ops that move `ids` to the front (or back) of the stack, keeping their order among
 * themselves. Nothing changes if they're already there.
 */
export function restackOps(items: Items, ids: Iterable<string>, to: 'front' | 'back'): CanvasOp[] {
  const chosen = new Set(ids)
  const moving = [...items.values()].filter((i) => chosen.has(i.id)).sort((a, b) => a.z - b.z)
  const otherZs = [...items.values()].filter((i) => !chosen.has(i.id)).map((i) => i.z)
  if (moving.length === 0 || otherZs.length === 0) return []
  const lowest = moving[0]!.z
  const highest = moving.at(-1)!.z
  let start: number
  if (to === 'front') {
    const top = Math.max(...otherZs)
    if (lowest > top) return []
    start = top + 1
  } else {
    const bottom = Math.min(...otherZs)
    if (highest < bottom) return []
    start = bottom - moving.length
  }
  return moving.map((item, i) => ({ op: 'update', id: item.id, patch: { z: start + i } }))
}
