import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { openDatabase, type DbHandle } from '../../../../src/main/db/client'
import { CanvasService } from '../../../../src/main/services/canvas'
import { DrawingsService, EMPTY_SCENE } from '../../../../src/main/services/drawings'
import type { CanvasItemInput, CanvasOp } from '../../../../src/shared/types'

let handle: DbHandle
let now = 1_000
let drawings: DrawingsService
let canvas: CanvasService

beforeEach(() => {
  handle = openDatabase(':memory:')
  now = 1_000
  drawings = new DrawingsService({ db: () => handle, now: () => now })
  canvas = new CanvasService({ db: () => handle, now: () => now })
})
afterEach(() => handle.close())

/** The start of a PNG: the signature and an IHDR chunk with this size (enough for its header). */
function png(width: number, height: number): Uint8Array {
  const bytes = new Uint8Array(33)
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13])
  bytes.set(
    [...'IHDR'].map((c) => c.charCodeAt(0)),
    12,
  )
  const view = new DataView(bytes.buffer)
  view.setUint32(16, width)
  view.setUint32(20, height)
  return bytes
}

const scene = JSON.stringify({
  elements: [{ id: 'r1', type: 'rectangle', x: 10, y: 20, width: 100, height: 60 }],
  appState: { viewBackgroundColor: '#09090B' },
  files: { f1: { id: 'f1', mimeType: 'image/png', dataURL: 'data:image/png;base64,AAAA' } },
})

const drawingCard = (id: string, drawingId: string, over: Partial<CanvasItemInput> = {}) =>
  ({
    op: 'create',
    item: {
      id,
      kind: 'drawing',
      refId: drawingId,
      url: null,
      title: null,
      x: 0,
      y: 0,
      w: 640,
      h: 420,
      z: 1,
      ...over,
    },
    drawing: { id: drawingId },
  }) satisfies CanvasOp

describe('DrawingsService', () => {
  it('creates an empty, untitled drawing that is not on the canvas', () => {
    const drawing = drawings.create()
    expect(drawing).toMatchObject({
      title: 'Untitled drawing',
      sceneJson: EMPTY_SCENE,
      thumbUrl: null,
      createdAt: 1_000,
      updatedAt: 1_000,
      deletedAt: null,
      onCanvas: false,
    })
    expect(drawings.create('  Kitchen shelf ').title).toBe('Kitchen shelf')
  })

  it('round-trips a saved scene and its thumbnail', () => {
    const { id } = drawings.create()
    now = 2_000
    const thumb = png(480, 320)
    const summary = drawings.save(id, scene, thumb)
    expect(summary.updatedAt).toBe(2_000)
    expect(summary.thumbUrl).toBe(`sprawl-file://thumb/${id}?v=2000`)

    const loaded = drawings.get(id)
    expect(loaded.sceneJson).toBe(scene)
    expect(JSON.parse(loaded.sceneJson)).toEqual(JSON.parse(scene))
    expect(drawings.thumb(id)).toEqual(thumb)
  })

  it('takes thumbnails up to 480px on the longest side, and no other kind of file', () => {
    const { id } = drawings.create()
    expect(() => drawings.save(id, scene, png(320, 480))).not.toThrow()
    expect(() => drawings.save(id, scene, png(481, 200))).toThrow(/480px/)
    expect(() => drawings.save(id, scene, png(200, 481))).toThrow(/480px/)
    expect(() => drawings.save(id, scene, Uint8Array.from([1, 2, 3]))).toThrow(/PNG/)
  })

  it('clears the thumbnail when a save has none (nothing drawn)', () => {
    const { id } = drawings.create()
    drawings.save(id, scene, png(10, 10))
    expect(drawings.save(id, EMPTY_SCENE, null).thumbUrl).toBeNull()
    expect(drawings.thumb(id)).toBeNull()
  })

  it("won't save or rename a deleted drawing", () => {
    const { id } = drawings.create()
    drawings.remove(id)
    expect(() => drawings.save(id, scene, null)).toThrow(/deleted/)
    expect(() => drawings.rename(id, 'x')).toThrow(/deleted/)
  })

  it('renames, and a blank title goes back to the default', () => {
    const { id } = drawings.create('First')
    expect(drawings.rename(id, '  Flow  ').title).toBe('Flow')
    expect(drawings.rename(id, '   ').title).toBe('Untitled drawing')
  })

  it('lists live drawings, the most recently edited first, with whether they are placed', () => {
    const a = drawings.create('A')
    now = 2_000
    const b = drawings.create('B')
    now = 3_000
    const c = drawings.create('C')
    now = 4_000
    drawings.save(a.id, scene, null)
    drawings.remove(c.id)
    canvas.placeDrawing(b.id, { x: 0, y: 0 })

    expect(drawings.list().map((d) => [d.title, d.onCanvas])).toEqual([
      ['A', false],
      ['B', true],
    ])
  })

  it('duplicates the title, scene and thumbnail without placing the copy', () => {
    const { id } = drawings.create('Flow')
    const thumb = png(100, 80)
    drawings.save(id, scene, thumb)
    canvas.placeDrawing(id, { x: 0, y: 0 })
    now = 5_000

    const copy = drawings.duplicate(id)
    expect(copy.id).not.toBe(id)
    expect(copy).toMatchObject({ title: 'Flow', sceneJson: scene, onCanvas: false })
    expect(copy.createdAt).toBe(5_000)
    expect(drawings.thumb(copy.id)).toEqual(thumb)

    drawings.remove(id)
    expect(() => drawings.duplicate(id)).toThrow(/missing/)
  })

  it('soft-deletes and restores', () => {
    const { id } = drawings.create()
    drawings.remove(id)
    expect(drawings.get(id).deletedAt).toBe(1_000)
    expect(drawings.list()).toEqual([])
    drawings.restore(id)
    expect(drawings.get(id).deletedAt).toBeNull()
    expect(() => drawings.remove('nope')).toThrow(/No such drawing/)
  })
})

describe('drawing cards', () => {
  it('creates a drawing together with its card, and undo removes both', () => {
    const { created } = canvas.apply([drawingCard('c1', 'd1')])
    expect(created[0]).toMatchObject({
      id: 'c1',
      kind: 'drawing',
      refId: 'd1',
      drawing: { title: 'Untitled drawing', updatedAt: 1_000, thumbUrl: null },
    })
    expect(drawings.get('d1').onCanvas).toBe(true)

    canvas.apply([{ op: 'delete', id: 'c1' }])
    expect(canvas.load()).toEqual([])
    expect(drawings.get('d1').deletedAt).toBe(1_000)
  })

  it('loads a card with its drawing title and versioned thumbnail', () => {
    canvas.apply([drawingCard('c1', 'd1')])
    now = 7_000
    drawings.save('d1', scene, png(48, 32))
    drawings.rename('d1', 'Onboarding flow')

    expect(canvas.load()).toEqual([
      expect.objectContaining({
        id: 'c1',
        drawing: {
          title: 'Onboarding flow',
          updatedAt: 7_000,
          thumbUrl: 'sprawl-file://thumb/d1?v=7000',
        },
      }),
    ])
  })

  it('hides the card of a drawing deleted from the List, until it is restored', () => {
    canvas.apply([drawingCard('c1', 'd1')])
    drawings.remove('d1')
    expect(canvas.load()).toEqual([])
    drawings.restore('d1')
    expect(canvas.load().map((i) => i.id)).toEqual(['c1'])
  })

  it('restores a deleted card with its drawing', () => {
    const op = drawingCard('c1', 'd1')
    canvas.apply([op])
    canvas.apply([{ op: 'delete', id: 'c1' }])
    const { created } = canvas.apply([{ op: 'restore', item: op.item }])
    expect(created[0]?.drawing?.title).toBe('Untitled drawing')
    expect(drawings.get('d1').deletedAt).toBeNull()
  })

  it('places a drawing at the default size, centered and snapped, and keeps an existing card', () => {
    const { id } = drawings.create()
    const card = canvas.placeDrawing(id, { x: 1_000, y: 500 })
    expect(card).toMatchObject({ kind: 'drawing', refId: id, x: 680, y: 288, w: 640, h: 420 })
    expect(card.drawing?.title).toBe('Untitled drawing')
    expect(canvas.placeDrawing(id, { x: 0, y: 0 }).id).toBe(card.id)
  })

  it("won't place a deleted or missing drawing", () => {
    const { id } = drawings.create()
    drawings.remove(id)
    expect(() => canvas.placeDrawing(id, { x: 0, y: 0 })).toThrow(/missing drawing/)
    expect(() => canvas.placeDrawing('nope', { x: 0, y: 0 })).toThrow(/missing drawing/)
  })
})
