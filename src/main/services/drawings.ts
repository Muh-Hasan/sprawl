import { desc, eq, isNull, sql } from 'drizzle-orm'
import { nanoid } from 'nanoid'
import { thumbUrl } from '@shared/attachments'
import { DRAWING_DEFAULT_TITLE, DRAWING_THUMB_PX } from '@shared/constants'
import type { CardDrawing, Drawing, DrawingSummary, NewDrawing } from '@shared/types'
import type { DbHandle } from '../db/client'
import { drawings } from '../db/schema'
import { imageSize } from './imageSize'
import { refreshReferrers } from './refs'

/** A new drawing's scene: nothing drawn yet. */
export const EMPTY_SCENE = JSON.stringify({ elements: [], appState: {}, files: {} })

export interface DrawingsDeps {
  /** The open vault's database, or null before onboarding. */
  db: () => DbHandle | null
  now?: () => number
}

type DrawingRow = typeof drawings.$inferSelect

/** Whether the drawing has a card on the canvas. */
const ON_CANVAS = sql<number>`EXISTS (SELECT 1 FROM canvas_items
  WHERE canvas_items.kind = 'drawing' AND canvas_items.ref_id = drawings.id)`

/** The columns a summary needs: everything but the scene and the thumbnail bytes. */
const SUMMARY_FIELDS = {
  id: drawings.id,
  title: drawings.title,
  createdAt: drawings.createdAt,
  updatedAt: drawings.updatedAt,
  hasThumb: sql<number>`${drawings.thumbPng} IS NOT NULL`,
  onCanvas: ON_CANVAS,
}

/**
 * Drawings (ARCHITECTURE §4–5, PRODUCT §3.5): Excalidraw scenes with a title and a thumbnail.
 * The Drawing tool creates a drawing together with its card through `canvas.apply`; these calls
 * are for editing it and for the List's Drawings grid.
 */
export class DrawingsService {
  private readonly now: () => number

  constructor(private readonly deps: DrawingsDeps) {
    this.now = deps.now ?? Date.now
  }

  private handle(): DbHandle {
    const handle = this.deps.db()
    if (!handle) throw new Error('No vault is open')
    return handle
  }

  /** Every live drawing, the most recently edited first. */
  list(): DrawingSummary[] {
    const { db } = this.handle()
    return db
      .select(SUMMARY_FIELDS)
      .from(drawings)
      .where(isNull(drawings.deletedAt))
      .orderBy(desc(drawings.updatedAt), desc(drawings.createdAt))
      .all()
      .map(toSummary)
  }

  /** The drawing, deleted or not, with its scene. Throws if there's no such drawing. */
  get(id: string): Drawing {
    const { db } = this.handle()
    const row = db
      .select({
        ...SUMMARY_FIELDS,
        sceneJson: drawings.sceneJson,
        deletedAt: drawings.deletedAt,
      })
      .from(drawings)
      .where(eq(drawings.id, id))
      .get()
    if (!row) throw new Error(`No such drawing (${id})`)
    return { ...toSummary(row), sceneJson: row.sceneJson, deletedAt: row.deletedAt }
  }

  /** An empty drawing that isn't on the canvas (the List's New drawing tile). */
  create(title?: string): Drawing {
    const id = nanoid()
    insertDrawing(this.handle(), { id, title }, this.now())
    return this.get(id)
  }

  /** A copy of the title, scene and thumbnail, not placed on the canvas. */
  duplicate(id: string): Drawing {
    const { sqlite } = this.handle()
    const copy = nanoid()
    const now = this.now()
    const result = sqlite
      .prepare(
        `INSERT INTO drawings (id, title, scene_json, thumb_png, created_at, updated_at)
         SELECT ?, title, scene_json, thumb_png, ?, ? FROM drawings
         WHERE id = ? AND deleted_at IS NULL`,
      )
      .run(copy, now, now, id)
    if (result.changes === 0) throw new Error(`Can't copy a missing drawing (${id})`)
    return this.get(copy)
  }

  /**
   * Saves the scene and its thumbnail (null when there's nothing drawn to show). The thumbnail
   * must be a PNG at most `DRAWING_THUMB_PX` on its longest side. A deleted drawing can't be saved.
   */
  save(id: string, sceneJson: string, thumb: Uint8Array | null): DrawingSummary {
    if (thumb) assertThumb(thumb)
    this.write(id, { sceneJson, thumbPng: thumb ? Buffer.from(thumb) : null })
    return this.summary(id)
  }

  /**
   * A blank title goes back to "Untitled drawing". The notes linking to the drawing get the new
   * title in their plain text.
   */
  rename(id: string, title: string): DrawingSummary {
    const handle = this.handle()
    handle.sqlite.transaction(() => {
      this.write(id, { title: title.trim() || DRAWING_DEFAULT_TITLE })
      refreshReferrers(handle, { kind: 'drawing', id })
    })()
    return this.summary(id)
  }

  /** Soft delete (its card stays, hidden, so undo brings both back); purged after 30 days. */
  remove(id: string): void {
    this.setDeleted(id, this.now())
  }

  restore(id: string): void {
    this.setDeleted(id, null)
  }

  /** The thumbnail PNG, for the `sprawl-file://thumb/<id>` route. */
  thumb(id: string): Uint8Array | null {
    const handle = this.deps.db()
    if (!handle) return null
    const row = handle.db
      .select({ png: drawings.thumbPng })
      .from(drawings)
      .where(eq(drawings.id, id))
      .get()
    return row?.png ? new Uint8Array(row.png) : null
  }

  private summary(id: string): DrawingSummary {
    const { db } = this.handle()
    const row = db.select(SUMMARY_FIELDS).from(drawings).where(eq(drawings.id, id)).get()
    if (!row) throw new Error(`No such drawing (${id})`)
    return toSummary(row)
  }

  private write(
    id: string,
    patch: Partial<Pick<DrawingRow, 'title' | 'sceneJson' | 'thumbPng'>>,
  ): void {
    const { db } = this.handle()
    const row = db
      .update(drawings)
      .set({ ...patch, updatedAt: this.now() })
      .where(sql`${drawings.id} = ${id} AND ${drawings.deletedAt} IS NULL`)
      .returning({ id: drawings.id })
      .get()
    if (!row) throw new Error(`No such drawing, or it was deleted (${id})`)
  }

  private setDeleted(id: string, deletedAt: number | null): void {
    const { db } = this.handle()
    const row = db
      .update(drawings)
      .set({ deletedAt, updatedAt: this.now() })
      .where(eq(drawings.id, id))
      .returning({ id: drawings.id })
      .get()
    if (!row) throw new Error(`No such drawing (${id})`)
  }
}

/** Inserts an empty drawing. Call it inside the transaction that makes its card, if any. */
export function insertDrawing(handle: DbHandle, drawing: NewDrawing, now: number): void {
  handle.db
    .insert(drawings)
    .values({
      id: drawing.id,
      title: drawing.title?.trim() || DRAWING_DEFAULT_TITLE,
      sceneJson: EMPTY_SCENE,
      createdAt: now,
      updatedAt: now,
    })
    .run()
}

/** What a drawing card shows of its drawing, or undefined for a drawing that's gone. */
export function cardDrawing(handle: DbHandle, id: string): CardDrawing | undefined {
  const row = handle.db
    .select({
      title: drawings.title,
      updatedAt: drawings.updatedAt,
      hasThumb: sql<number>`${drawings.thumbPng} IS NOT NULL`,
    })
    .from(drawings)
    .where(eq(drawings.id, id))
    .get()
  return row ? toCardDrawing(id, row) : undefined
}

export function toCardDrawing(
  id: string,
  row: { title: string; updatedAt: number; hasThumb: number },
): CardDrawing {
  return {
    title: row.title,
    updatedAt: row.updatedAt,
    thumbUrl: row.hasThumb ? thumbUrl(id, row.updatedAt) : null,
  }
}

function toSummary(row: {
  id: string
  title: string
  createdAt: number
  updatedAt: number
  hasThumb: number
  onCanvas: number
}): DrawingSummary {
  return {
    id: row.id,
    title: row.title,
    thumbUrl: row.hasThumb ? thumbUrl(row.id, row.updatedAt) : null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    onCanvas: row.onCanvas === 1,
  }
}

/** A thumbnail is a PNG no bigger than `DRAWING_THUMB_PX` on its longest side. */
function assertThumb(png: Uint8Array): void {
  const size = imageSize(png)
  const isPng = png[0] === 0x89 && png[1] === 0x50 && png[2] === 0x4e && png[3] === 0x47
  if (!isPng || !size) throw new Error('A drawing thumbnail must be a PNG')
  if (Math.max(size.width, size.height) > DRAWING_THUMB_PX) {
    throw new Error(`A drawing thumbnail is at most ${DRAWING_THUMB_PX}px on its longest side`)
  }
}
