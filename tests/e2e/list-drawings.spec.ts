import type { Page } from '@playwright/test'
import type { CanvasItem } from '../../src/shared/types'
import { expect, test } from './fixtures'
import { CanvasPage } from './pages/CanvasPage'

/** The drawing cards as main has stored them. */
async function storedDrawings(canvas: CanvasPage): Promise<CanvasItem[]> {
  return (await canvas.stored()).filter((i) => i.kind === 'drawing')
}

/** Draws a short pen stroke around a page point, then ends drawing with Done. */
async function sketchAndFinish(page: Page, at: { x: number; y: number }): Promise<void> {
  await expect(page.getByTestId('drawing-tool-pen')).toHaveAttribute('aria-pressed', 'true')
  await page.mouse.move(at.x - 60, at.y - 30)
  await page.mouse.down()
  await page.mouse.move(at.x + 60, at.y + 30, { steps: 10 })
  await page.mouse.up()
  await page.getByTestId('drawing-done').click()
  await expect(page.getByTestId('drawing-editor')).toHaveCount(0)
}

async function openDrawings(page: Page): Promise<void> {
  await page.getByTestId('sidebar-list').click()
  await page.getByTestId('list-kind-drawings').click()
  await expect(page.getByTestId('list-kind-drawings')).toHaveAttribute('aria-selected', 'true')
}

test.describe('drawings in the List', () => {
  let canvas: CanvasPage
  test.beforeEach(async ({ window }) => {
    canvas = new CanvasPage(window)
    await canvas.ready()
  })

  test('Ctrl+Shift+D from the List starts a drawing on the canvas; the List shows its tile', async ({
    window: page,
    consoleProblems,
  }) => {
    // With no drawings, the Drawings side says how to make one.
    await openDrawings(page)
    await expect(page.getByTestId('drawings-empty')).toBeVisible()
    await expect(page.getByTestId('list-count-drawings')).toHaveText('0')
    // The notes' filters belong to the Notes side.
    await expect(page.getByTestId('list-filter')).toHaveCount(0)

    // Ctrl+Shift+D switches to the canvas and starts a drawing in the middle of the view.
    await page.keyboard.press('Control+Shift+KeyD')
    await expect(page.getByTestId('drawing-editor')).toBeVisible()
    await expect.poll(async () => (await storedDrawings(canvas)).length).toBe(1)
    await sketchAndFinish(page, await canvas.center())

    // Back in the List, the Drawings side is still picked and shows the tile.
    await page.getByTestId('sidebar-list').click()
    const tile = page.getByTestId('drawing-tile')
    await expect(tile).toHaveCount(1)
    await expect(page.getByTestId('list-count-drawings')).toHaveText('1')
    await expect(tile.getByTestId('drawing-tile-title')).toHaveText('Untitled drawing')
    await expect(tile.getByTestId('drawing-tile-meta')).toHaveText('On canvas · edited now')
    await expect(tile.getByTestId('drawing-tile-thumb')).toHaveAttribute(
      'src',
      /^sprawl-file:\/\/thumb\//,
    )
    await expect(page.getByTestId('drawing-tile-new')).toContainText('Ctrl Shift D')

    // A click opens it on the canvas, drawing.
    await tile.click()
    await expect(page.getByTestId('drawing-editor')).toBeVisible()
    await expect(page.getByTestId('drawing-tool-select')).toHaveAttribute('aria-pressed', 'true')
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('drawing-editor')).toHaveCount(0)
    expect(consoleProblems).toEqual([])
  })

  test('a tile renames, duplicates, places and deletes its drawing', async ({
    window: page,
    consoleProblems,
  }) => {
    await page.keyboard.press('Control+Shift+KeyD')
    await sketchAndFinish(page, await canvas.center())
    await openDrawings(page)
    const tiles = page.getByTestId('drawing-tile')
    await expect(tiles).toHaveCount(1)
    const first = tiles.first()

    // Rename in place: Enter saves, and main keeps it.
    await first.hover()
    await first.getByTestId('drawing-tile-menu').click()
    await page.getByTestId('drawing-tile-rename').click()
    const input = page.getByTestId('drawing-tile-rename-input')
    await expect(input).toBeFocused()
    await input.fill('Onboarding flow')
    await input.press('Enter')
    await expect(first.getByTestId('drawing-tile-title')).toHaveText('Onboarding flow')
    const [summary] = await page.evaluate(() => self.sprawl.drawings.list())
    expect(summary!.title).toBe('Onboarding flow')

    // Duplicate: a copy with no card.
    await first.hover()
    await first.getByTestId('drawing-tile-menu').click()
    await page.getByTestId('drawing-tile-duplicate').click()
    await expect(tiles).toHaveCount(2)
    const copy = tiles.filter({ hasText: 'Not on canvas' })
    await expect(copy).toHaveCount(1)
    await expect(copy.getByTestId('drawing-tile-thumb')).toBeVisible()

    // Place on canvas gives the copy a card.
    await copy.hover()
    await copy.getByTestId('drawing-tile-menu').click()
    await page.getByTestId('drawing-tile-place').click()
    await expect(tiles.filter({ hasText: 'Not on canvas' })).toHaveCount(0)
    await expect.poll(async () => (await storedDrawings(canvas)).length).toBe(2)

    // Delete asks first; Cancel keeps it, Delete removes it (and its card), Undo brings it back.
    await first.hover()
    await first.getByTestId('drawing-tile-menu').click()
    await page.getByTestId('drawing-tile-delete').click()
    const confirm = page.getByTestId('drawing-delete-confirm')
    await expect(confirm).toContainText('Onboarding flow')
    await page.getByTestId('drawing-delete-confirm-cancel').click()
    await expect(tiles).toHaveCount(2)
    await first.hover()
    await first.getByTestId('drawing-tile-menu').click()
    await page.getByTestId('drawing-tile-delete').click()
    await page.getByTestId('drawing-delete-confirm-confirm').click()
    await expect(tiles).toHaveCount(1)
    await expect(page.getByTestId('list-count-drawings')).toHaveText('1')
    await page.getByTestId('toast-undo').click()
    await expect(tiles).toHaveCount(2)
    expect(consoleProblems).toEqual([])
  })

  test('"New drawing here" and the palette start drawings on the canvas', async ({
    window: page,
    consoleProblems,
  }) => {
    // The canvas menu starts one centered on the clicked point.
    const at = await canvas.pagePoint(300, 200)
    await page.mouse.click(at.x, at.y, { button: 'right' })
    await page.getByTestId('menu-new-drawing').click()
    await expect(page.getByTestId('drawing-editor')).toBeVisible()
    await expect
      .poll(async () => (await storedDrawings(canvas))[0])
      .toMatchObject({ w: 640, h: 420 })
    // Centered there, give or take the snap grid.
    const [made] = await storedDrawings(canvas)
    expect(Math.abs(made!.x + 320 - 300)).toBeLessThanOrEqual(8)
    expect(Math.abs(made!.y + 210 - 200)).toBeLessThanOrEqual(8)
    await sketchAndFinish(page, at)

    // The palette's New drawing does what Ctrl+Shift+D does.
    await page.keyboard.press('Control+KeyK')
    await page.getByTestId('palette-input').fill('>new drawing')
    await page.getByTestId('palette-command-new-drawing').click()
    await expect(page.getByTestId('drawing-editor')).toBeVisible()
    await expect.poll(async () => (await storedDrawings(canvas)).length).toBe(2)
    // Ctrl+Shift+D does nothing while a drawing is open. Leaving the new one empty takes it
    // away again.
    await page.keyboard.press('Control+Shift+KeyD')
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('drawing-editor')).toHaveCount(0)
    await expect.poll(async () => (await storedDrawings(canvas)).length).toBe(1)
    expect(consoleProblems).toEqual([])
  })
})
