import type { Page } from '@playwright/test'
import type { CanvasItem } from '../../src/shared/types'
import { expect, test } from './fixtures'
import { CanvasPage } from './pages/CanvasPage'

/** The drawing cards as main has stored them. */
async function storedDrawings(canvas: CanvasPage): Promise<CanvasItem[]> {
  return (await canvas.stored()).filter((i) => i.kind === 'drawing')
}

/** The elements in a drawing's saved scene that aren't deleted. */
async function savedElements(page: Page, drawingId: string): Promise<{ type: string }[]> {
  return page.evaluate(async (id) => {
    const drawing = await self.sprawl.drawings.get(id)
    const scene = JSON.parse(drawing.sceneJson) as {
      elements?: { type: string; isDeleted?: boolean }[]
    }
    return (scene.elements ?? []).filter((el) => !el.isDeleted)
  }, drawingId)
}

type Pt = { x: number; y: number }

/** Drags from one page point to another, drawing with the current tool. */
async function drawBetween(page: Page, from: Pt, to: Pt): Promise<void> {
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(to.x, to.y, { steps: 12 })
  await page.mouse.up()
}

/** Expects a page box to start at `x, y` and be `w × h`, give or take a few px. */
function expectBox(
  box: { x: number; y: number; width: number; height: number } | null,
  want: { x: number; y: number; w: number; h: number },
  slack = 3,
): void {
  expect(box).not.toBeNull()
  expect(Math.abs(box!.x - want.x), `x ${box!.x} vs ${want.x}`).toBeLessThanOrEqual(slack)
  expect(Math.abs(box!.y - want.y), `y ${box!.y} vs ${want.y}`).toBeLessThanOrEqual(slack)
  expect(Math.abs(box!.width - want.w), `w ${box!.width} vs ${want.w}`).toBeLessThanOrEqual(slack)
  expect(Math.abs(box!.height - want.h), `h ${box!.height} vs ${want.h}`).toBeLessThanOrEqual(slack)
}

/** A drawing card's thumbnail area on the page for a rectangle drawn from `a` to `b` at 100%. */
function thumbAreaOf(a: Pt, b: Pt): { x: number; y: number; w: number; h: number } {
  return { x: a.x - 16, y: a.y - 16, w: b.x - a.x + 32, h: b.y - a.y + 32 }
}

test.describe('drawings on the canvas', () => {
  let canvas: CanvasPage
  test.beforeEach(async ({ window }) => {
    canvas = new CanvasPage(window)
    await canvas.ready()
  })

  test('D opens a drawing over the whole canvas at once; the card snaps to what was drawn', async ({
    window: page,
    consoleProblems,
  }) => {
    // Nothing reaches the network: Excalidraw and its fonts come from the app itself.
    const requests: string[] = []
    page.on('request', (r) => requests.push(r.url()))

    // Up and left of the empty canvas's start tiles, which take presses of their own.
    const from = await canvas.background()
    await page.mouse.click(from.x, from.y)
    const editor = page.getByTestId('drawing-editor')

    // D opens a drawing straight away. Leaving it with nothing drawn leaves nothing behind: no
    // card, no drawing, no undo step.
    await page.keyboard.press('KeyD')
    await expect(page.getByTestId('drawing-tool-pen')).toHaveAttribute('aria-pressed', 'true')
    await expect.poll(async () => (await storedDrawings(canvas)).length).toBe(1)
    await page.keyboard.press('Escape')
    await expect(editor).toHaveCount(0)
    await expect.poll(async () => (await storedDrawings(canvas)).length).toBe(0)
    await expect(page.getByTestId('drawing-card')).toHaveCount(0)
    await page.keyboard.press('Control+KeyZ')
    await expect(page.getByTestId('drawing-card')).toHaveCount(0)

    // The drawing and its card are made together; the drawing covers the canvas under its top
    // bar, and the canvas's own controls step aside.
    await page.keyboard.press('KeyD')
    await expect(editor).toBeVisible()
    await expect(page.getByTestId('tool-select')).toHaveAttribute('data-active', 'true')
    await expect.poll(async () => (await storedDrawings(canvas)).length).toBe(1)
    const [item] = await storedDrawings(canvas)
    expect(item).toMatchObject({ w: 640, h: 420 })
    const drawingId = item!.refId!
    const root = (await canvas.root.boundingBox())!
    const bar = (await page.locator('[data-canvas-top-bar]').boundingBox())!
    expectBox(await editor.boundingBox(), {
      x: root.x,
      y: bar.y + bar.height,
      w: root.width,
      h: root.y + root.height - bar.y - bar.height,
    })
    await expect(page.getByTestId('canvas')).toHaveAttribute('data-drawing', 'true')
    await expect(page.getByTestId('canvas-toolbar')).toHaveCSS('opacity', '0')
    // A new drawing starts with the pen.
    await expect(page.getByTestId('drawing-tool-pen')).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByTestId('drawing-ink-white')).toHaveAttribute('aria-pressed', 'true')

    // A rectangle, drawn partly outside the area that was dragged out.
    await page.getByTestId('drawing-tool-rect').click()
    await expect(page.getByTestId('drawing-tool-rect')).toHaveAttribute('aria-pressed', 'true')
    const a = { x: from.x + 300, y: from.y + 140 }
    const b = { x: from.x + 620, y: from.y + 360 }
    await drawBetween(page, a, b)

    // A press outside the drawing (the sidebar) ends it: the card snaps around the rectangle,
    // right where it was drawn, with the new thumbnail at its own size.
    const sidebar = (await page.getByTestId('sidebar').boundingBox())!
    await page.mouse.click(sidebar.x + 12, sidebar.y + sidebar.height / 2)
    await expect(editor).toHaveCount(0)
    const card = page.getByTestId('drawing-card')
    const thumb = card.getByTestId('drawing-card-thumb')
    await expect(thumb).toBeVisible()
    await expect(thumb).toHaveAttribute('src', new RegExp(`^sprawl-file://thumb/${drawingId}\\?v=`))
    const area = thumbAreaOf(a, b)
    expectBox(await thumb.boundingBox(), area)
    expectBox(await card.boundingBox(), {
      x: area.x - 7,
      y: area.y - 7,
      w: area.w + 14,
      h: area.h + 14 + 34,
    })
    const size = await thumb.evaluate(async (img: HTMLImageElement) => {
      await img.decode()
      return { w: img.naturalWidth, h: img.naturalHeight }
    })
    expect(Math.abs(size.w - area.w)).toBeLessThanOrEqual(3)
    expect(Math.abs(size.h - area.h)).toBeLessThanOrEqual(3)
    expect((await savedElements(page, drawingId)).map((el) => el.type)).toEqual(['rectangle'])
    await expect(page.getByTestId('canvas-toolbar')).toHaveCSS('opacity', '1')

    expect(
      requests.filter((url) => !/^(file|sprawl-file|data|blob):/.test(url)),
      'requests that left the app',
    ).toEqual([])
    expect(consoleProblems).toEqual([])
  })

  test('the canvas pans and zooms while drawing, and the drawing moves with it', async ({
    window: page,
    consoleProblems,
  }) => {
    // The toolbar's Drawing opens a drawing at once, in the middle of the view.
    await page.getByTestId('tool-drawing').click()
    const at = await canvas.center()
    await expect(page.getByTestId('drawing-tool-pen')).toHaveAttribute('aria-pressed', 'true')

    // The wheel pans the canvas, not Excalidraw on its own.
    const before = await canvas.viewport()
    await page.mouse.move(at.x, at.y)
    await page.mouse.wheel(0, 120)
    await canvas.settled()
    await expect.poll(async () => (await canvas.viewport()).y).toBeLessThan(before.y - 50)
    const panned = await canvas.viewport()
    expect(panned.x).toBe(before.x)

    // A rectangle drawn there lands under the strokes in the world, wherever the view is.
    await page.getByTestId('drawing-tool-rect').click()
    const a = { x: at.x - 100, y: at.y - 60 }
    const b = { x: at.x + 100, y: at.y + 60 }
    await drawBetween(page, a, b)
    await page.getByTestId('drawing-done').click()
    await expect(page.getByTestId('drawing-editor')).toHaveCount(0)
    const thumb = page.getByTestId('drawing-card').getByTestId('drawing-card-thumb')
    await expect(thumb).toBeVisible()
    expectBox(await thumb.boundingBox(), thumbAreaOf(a, b))

    // Zooming the canvas while drawing keeps the scene on it: reopened at 200%, a press at the
    // middle of the card's thumbnail is the middle of the rectangle.
    await page.getByTestId('drawing-card').getByTestId('drawing-card-title').dblclick()
    await expect(page.getByTestId('drawing-tool-select')).toHaveAttribute('aria-pressed', 'true')
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
    await canvas.ctrlWheel(mid, -100, 4)
    const zoomed = await canvas.viewport()
    expect(zoomed.zoom).toBeGreaterThan(1.5)
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('drawing-editor')).toHaveCount(0)
    const box = (await thumb.boundingBox())!
    expect(Math.abs(box.x + box.width / 2 - mid.x)).toBeLessThanOrEqual(3)
    expect(Math.abs(box.y + box.height / 2 - mid.y)).toBeLessThanOrEqual(3)
    expect(box.width).toBeGreaterThan((b.x - a.x + 32) * zoomed.zoom - 6)
    expect(consoleProblems).toEqual([])
  })

  test('double-click opens a drawing again; F goes full screen, Esc steps back out; undo', async ({
    window: page,
    consoleProblems,
  }) => {
    // The Drawing tool starts a 640×420 drawing in the middle of the view.
    await page.getByTestId('tool-drawing').click()
    const at = await canvas.center()
    const editor = page.getByTestId('drawing-editor')
    await expect(editor).toBeVisible()
    await expect
      .poll(async () => (await storedDrawings(canvas))[0])
      .toMatchObject({ w: 640, h: 420 })
    const drawingId = (await storedDrawings(canvas))[0]!.refId!
    // Excalidraw is up once the tool bar shows its tool.
    await expect(page.getByTestId('drawing-tool-pen')).toHaveAttribute('aria-pressed', 'true')
    await drawBetween(page, { x: at.x - 80, y: at.y - 40 }, { x: at.x + 80, y: at.y + 50 })

    // Done ends drawing and keeps the card selected.
    await page.getByTestId('drawing-done').click()
    await expect(editor).toHaveCount(0)
    const card = page.getByTestId('drawing-card')
    await expect(card).toHaveAttribute('data-selected', 'true')
    await expect(card.getByTestId('drawing-card-thumb')).toBeVisible()
    await expect.poll(async () => (await savedElements(page, drawingId)).length).toBe(1)
    await expect.poll(async () => (await storedDrawings(canvas))[0]!.w).toBeLessThan(640)
    const first = (await storedDrawings(canvas))[0]!

    // Double-clicking the card opens the same scene; it opens with Select.
    await card.getByTestId('drawing-card-title').dblclick()
    await expect(editor).toBeVisible()
    await expect(page.getByTestId('drawing-tool-select')).toHaveAttribute('aria-pressed', 'true')

    // F fills the window with the same scene; Esc goes back to the canvas, then ends drawing.
    await page.keyboard.press('KeyF')
    await expect(editor).toHaveAttribute('data-full-screen', 'true')
    const width = await page.evaluate(() => innerWidth)
    expect(Math.round((await editor.boundingBox())!.width)).toBe(width)
    await page.keyboard.press('Escape')
    await expect(editor).toBeVisible()
    await expect(editor).not.toHaveAttribute('data-full-screen')
    // A second stroke, well to the right of the first.
    await page.getByTestId('drawing-tool-pen').click()
    await drawBetween(page, { x: at.x + 200, y: at.y - 20 }, { x: at.x + 300, y: at.y + 20 })
    await page.keyboard.press('Escape')
    await expect(editor).toHaveCount(0)
    await expect.poll(async () => (await storedDrawings(canvas))[0]!.w).toBeGreaterThan(first.w)

    // Canvas keys are back. Ctrl+Z puts the card back to its first snap (growing it was a step
    // of its own), then takes the drawing and its card away in one step.
    await page.keyboard.press('Control+KeyZ')
    await expect
      .poll(async () => (await storedDrawings(canvas))[0])
      .toMatchObject({ x: first.x, y: first.y, w: first.w, h: first.h })
    await page.keyboard.press('Control+KeyZ')
    await expect(card).toHaveCount(0)
    await expect.poll(async () => (await storedDrawings(canvas)).length).toBe(0)
    expect(consoleProblems).toEqual([])
  })
})
