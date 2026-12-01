import type { Page } from '@playwright/test'
import type { CanvasItem } from '../../src/shared/types'
import { expect, test } from './fixtures'
import { CanvasPage } from './pages/CanvasPage'
import { NotePanel } from './pages/NotePanel'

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

/** Expects a page box to be `w × h`, give or take a few px. */
function expectSize(
  box: { width: number; height: number } | null,
  want: { w: number; h: number },
  slack = 3,
): void {
  expect(box).not.toBeNull()
  expect(Math.abs(box!.width - want.w), `w ${box!.width} vs ${want.w}`).toBeLessThanOrEqual(slack)
  expect(Math.abs(box!.height - want.h), `h ${box!.height} vs ${want.h}`).toBeLessThanOrEqual(slack)
}

/**
 * A drawing card's size for a rectangle drawn from `a` to `b` at 100%: 16px padding, the card's
 * 7px inset and its 34px footer.
 */
function cardSizeOf(a: Pt, b: Pt): { w: number; h: number } {
  return { w: b.x - a.x + 32 + 14, h: b.y - a.y + 32 + 14 + 34 }
}

test.describe('drawings on the canvas', () => {
  let canvas: CanvasPage
  test.beforeEach(async ({ window }) => {
    canvas = new CanvasPage(window)
    await canvas.ready()
  })

  test('D opens a drawing on its own canvas at once; Done puts it on the board as a card', async ({
    window: page,
    consoleProblems,
  }) => {
    // Nothing reaches the network: Excalidraw and its fonts come from the app itself.
    const requests: string[] = []
    page.on('request', (r) => requests.push(r.url()))
    const editor = page.getByTestId('drawing-editor')

    // D opens a drawing straight away. Leaving it with nothing drawn leaves nothing behind: no
    // card, no drawing, no undo step.
    await page.keyboard.press('KeyD')
    await expect(page.getByTestId('toolbar-freedraw')).toBeChecked()
    await expect.poll(async () => (await storedDrawings(canvas)).length).toBe(1)
    await page.keyboard.press('Escape')
    await expect(editor).toHaveCount(0)
    await expect.poll(async () => (await storedDrawings(canvas)).length).toBe(0)
    await expect(page.getByTestId('drawing-card')).toHaveCount(0)
    await page.keyboard.press('Control+KeyZ')
    await expect(page.getByTestId('drawing-card')).toHaveCount(0)

    // The editor fills the canvas, top bar included, opaque: an empty canvas of its own with a
    // top bar of its own (the title and Done). There's no full screen, and the canvas's own
    // controls step aside.
    await page.keyboard.press('KeyD')
    await expect(editor).toBeVisible()
    await expect(page.getByTestId('tool-select')).toHaveAttribute('data-active', 'true')
    await expect.poll(async () => (await storedDrawings(canvas)).length).toBe(1)
    const [item] = await storedDrawings(canvas)
    expect(item).toMatchObject({ w: 640, h: 420 })
    const drawingId = item!.refId!
    const root = (await canvas.root.boundingBox())!
    // Measured once it has scaled in.
    await editor.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)))
    const box = (await editor.boundingBox())!
    expect(Math.abs(box.x - root.x)).toBeLessThanOrEqual(1)
    expect(Math.abs(box.y - root.y)).toBeLessThanOrEqual(1)
    expectSize(box, { w: root.width, h: root.height }, 1)
    await expect(page.getByTestId('drawing-editor-title')).toHaveText('Untitled drawing')
    const background = await editor.evaluate((el) => getComputedStyle(el).backgroundColor)
    expect(background).not.toMatch(/rgba\(.*, 0\)|transparent/)
    await expect(page.getByTestId('drawing-fullscreen')).toHaveCount(0)
    await expect(page.getByTestId('canvas-toolbar')).toHaveCSS('opacity', '0')

    // A rectangle with Excalidraw's own Rectangle.
    await page.getByTestId('toolbar-rectangle').click({ force: true })
    await expect(page.getByTestId('toolbar-rectangle')).toBeChecked()
    const c = await canvas.center()
    const a = { x: c.x - 160, y: c.y - 90 }
    const b = { x: c.x + 160, y: c.y + 90 }
    await drawBetween(page, a, b)

    // A press outside the editor (the sidebar) ends drawing: the card fits the rectangle,
    // centered where the drawing started, with the new thumbnail at its own size.
    const sidebar = (await page.getByTestId('sidebar').boundingBox())!
    await page.mouse.click(sidebar.x + 12, sidebar.y + sidebar.height / 2)
    await expect(editor).toHaveCount(0)
    const card = page.getByTestId('drawing-card')
    const thumb = card.getByTestId('drawing-card-thumb')
    await expect(thumb).toBeVisible()
    await expect(thumb).toHaveAttribute('src', new RegExp(`^sprawl-file://thumb/${drawingId}\\?v=`))
    const size = cardSizeOf(a, b)
    await expect
      .poll(async () => Math.abs((await storedDrawings(canvas))[0]!.w - size.w))
      .toBeLessThanOrEqual(1)
    const fitted = (await storedDrawings(canvas))[0]!
    expect(Math.abs(fitted.h - size.h)).toBeLessThanOrEqual(1)
    expect(Math.abs(fitted.x + fitted.w / 2 - (item!.x + item!.w / 2))).toBeLessThanOrEqual(1)
    expect(Math.abs(fitted.y + fitted.h / 2 - (item!.y + item!.h / 2))).toBeLessThanOrEqual(1)
    const natural = await thumb.evaluate(async (img: HTMLImageElement) => {
      await img.decode()
      return { w: img.naturalWidth, h: img.naturalHeight }
    })
    expect(Math.abs(natural.w - (b.x - a.x + 32))).toBeLessThanOrEqual(3)
    expect(Math.abs(natural.h - (b.y - a.y + 32))).toBeLessThanOrEqual(3)
    expect((await savedElements(page, drawingId)).map((el) => el.type)).toEqual(['rectangle'])
    await expect(page.getByTestId('canvas-toolbar')).toHaveCSS('opacity', '1')

    expect(
      requests.filter((url) => !/^(file|sprawl-file|data|blob):/.test(url)),
      'requests that left the app',
    ).toEqual([])
    expect(consoleProblems).toEqual([])
  })

  test('collapsing the sidebar keeps the drawing open; the editor follows the canvas', async ({
    window: page,
    consoleProblems,
  }) => {
    await page.getByTestId('tool-drawing').click()
    const editor = page.getByTestId('drawing-editor')
    await expect(page.getByTestId('toolbar-freedraw')).toBeChecked()
    const c = await canvas.center()
    await drawBetween(page, { x: c.x - 60, y: c.y - 30 }, { x: c.x + 60, y: c.y + 30 })

    for (const toggle of ['click', 'keys'] as const) {
      const before = (await editor.boundingBox())!
      if (toggle === 'click') await page.getByTestId('sidebar-toggle').click()
      else await page.keyboard.press('Control+Backslash')
      await expect(editor).toBeVisible()
      await expect.poll(async () => (await editor.boundingBox())!.x).not.toBe(before.x)
      // Once the sidebar has settled, the editor covers the canvas exactly.
      await expect
        .poll(async () => {
          const [box, root] = [(await editor.boundingBox())!, (await canvas.root.boundingBox())!]
          return Math.max(
            Math.abs(box.x - root.x),
            Math.abs(box.y - root.y),
            Math.abs(box.width - root.width),
            Math.abs(box.height - root.height),
          )
        })
        .toBeLessThanOrEqual(1)
    }

    // Nothing was lost on the way.
    await page.getByTestId('drawing-done').click()
    await expect(editor).toHaveCount(0)
    await expect(page.getByTestId('drawing-card').getByTestId('drawing-card-thumb')).toBeVisible()
    expect(consoleProblems).toEqual([])
  })

  test('the drawing has its own pan and zoom; the canvas stays where it was', async ({
    window: page,
    consoleProblems,
  }) => {
    await page.getByTestId('tool-drawing').click()
    await expect(page.getByTestId('toolbar-freedraw')).toBeChecked()
    const before = await canvas.viewport()
    const c = await canvas.center()

    // The wheel scrolls Excalidraw's own view, not the canvas behind it.
    await page.mouse.move(c.x, c.y)
    await page.mouse.wheel(0, 200)
    await page.waitForTimeout(200)
    expect(await canvas.viewport()).toEqual(before)
    // Its own zoom controls are there.
    await expect(page.locator('.sprawl-drawing .zoom-actions')).toBeVisible()

    await drawBetween(page, { x: c.x - 60, y: c.y - 30 }, { x: c.x + 60, y: c.y + 30 })
    await page.getByTestId('drawing-done').click()
    await expect(page.getByTestId('drawing-editor')).toHaveCount(0)
    expect(await canvas.viewport()).toEqual(before)
    await expect(page.getByTestId('drawing-card').getByTestId('drawing-card-thumb')).toBeVisible()
    expect(consoleProblems).toEqual([])
  })

  test('double-click opens a drawing again; it grows from its corner, and undo', async ({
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
    // Excalidraw is up once its tool bar shows the pen.
    await expect(page.getByTestId('toolbar-freedraw')).toBeChecked()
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
    await expect(page.getByTestId('toolbar-selection')).toBeChecked()
    // A second stroke, well to the right of the first.
    await page.getByTestId('toolbar-freedraw').click({ force: true })
    await drawBetween(page, { x: at.x + 200, y: at.y - 20 }, { x: at.x + 300, y: at.y + 20 })
    await page.keyboard.press('Escape')
    await expect(editor).toHaveCount(0)
    // It grows from its top-left corner.
    await expect.poll(async () => (await storedDrawings(canvas))[0]!.w).toBeGreaterThan(first.w)
    expect((await storedDrawings(canvas))[0]).toMatchObject({ x: first.x, y: first.y })

    // Ctrl+Z puts the card back to its first size (growing it was a step of its own), then
    // takes the drawing and its card away in one step.
    await page.keyboard.press('Control+KeyZ')
    await expect
      .poll(async () => (await storedDrawings(canvas))[0])
      .toMatchObject({ x: first.x, y: first.y, w: first.w, h: first.h })
    await page.keyboard.press('Control+KeyZ')
    await expect(card).toHaveCount(0)
    await expect.poll(async () => (await storedDrawings(canvas)).length).toBe(0)
    expect(consoleProblems).toEqual([])
  })

  test("a drawing renames from its card's menu and from the editor's title", async ({
    window: page,
    consoleProblems,
  }) => {
    await page.getByTestId('tool-drawing').click()
    const at = await canvas.center()
    const editor = page.getByTestId('drawing-editor')
    await expect(page.getByTestId('toolbar-freedraw')).toBeChecked()
    await drawBetween(page, { x: at.x - 80, y: at.y - 40 }, { x: at.x + 80, y: at.y + 50 })
    await page.getByTestId('drawing-done').click()
    await expect(editor).toHaveCount(0)
    const drawingId = (await storedDrawings(canvas))[0]!.refId!
    const card = page.getByTestId('drawing-card')
    const title = card.getByTestId('drawing-card-title')
    const stored = (): Promise<string> =>
      page.evaluate(async (id) => (await self.sprawl.drawings.get(id)).title, drawingId)

    // The card's menu: Rename types in place of the footer's title; Esc cancels, Enter saves.
    await title.click({ button: 'right' })
    await page.getByTestId('menu-rename').click()
    const cardInput = page.getByTestId('drawing-card-rename-input')
    await expect(cardInput).toBeFocused()
    await page.keyboard.type('Nope')
    await page.keyboard.press('Escape')
    await expect(title).toHaveText('Untitled drawing')
    await title.click({ button: 'right' })
    await page.getByTestId('menu-rename').click()
    await expect(cardInput).toBeFocused()
    await page.keyboard.type('Flow sketch')
    await page.keyboard.press('Enter')
    await expect(title).toHaveText('Flow sketch')
    await expect.poll(stored).toBe('Flow sketch')

    // Open drawing (Enter) opens it; its title renames on a click. Esc there cancels the
    // rename, not the drawing.
    await title.click({ button: 'right' })
    await expect(page.getByTestId('menu-open-drawing')).toBeVisible()
    await page.keyboard.press('Escape')
    await page.keyboard.press('Enter')
    await expect(editor).toBeVisible()
    const editorTitle = page.getByTestId('drawing-editor-title')
    await expect(editorTitle).toHaveText('Flow sketch')
    await editorTitle.click()
    const editorInput = page.getByTestId('drawing-editor-title-input')
    await expect(editorInput).toBeFocused()
    await page.keyboard.type('Nope')
    await page.keyboard.press('Escape')
    await expect(editor).toBeVisible()
    await expect(editorTitle).toHaveText('Flow sketch')
    // Enter saves and gives the keys back to the scene.
    await editorTitle.click()
    await page.keyboard.type('Flow v2')
    await page.keyboard.press('Enter')
    await expect(editorTitle).toHaveText('Flow v2')
    await expect(page.locator('.sprawl-drawing .excalidraw')).toBeFocused()
    // Typing a title and pressing Done saves it too.
    await editorTitle.click()
    await page.keyboard.type('Flow final')
    await page.getByTestId('drawing-done').click()
    await expect(editor).toHaveCount(0)
    await expect(title).toHaveText('Flow final')
    await expect.poll(stored).toBe('Flow final')
    expect(consoleProblems).toEqual([])
  })

  test('[[ links a note to a drawing; the pill opens it on the canvas', async ({
    window: page,
    consoleProblems,
  }) => {
    await canvas.seed([{ key: 'a', x: 120, y: 120, title: 'Onboarding' }])
    await page.getByTestId('tool-drawing').click()
    const at = await canvas.center()
    const editor = page.getByTestId('drawing-editor')
    await expect(page.getByTestId('toolbar-freedraw')).toBeChecked()
    await drawBetween(page, { x: at.x - 80, y: at.y - 40 }, { x: at.x + 80, y: at.y + 50 })
    await page.getByTestId('drawing-done').click()
    await expect(editor).toHaveCount(0)
    const drawingId = (await storedDrawings(canvas))[0]!.refId!

    const panel = new NotePanel(page)
    await canvas.card('Onboarding').click()
    await page.getByTestId('selection-open').click()
    await panel.ready()
    await panel.typeLines('The flow is in ')
    await page.keyboard.type('[[untitled')
    const option = page.getByTestId('ref-picker-option')
    await expect(option).toHaveText(['Untitled drawingDrawing'])
    await page.keyboard.press('Enter')
    const pill = panel.editor.getByTestId('ref-pill')
    await expect(pill).toHaveText('Untitled drawing')
    await expect(pill).toHaveAttribute('data-ref-kind', 'drawing')
    await expect(pill).toHaveAttribute('data-ref-id', drawingId)
    await panel.saved()

    // The pill opens the drawing in its editor; the panel makes way.
    await pill.click()
    await expect(editor).toBeVisible()
    await expect(panel.root).toHaveCount(0)
    await page.getByTestId('drawing-done').click()
    await expect(editor).toHaveCount(0)
    expect(consoleProblems).toEqual([])
  })
})
