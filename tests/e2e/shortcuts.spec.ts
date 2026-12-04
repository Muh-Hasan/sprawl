import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'
import { CanvasPage } from './pages/CanvasPage'
import { ListPage } from './pages/ListPage'
import { LogPage } from './pages/LogPage'
import { NotePanel } from './pages/NotePanel'
import { Palette } from './pages/Palette'

/** Every shortcut in PRODUCT §4 does its thing, and none of them fires while text is typed. */

const view = (page: Page, name: string) => page.getByTestId(`view-${name}`)
const tool = (page: Page, name: string) => page.getByTestId(`tool-${name}`)
const textSize = (page: Page) => page.evaluate(() => self.sprawl.settings.get('textSize'))
const noteCount = async (page: Page) => (await new ListPage(page).stored({ tab: 'all' })).length

/** A stored card's stacking order. */
async function zOf(canvas: CanvasPage, id: string): Promise<number> {
  const item = (await canvas.stored()).find((i) => i.id === id)
  if (!item) throw new Error(`No card ${id}`)
  return item.z
}

test.describe('shortcuts', () => {
  test.beforeEach(async ({ window: page }) => {
    await new CanvasPage(page).ready()
  })

  test('the app-wide keys work from every view', async ({ window: page, consoleProblems }) => {
    await page.keyboard.press('Control+Digit2')
    await expect(view(page, 'list')).toBeVisible()
    await page.keyboard.press('Control+Digit3')
    await expect(view(page, 'log')).toBeVisible()
    await page.keyboard.press('Control+Comma')
    await expect(view(page, 'settings')).toBeVisible()
    await page.keyboard.press('Control+Digit1')
    await expect(view(page, 'canvas')).toBeVisible()

    const sidebar = page.getByTestId('sidebar')
    await page.keyboard.press('Control+Backslash')
    await expect(sidebar).toHaveAttribute('data-collapsed', 'true')
    await page.keyboard.press('Control+Backslash')
    await expect(sidebar).toHaveAttribute('data-collapsed', 'false')

    const palette = new Palette(page)
    await palette.open()
    await page.keyboard.press('Control+KeyK')
    await expect(palette.root).toBeHidden()

    const sheet = page.getByTestId('shortcuts-sheet')
    await page.keyboard.press('Shift+Slash')
    await expect(sheet).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(sheet).toBeHidden()

    await page.keyboard.press('Control+Shift+Minus')
    await expect.poll(() => textSize(page)).toBe('small')
    await page.keyboard.press('Control+Shift+Digit0')
    await expect.poll(() => textSize(page)).toBe('default')
    await page.keyboard.press('Control+Shift+Equal')
    await expect.poll(() => textSize(page)).not.toBe('default')
    await page.keyboard.press('Control+Shift+Digit0')
    await expect.poll(() => textSize(page)).toBe('default')
    expect(consoleProblems).toEqual([])
  })

  test('Ctrl+N makes a note from every view, but not over the palette or a drawing', async ({
    window: page,
    consoleProblems,
  }) => {
    const canvas = new CanvasPage(page)
    const panel = new NotePanel(page)
    const list = new ListPage(page)

    // On the canvas: a card in the middle, its title ready for typing.
    await page.keyboard.press('Control+KeyN')
    await expect(canvas.cards).toHaveCount(1)
    await expect(canvas.titleInput).toBeFocused()
    await canvas.titleInput.fill('From the canvas')
    await canvas.titleInput.press('Enter')

    // In List: a note with no card, open in the panel with its title focused.
    await page.keyboard.press('Control+Digit2')
    await expect(view(page, 'list')).toBeVisible()
    await page.keyboard.press('Control+KeyN')
    await expect(panel.title).toBeFocused()
    await panel.title.fill('From the list')
    await panel.saved()
    await page.keyboard.press('Escape')
    await expect(list.row('From the list')).toBeVisible()
    await page.getByTestId('list-new-note').hover()
    await expect(page.getByRole('tooltip')).toContainText('New noteCtrl N')

    // From the log: back to the canvas, with a second card.
    await page.keyboard.press('Control+Digit3')
    await expect(view(page, 'log')).toBeVisible()
    await page.keyboard.press('Control+KeyN')
    await expect(view(page, 'canvas')).toBeVisible()
    await expect(canvas.cards).toHaveCount(2)
    await expect(canvas.titleInput).toBeFocused()
    await canvas.titleInput.press('Escape')
    expect(await noteCount(page)).toBe(3)

    // Not while the palette is open: the note would be made out of sight.
    const palette = new Palette(page)
    await palette.open()
    await page.keyboard.press('Control+KeyN')
    await expect(palette.root).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(palette.root).toBeHidden()

    // Ctrl+Shift+D opens a new drawing from List, and Ctrl+N waits until it's closed.
    await page.keyboard.press('Control+Digit2')
    await expect(view(page, 'list')).toBeVisible()
    await page.keyboard.press('Control+Shift+KeyD')
    await expect(page.getByTestId('drawing-editor')).toBeVisible()
    await page.keyboard.press('Control+KeyN')
    await page.getByTestId('drawing-done').click()
    await expect(page.getByTestId('drawing-editor')).toHaveCount(0)
    expect(await noteCount(page)).toBe(3)
    expect(consoleProblems).toEqual([])
  })

  test('the canvas keys: tools, zoom, selection, restacking, undo and the panel', async ({
    window: page,
    consoleProblems,
  }) => {
    const canvas = new CanvasPage(page)
    const panel = new NotePanel(page)
    await canvas.seed([
      { key: 'a', x: 100, y: 120, title: 'Alpha' },
      { key: 'b', x: 400, y: 120, title: 'Beta' },
    ])
    const alpha = canvas.card('Alpha')
    const beta = canvas.card('Beta')

    // Tools.
    for (const [key, name] of [
      ['h', 'hand'],
      ['n', 'note'],
      ['l', 'link'],
      ['v', 'select'],
    ] as const) {
      await page.keyboard.press(key)
      await expect(tool(page, name)).toHaveAttribute('aria-pressed', 'true')
    }
    await page.keyboard.press('n')
    await page.keyboard.press('Escape')
    await expect(tool(page, 'select')).toHaveAttribute('aria-pressed', 'true')
    const chooser = page.waitForEvent('filechooser')
    await page.keyboard.press('i')
    await chooser
    await page.keyboard.press('d')
    await expect(page.getByTestId('drawing-editor')).toBeVisible()
    await page.getByTestId('drawing-done').click()
    await expect(page.getByTestId('drawing-editor')).toHaveCount(0)

    // Zoom in, out, back to 100% and to fit.
    await page.keyboard.press('Control+Equal')
    await expect.poll(async () => (await canvas.viewport()).zoom).toBeGreaterThan(1)
    await page.keyboard.press('Control+Digit0')
    await expect.poll(async () => (await canvas.viewport()).zoom).toBe(1)
    await page.keyboard.press('Control+Minus')
    await expect.poll(async () => (await canvas.viewport()).zoom).toBeLessThan(1)
    await page.keyboard.press('Control+Digit0')
    await expect.poll(async () => (await canvas.viewport()).zoom).toBe(1)
    await page.keyboard.press('Control+Equal')
    await page.keyboard.press('Control+Equal')
    await expect.poll(async () => (await canvas.viewport()).zoom).toBeGreaterThan(1.2)
    await page.keyboard.press('Shift+Digit1')
    await expect.poll(async () => (await canvas.viewport()).zoom).toBeLessThanOrEqual(1)

    // Select all, then Esc clears it.
    await page.keyboard.press('Control+KeyA')
    await expect(canvas.selected).toHaveCount(2)
    await page.keyboard.press('Escape')
    await expect(canvas.selected).toHaveCount(0)

    // Bring to front and send to back.
    await alpha.click()
    await page.keyboard.press('Control+BracketRight')
    await expect
      .poll(async () => (await zOf(canvas, 'c-a')) > (await zOf(canvas, 'c-b')))
      .toBe(true)
    await page.keyboard.press('Control+BracketLeft')
    await expect
      .poll(async () => (await zOf(canvas, 'c-a')) < (await zOf(canvas, 'c-b')))
      .toBe(true)

    // Duplicate, undo, redo, undo.
    await page.keyboard.press('Control+KeyD')
    await expect(canvas.cards).toHaveCount(3)
    await page.keyboard.press('Control+KeyZ')
    await expect(canvas.cards).toHaveCount(2)
    await page.keyboard.press('Control+Shift+KeyZ')
    await expect(canvas.cards).toHaveCount(3)
    await page.keyboard.press('Control+KeyZ')
    await expect(canvas.cards).toHaveCount(2)

    // Enter opens it; full page and back, done and not done from inside the panel, Esc closes.
    await alpha.click()
    await page.keyboard.press('Enter')
    await panel.ready()
    await page.keyboard.press('Control+Shift+Enter')
    await expect(panel.root).toHaveAttribute('data-mode', 'full')
    await page.keyboard.press('Escape')
    await expect(panel.root).toHaveAttribute('data-mode', 'side')
    await panel.title.click()
    await page.keyboard.press('Control+Enter')
    await expect.poll(async () => (await panel.stored()).doneAt).not.toBeNull()
    await page.keyboard.press('Control+Enter')
    await expect.poll(async () => (await panel.stored()).doneAt).toBeNull()
    await page.keyboard.press('Escape')
    await expect(panel.root).toBeHidden()

    // Mark done from the canvas: the card goes, as done notes are hidden.
    await beta.click()
    await page.keyboard.press('Control+Enter')
    await expect(beta).toHaveAttribute('data-done', 'true')
    await expect(beta).toHaveCount(0)

    // Delete, and Backspace after undoing it.
    await alpha.click()
    await page.keyboard.press('Delete')
    await expect(canvas.cards).toHaveCount(0)
    await page.keyboard.press('Control+KeyZ')
    await expect(alpha).toBeVisible()
    await alpha.click()
    await page.keyboard.press('Backspace')
    await expect(canvas.cards).toHaveCount(0)
    expect(consoleProblems).toEqual([])
  })

  test('Ctrl+[ and Ctrl+] step through the log’s days', async ({
    window: page,
    consoleProblems,
  }) => {
    const log = new LogPage(page)
    await page.keyboard.press('Control+Digit3')
    await expect(log.root).toBeVisible()
    const today = await log.date.getAttribute('data-day')
    await page.keyboard.press('Control+BracketLeft')
    await expect(log.date).not.toHaveAttribute('data-day', today ?? '')
    await page.keyboard.press('Control+BracketRight')
    await expect(log.date).toHaveAttribute('data-day', today ?? '')
    // Never past today.
    await page.keyboard.press('Control+BracketRight')
    await expect(log.date).toHaveAttribute('data-day', today ?? '')
    expect(consoleProblems).toEqual([])
  })

  test('nothing fires while text is typed', async ({ window: page, consoleProblems }) => {
    const canvas = new CanvasPage(page)
    await canvas.seed([
      { key: 'a', x: 100, y: 120, title: 'Alpha' },
      { key: 'b', x: 400, y: 120, title: 'Beta' },
    ])
    let chose = false
    page.on('filechooser', () => (chose = true))

    // Editing a card's title: tools, Delete, Ctrl+A, Ctrl+D and ? stay in the field.
    await canvas.titleText(canvas.card('Alpha')).dblclick()
    await expect(canvas.titleInput).toBeFocused()
    await page.keyboard.press('Control+KeyA')
    await page.keyboard.type('vhnldi? ')
    await page.keyboard.press('Backspace')
    await page.keyboard.press('Delete')
    await page.keyboard.press('Control+KeyD')
    await expect(canvas.titleInput).toHaveValue('vhnldi?')
    await expect(tool(page, 'select')).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByTestId('shortcuts-sheet')).toBeHidden()
    await expect(page.getByTestId('drawing-editor')).toHaveCount(0)
    await expect(canvas.cards).toHaveCount(2)
    await page.keyboard.press('Escape')
    await expect(canvas.card('Alpha')).toBeVisible()

    // The list's filter: Space, Delete and ? are text.
    const list = new ListPage(page)
    await list.open()
    await list.filter.fill('')
    await list.filter.pressSequentially('? a')
    await page.keyboard.press('Backspace')
    await expect(list.filter).toHaveValue('? ')
    await expect(page.getByTestId('shortcuts-sheet')).toBeHidden()
    await list.filter.fill('')
    await expect(list.rows).toHaveCount(2)

    // The log's composer.
    const log = new LogPage(page)
    await log.open()
    await log.composer.pressSequentially('what? ok')
    await expect(log.composer).toHaveValue('what? ok')
    await expect(page.getByTestId('shortcuts-sheet')).toBeHidden()
    expect(chose).toBe(false)
    expect(consoleProblems).toEqual([])
  })
})
