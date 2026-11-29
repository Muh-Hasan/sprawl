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

/** Drags across the open drawing from 25% to 60% of its frame, drawing with the current tool. */
async function drawAcross(page: Page): Promise<void> {
  const frame = (await page.getByTestId('drawing-frame').boundingBox())!
  const at = (fx: number, fy: number) => ({
    x: frame.x + frame.width * fx,
    y: frame.y + frame.height * fy,
  })
  await page.mouse.move(at(0.25, 0.3).x, at(0.25, 0.3).y)
  await page.mouse.down()
  await page.mouse.move(at(0.6, 0.65).x, at(0.6, 0.65).y, { steps: 12 })
  await page.mouse.up()
}

test.describe('drawings on the canvas', () => {
  let canvas: CanvasPage
  test.beforeEach(async ({ window }) => {
    canvas = new CanvasPage(window)
    await canvas.ready()
  })

  test('D and a drag make a drawing to sketch in; clicking away shows its thumbnail', async ({
    window: page,
    consoleProblems,
  }) => {
    // Nothing reaches the network: Excalidraw and its fonts come from the app itself.
    const requests: string[] = []
    page.on('request', (r) => requests.push(r.url()))

    // Up and left of the empty canvas's start tiles, which take presses of their own.
    const from = await canvas.background()
    await page.mouse.click(from.x, from.y)
    await page.keyboard.press('KeyD')
    await expect(page.getByTestId('tool-drawing')).toHaveAttribute('data-active', 'true')
    await canvas.dragBetween(from, { x: from.x + 480, y: from.y + 320 })

    // The drawing and its card are made together, and the editor opens on the card.
    const editor = page.getByTestId('drawing-editor')
    await expect(editor).toBeVisible()
    await expect(page.getByTestId('tool-select')).toHaveAttribute('data-active', 'true')
    await expect.poll(async () => (await storedDrawings(canvas)).length).toBe(1)
    const [item] = await storedDrawings(canvas)
    expect(item).toMatchObject({ w: 480, h: 320 })
    const drawingId = item!.refId!
    // A new drawing starts with the pen.
    await expect(page.getByTestId('drawing-tool-pen')).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByTestId('drawing-ink-white')).toHaveAttribute('aria-pressed', 'true')

    // Draw a rectangle with the tool bar's Rectangle.
    await page.getByTestId('drawing-tool-rect').click()
    await expect(page.getByTestId('drawing-tool-rect')).toHaveAttribute('aria-pressed', 'true')
    await drawAcross(page)

    // Clicking outside ends drawing and saves; the card shows the new thumbnail.
    await canvas.root.click({ position: { x: 40, y: 600 } })
    await expect(editor).toHaveCount(0)
    const thumb = page.getByTestId('drawing-card').getByTestId('drawing-card-thumb')
    await expect(thumb).toBeVisible()
    await expect(thumb).toHaveAttribute('src', new RegExp(`^sprawl-file://thumb/${drawingId}\\?v=`))
    const size = await thumb.evaluate(async (img: HTMLImageElement) => {
      await img.decode()
      return { w: img.naturalWidth, h: img.naturalHeight }
    })
    // The rectangle (about 168×112) plus 16px padding each side, at its own size: a small
    // drawing isn't scaled up.
    expect(Math.abs(size.w - 200)).toBeLessThanOrEqual(6)
    expect(Math.abs(size.h - 144)).toBeLessThanOrEqual(6)
    expect((await savedElements(page, drawingId)).map((el) => el.type)).toEqual(['rectangle'])

    expect(
      requests.filter((url) => !/^(file|sprawl-file|data|blob):/.test(url)),
      'requests that left the app',
    ).toEqual([])
    expect(consoleProblems).toEqual([])
  })

  test('double-click opens a drawing again; F goes full screen, Esc steps back out', async ({
    window: page,
    consoleProblems,
  }) => {
    // A click with the Drawing tool makes a 640×420 drawing centered there.
    await page.getByTestId('tool-drawing').click()
    const at = await canvas.pagePoint(400, 300)
    await page.mouse.click(at.x, at.y)
    const editor = page.getByTestId('drawing-editor')
    await expect(editor).toBeVisible()
    await expect
      .poll(async () => (await storedDrawings(canvas))[0])
      .toMatchObject({
        x: 80,
        y: 88,
        w: 640,
        h: 420,
      })
    const drawingId = (await storedDrawings(canvas))[0]!.refId!
    // Excalidraw is up once the tool bar shows its tool.
    await expect(page.getByTestId('drawing-tool-pen')).toHaveAttribute('aria-pressed', 'true')
    await drawAcross(page)

    // Done ends drawing and keeps the card selected.
    await page.getByTestId('drawing-done').click()
    await expect(editor).toHaveCount(0)
    const card = page.getByTestId('drawing-card')
    await expect(card).toHaveAttribute('data-selected', 'true')
    await expect(card.getByTestId('drawing-card-thumb')).toBeVisible()
    await expect.poll(async () => (await savedElements(page, drawingId)).length).toBe(1)

    // Double-clicking the card opens the same scene; it opens with Select.
    await card.getByTestId('drawing-card-title').dblclick()
    await expect(editor).toBeVisible()
    await expect(page.getByTestId('drawing-tool-select')).toHaveAttribute('aria-pressed', 'true')

    // F fills the window with the same scene; Esc goes back to the card, then ends drawing.
    await page.keyboard.press('KeyF')
    await expect(editor).toHaveAttribute('data-full-screen', 'true')
    const width = await page.evaluate(() => innerWidth)
    expect(Math.round((await editor.boundingBox())!.width)).toBe(width)
    await page.keyboard.press('Escape')
    await expect(editor).toBeVisible()
    await expect(editor).not.toHaveAttribute('data-full-screen')
    await page.keyboard.press('Escape')
    await expect(editor).toHaveCount(0)

    // Canvas keys are back: Ctrl+Z takes the drawing and its card away in one step.
    await page.keyboard.press('Control+KeyZ')
    await expect(card).toHaveCount(0)
    await expect.poll(async () => (await storedDrawings(canvas)).length).toBe(0)
    expect(consoleProblems).toEqual([])
  })
})
