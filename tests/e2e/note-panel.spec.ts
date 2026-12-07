import type { Locator, Page } from '@playwright/test'
import { expect, relaunch, test } from './fixtures'
import { CanvasPage } from './pages/CanvasPage'
import { NotePanel } from './pages/NotePanel'

/** Double-clicks a card's body, away from its title text (which would edit the title). */
async function dblclickBody(page: Page, card: Locator): Promise<void> {
  const box = await card.boundingBox()
  if (!box) throw new Error('The card is not visible')
  await page.mouse.dblclick(box.x + box.width - 40, box.y + box.height - 16)
}

/**
 * What the canvas's bottom row shows (UI_SPEC §4.2–4.4): the status pill in full, as the date
 * alone or hidden; the zoom control in full, without − and + or hidden; and whether every shown
 * control keeps at least 12px from the toolbar.
 */
function bottomRow(page: Page) {
  return page.evaluate(() => {
    const el = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`)!
    const shown = (e: HTMLElement) => e.getBoundingClientRect().width > 0
    const pill = el('status-pill')
    const zoom = el('zoom-controls')
    const bar = el('canvas-toolbar').getBoundingClientRect()
    const gaps = []
    if (shown(pill)) gaps.push(bar.left - pill.getBoundingClientRect().right)
    if (shown(zoom)) gaps.push(zoom.getBoundingClientRect().left - bar.right)
    return {
      pill: !shown(pill)
        ? 'hidden'
        : getComputedStyle(el('status-pill-done')).position === 'absolute'
          ? 'date'
          : 'full',
      zoom: !shown(zoom) ? 'hidden' : shown(el('zoom-out')) ? 'full' : 'compact',
      clear: gaps.every((g) => g >= 12),
    }
  })
}

/** The local day key `n` days from today, as the app computes it. */
function dayFromToday(page: Page, n: number): Promise<string> {
  return page.evaluate((days) => {
    const d = new Date()
    d.setDate(d.getDate() + days)
    const pad = (x: number) => String(x).padStart(2, '0')
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
  }, n)
}

test.describe('note panel', () => {
  test('open, edit the title and body, check a checklist, add a link, set a due date with time and reminder, change the color', async ({
    app,
    window: page,
    dirs,
    consoleProblems,
  }) => {
    const canvas = new CanvasPage(page)
    const panel = new NotePanel(page)
    await canvas.ready()
    await canvas.seed([{ key: 'a', x: 100, y: 120, title: 'Homepage redo' }])
    const card = canvas.cards.first()

    // A single click only selects; Enter opens the panel, with the cursor in the body.
    await card.click()
    await expect(panel.root).toHaveCount(0)
    await page.keyboard.press('Enter')
    await panel.ready()
    await expect(panel.title).toHaveValue('Homepage redo')
    await expect(panel.body).toBeFocused()

    // The title updates the card as it's typed.
    await panel.title.fill('Homepage v2')
    await expect(card.getByTestId('note-card-title')).toHaveText('Homepage v2')

    // Markdown shortcuts: `[] ` makes a checklist item.
    await panel.typeLines('Hero needs a shorter line.', '[] Pick fonts', 'Ship it')
    await expect(panel.checkboxes()).toHaveCount(2)
    await panel.checkboxes().first().check()
    await expect(card.getByTestId('chip-checklist')).toHaveText('1/2')
    await expect(card.getByTestId('note-card-preview')).toContainText('Hero needs a shorter line.')

    // Links.
    await panel.addLink('github.com/sprawl')
    await expect(page.getByTestId('note-link')).toHaveAttribute(
      'data-url',
      'https://github.com/sprawl',
    )
    await expect(card.getByTestId('chip-links')).toHaveText('1')

    // Due tomorrow at 15:00, reminding an hour before.
    await page.getByTestId('note-due').click()
    await page.getByTestId('due-tomorrow').click()
    await page.getByTestId('due-add-time').click()
    await page.getByTestId('due-time-input').fill('15:00')
    await page.keyboard.press('Enter')
    await page.getByTestId('due-remind').click()
    await page.getByTestId('remind-1h').click()
    await expect(page.getByTestId('due-remind-options')).toHaveCount(0)
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('due-picker')).toHaveCount(0)
    await expect(panel.root).toBeVisible()
    await expect(page.getByTestId('note-due-chip')).toContainText('· 15:00')
    await expect(page.getByTestId('note-reminder')).toHaveText('Reminds you tomorrow 14:00')
    await expect(card.getByTestId('chip-due')).toHaveText('Tomorrow')
    await expect(card.getByTestId('chip-due')).toHaveAttribute('data-due', 'soon')

    // Color.
    await page.getByTestId('note-color-sky').click()
    await expect(card).toHaveClass(/bg-note-sky/)

    await panel.saved()
    const tomorrow = await dayFromToday(page, 1)
    const stored = await panel.stored()
    expect(stored).toMatchObject({
      title: 'Homepage v2',
      color: 'sky',
      checkTotal: 2,
      checkDone: 1,
      dueDay: tomorrow,
      dueTime: '15:00',
      remind: '1h',
    })
    expect(stored.bodyText).toBe('Hero needs a shorter line.\nPick fonts\nShip it')
    const expected = await page.evaluate((day) => {
      const [y, m, d] = day.split('-').map(Number) as [number, number, number]
      return new Date(y, m - 1, d, 14, 0).getTime()
    }, tomorrow)
    expect(stored.remindAt).toBe(expected)
    expect(stored.links.map((l) => l.url)).toEqual(['https://github.com/sprawl'])

    // Clearing the time resets the time-based reminder.
    await page.getByTestId('note-due').click()
    await page.getByTestId('due-clear-time').click()
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('note-reminder')).toHaveCount(0)
    await expect.poll(async () => (await panel.stored()).remind).toBe('none')

    // Everything is there after a relaunch.
    await panel.saved()
    await app.close()
    await relaunch(dirs, consoleProblems, async (_app, next) => {
      const canvas2 = new CanvasPage(next)
      const panel2 = new NotePanel(next)
      await canvas2.ready()
      const card2 = canvas2.cards.first()
      await expect(card2.getByTestId('chip-checklist')).toHaveText('1/2')
      await expect(card2.getByTestId('chip-links')).toHaveText('1')
      await expect(card2.getByTestId('chip-due')).toHaveText('Tomorrow')
      await card2.click()
      await next.keyboard.press('Enter')
      await panel2.ready()
      await expect(panel2.title).toHaveValue('Homepage v2')
      await expect(panel2.editor).toContainText('Hero needs a shorter line.')
      await expect(panel2.checkboxes().first()).toBeChecked()
      await expect(next.getByTestId('note-link')).toHaveCount(1)
    })
  })

  test('Esc steps back: full page → side panel → closed; Ctrl+Shift+Enter toggles full page', async ({
    window: page,
  }) => {
    const canvas = new CanvasPage(page)
    const panel = new NotePanel(page)
    await canvas.ready()
    await canvas.seed([{ key: 'a', x: 100, y: 120, title: 'Plan' }])
    await canvas.cards.first().click()
    await page.keyboard.press('Enter')
    await panel.ready()
    await expect(panel.root).toHaveAttribute('data-mode', 'side')

    await panel.body.click()
    await page.keyboard.press('Control+Shift+Enter')
    await expect(panel.root).toHaveAttribute('data-mode', 'full')
    await page.keyboard.press('Control+Shift+Enter')
    await expect(panel.root).toHaveAttribute('data-mode', 'side')
    await page.getByTestId('note-panel-full').click()
    await expect(panel.root).toHaveAttribute('data-mode', 'full')

    // Esc in the editor with the slash menu open only closes the menu.
    await panel.typeLines('/')
    await expect(page.locator('.bn-suggestion-menu')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.locator('.bn-suggestion-menu')).toHaveCount(0)
    await expect(panel.root).toHaveAttribute('data-mode', 'full')

    await page.keyboard.press('Escape')
    await expect(panel.root).toHaveAttribute('data-mode', 'side')
    await page.keyboard.press('Escape')
    await expect(panel.root).toHaveCount(0)
    // The card is still selected: Esc went to the panel, not the canvas.
    await expect(canvas.selected).toHaveCount(1)
  })

  test('the panel stays open while writing in the card, and follows it live', async ({
    window: page,
  }) => {
    const canvas = new CanvasPage(page)
    const panel = new NotePanel(page)
    await canvas.ready()
    await canvas.seed([
      { key: 'a', x: 100, y: 120, title: 'Plan' },
      { key: 'b', x: 100, y: 320, title: 'Other' },
    ])
    const card = canvas.card('Plan')
    // Open in the selection toolbar opens the panel with the cursor in the body: typing goes
    // straight into the note, not to the toolbar or the canvas's keys.
    await card.click()
    await page.getByTestId('selection-open').click()
    await panel.ready()
    await expect(panel.title).toHaveValue('Plan')
    await expect(panel.body).toBeFocused()

    // Type in the panel, then go straight to the card, before the panel's typing is saved: the
    // card starts from what the panel shows, never from the stale stored body.
    await page.keyboard.type('# Hero')
    await page.keyboard.press('Enter')
    await page.keyboard.type('from the panel')
    await dblclickBody(page, card)
    const cardEditor = card.getByTestId('note-card-editor')
    await expect(cardEditor).toBeVisible()
    await expect(cardEditor).toContainText('from the panel')
    await expect(panel.root).toBeVisible()
    await page.keyboard.press('Enter')
    await page.keyboard.type('from the card')
    // The panel follows live, before any save, and keeps its heading.
    await expect(panel.editor).toContainText('from the card')
    await expect(panel.editor.locator('[data-content-type="heading"]')).toHaveText('Hero')
    await expect
      .poll(async () => (await panel.stored()).bodyText)
      .toBe('Hero\nfrom the panel\nfrom the card')

    // Typing in the panel ends writing in the card; the card shows it once saved.
    await panel.typeLines(' too')
    await expect(cardEditor).toHaveCount(0)
    await expect(card.getByTestId('note-card-preview')).toHaveText(
      'Hero\nfrom the panel\nfrom the card too',
    )

    // Writing in another card moves the panel to that note.
    await dblclickBody(page, canvas.card('Other'))
    await expect(panel.title).toHaveValue('Other')
  })

  test('the / menu lists Sprawl blocks in sentence case and inserts one from the keyboard', async ({
    window: page,
  }) => {
    const canvas = new CanvasPage(page)
    const panel = new NotePanel(page)
    await canvas.ready()
    await canvas.seed([{ key: 'a', x: 100, y: 120, title: 'Plan' }])
    await canvas.cards.first().click()
    await page.keyboard.press('Enter')
    await panel.ready()

    await panel.typeLines('/')
    const menu = page.getByTestId('slash-menu')
    const options = menu.getByTestId('slash-menu-option')
    await expect(options).toHaveCount(11)
    await expect(options.first()).toHaveAttribute('data-block', 'paragraph')
    await expect(options.last()).toHaveAttribute('data-block', 'bookmark')
    const checklist = options.and(page.locator('[data-block="check_list"]'))
    await expect(checklist).toContainText('Checklist')
    await expect(checklist).toContainText('Ctrl Shift 9')
    await expect(options.and(page.locator('[data-block="code_block"]'))).toContainText('Ctrl Alt C')

    // Typing filters; arrows move the highlight and Enter inserts it.
    await page.keyboard.type('list')
    await expect(options).toHaveCount(3)
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('ArrowDown')
    await expect(checklist).toHaveAttribute('aria-selected', 'true')
    await page.keyboard.press('Enter')
    await expect(menu).toHaveCount(0)
    await expect(panel.checkboxes()).toHaveCount(1)
  })

  test('the menu opens a note and its due date', async ({ window: page }) => {
    const canvas = new CanvasPage(page)
    const panel = new NotePanel(page)
    await canvas.ready()
    await canvas.seed([{ key: 'a', x: 100, y: 120, title: 'Plan' }])
    await canvas.cards.first().click({ button: 'right' })
    await page.getByTestId('menu-due').click()
    await panel.ready()
    await expect(page.getByTestId('due-picker')).toBeVisible()
    await page.getByTestId('due-today').click()
    await expect(canvas.cards.first().getByTestId('chip-due')).toHaveText('Today')
    // The first Esc closes the picker; once it's gone, the next one closes the panel.
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('due-picker')).toHaveCount(0)
    await page.keyboard.press('Escape')
    await expect(panel.root).toHaveCount(0)

    await canvas.cards.first().click({ button: 'right' })
    await page.getByTestId('menu-open').click()
    await panel.ready()
  })

  test('a color picked in the panel is a canvas step: Ctrl+Z on the canvas undoes it', async ({
    window: page,
  }) => {
    const canvas = new CanvasPage(page)
    const panel = new NotePanel(page)
    await canvas.ready()
    await canvas.seed([{ key: 'a', x: 100, y: 120, title: 'Plan' }])
    const card = canvas.cards.first()
    await card.click()
    await page.keyboard.press('Enter')
    await panel.ready()
    await page.getByTestId('note-color-rose').click()
    await expect(card).toHaveClass(/bg-note-rose/)
    // Keys on a focused panel control aren't canvas commands.
    await page.keyboard.press('Delete')
    await page.keyboard.press('ArrowRight')
    await expect(canvas.cards).toHaveCount(1)
    expect((await canvas.stored())[0]).toMatchObject({ x: 100, y: 120 })
    await page.keyboard.press('Escape')
    await page.keyboard.press('Control+z')
    await expect(card).toHaveClass(/bg-note-sand/)
    await card.click()
    await page.keyboard.press('Enter')
    await panel.ready()
    await expect(page.getByTestId('note-color-sand')).toHaveAttribute('aria-checked', 'true')
  })

  test('deleting from the panel menu closes it, and Undo brings the note back', async ({
    window: page,
  }) => {
    const canvas = new CanvasPage(page)
    const panel = new NotePanel(page)
    await canvas.ready()
    await canvas.seed([{ key: 'a', x: 100, y: 120, title: 'Plan' }])
    await canvas.cards.first().click()
    await page.keyboard.press('Enter')
    await panel.ready()
    await page.getByTestId('note-panel-menu').click()
    await page.getByTestId('note-panel-delete').click()
    await expect(panel.root).toHaveCount(0)
    await expect(canvas.cards).toHaveCount(0)
    await page.getByTestId('toast-undo').click()
    await expect(canvas.card('Plan')).toHaveCount(1)
  })

  test('the panel resizes between 320 and 720px and remembers its width', async ({
    window: page,
  }) => {
    const canvas = new CanvasPage(page)
    const panel = new NotePanel(page)
    await canvas.ready()
    await canvas.seed([{ key: 'a', x: 100, y: 120, title: 'Plan' }])
    await canvas.cards.first().click()
    await page.keyboard.press('Enter')
    await panel.ready()
    const width = async () => (await panel.root.boundingBox())?.width ?? 0
    expect(Math.round(await width())).toBe(440)

    const handle = page.getByTestId('note-panel-handle')
    const drag = async (dx: number) => {
      const box = await handle.boundingBox()
      if (!box) throw new Error('No handle')
      const x = box.x + box.width / 2
      const y = box.y + box.height / 2
      await page.mouse.move(x, y)
      await page.mouse.down()
      await page.mouse.move(x + dx, y, { steps: 8 })
      await page.mouse.up()
    }
    await drag(-600)
    await expect.poll(async () => Math.round(await width())).toBe(720)
    await drag(800)
    await expect.poll(async () => Math.round(await width())).toBe(320)
    await drag(-100)
    await expect.poll(async () => Math.round(await width())).toBe(420)
    await expect.poll(() => page.evaluate(() => self.sprawl.settings.get('panelWidth'))).toBe(420)

    await drag(-80)
    await expect.poll(() => page.evaluate(() => self.sprawl.settings.get('panelWidth'))).toBe(500)
    await page.keyboard.press('Escape')
    await expect(panel.root).toHaveCount(0)
    await canvas.cards.first().click()
    await page.keyboard.press('Enter')
    await panel.ready()
    expect(Math.round(await width())).toBe(500)

    // With focus, the arrow keys move the edge in 16px steps.
    await handle.focus()
    await page.keyboard.press('ArrowLeft')
    await page.keyboard.press('ArrowLeft')
    await expect.poll(async () => Math.round(await width())).toBe(532)
    await page.keyboard.press('ArrowRight')
    await expect.poll(() => page.evaluate(() => self.sprawl.settings.get('panelWidth'))).toBe(516)
  })

  test('the status pill and zoom control give way as the panel narrows the canvas, never running under the toolbar', async ({
    window: page,
  }) => {
    const canvas = new CanvasPage(page)
    const panel = new NotePanel(page)
    await canvas.ready()
    await canvas.seed([{ key: 'a', x: 100, y: 120, title: 'Homepage redo' }])
    // The default 1440px window with the sidebar open leaves the row 1192px: everything fits.
    expect(await bottomRow(page)).toEqual({ pill: 'full', zoom: 'full', clear: true })

    // The default 440px panel leaves 740px: the pill shows the date alone, but still names the
    // count for screen readers.
    await canvas.cards.first().click()
    await page.keyboard.press('Enter')
    await panel.ready()
    await expect.poll(() => bottomRow(page)).toEqual({ pill: 'date', zoom: 'full', clear: true })
    await expect(page.getByTestId('status-pill')).toHaveAccessibleName(/Nothing done yet/)

    // 568px leaves 612px: the zoom control drops − and +.
    const handle = page.getByTestId('note-panel-handle')
    await handle.focus()
    for (let i = 0; i < 8; i++) await page.keyboard.press('ArrowLeft')
    await expect.poll(() => bottomRow(page)).toEqual({ pill: 'date', zoom: 'compact', clear: true })

    // 720px leaves 460px: the toolbar stands alone.
    for (let i = 0; i < 10; i++) await page.keyboard.press('ArrowLeft')
    await expect
      .poll(() => bottomRow(page))
      .toEqual({ pill: 'hidden', zoom: 'hidden', clear: true })

    // Closing the panel brings them all back.
    await page.keyboard.press('Escape')
    await page.keyboard.press('Escape')
    await expect(panel.root).toHaveCount(0)
    await expect.poll(() => bottomRow(page)).toEqual({ pill: 'full', zoom: 'full', clear: true })
  })

  test('the panel floats over the canvas, which centers its controls on what is left', async ({
    window: page,
  }) => {
    const canvas = new CanvasPage(page)
    const panel = new NotePanel(page)
    await canvas.ready()
    await canvas.seed([{ key: 'a', x: 100, y: 120, title: 'Homepage redo' }])
    const view = page.getByTestId('view-canvas')
    const toolbar = page.getByTestId('canvas-toolbar')
    const before = (await view.boundingBox())!
    await canvas.cards.first().click()
    await page.keyboard.press('Enter')
    await panel.ready()

    // 12px from the right and the bottom, 52px from the top (under the 44px top bar); the canvas
    // keeps its full width underneath.
    const box = (await panel.root.boundingBox())!
    const area = (await view.boundingBox())!
    expect(area.width).toBeCloseTo(before.width, 0)
    expect(area.x + area.width - (box.x + box.width)).toBeCloseTo(12, 0)
    expect(area.y + area.height - (box.y + box.height)).toBeCloseTo(12, 0)
    expect(box.y - area.y).toBeCloseTo(52, 0)
    expect(await panel.root.evaluate((el) => getComputedStyle(el).borderRadius)).toBe('16px')

    // The toolbar centers on the canvas left of the panel.
    await expect
      .poll(async () => {
        const bar = (await toolbar.boundingBox())!
        // + 0: a sub-pixel offset just below zero rounds to -0, which toBe tells apart from 0.
        return Math.round(bar.x + bar.width / 2 - (area.x + (box.x - area.x) / 2)) + 0
      })
      .toBe(0)

    // The header reads where the note lives and its title; the footer, when it was edited.
    await expect(page.getByTestId('note-panel-breadcrumb')).toHaveText('Canvas / Homepage redo')
    await expect(page.getByTestId('note-panel-edited')).toHaveText(/^Edited /)
    await expect(panel.status).toHaveText('Saved')

    // Full page covers the main area, with the title in a centered 720px column; it has no
    // resize handle and no close button (Esc goes back).
    await page.getByTestId('note-panel-full').click()
    await expect(panel.root).toHaveAttribute('data-mode', 'full')
    await expect
      .poll(async () => {
        const full = (await panel.root.boundingBox())!
        return [full.x - area.x, full.y - area.y, full.width - area.width].map(
          (d) => Math.round(d) + 0,
        )
      })
      .toEqual([0, 0, 0])
    await expect(page.getByTestId('note-panel-handle')).toHaveCount(0)
    await expect(page.getByTestId('note-panel-close')).toHaveCount(0)
    const title = (await panel.title.boundingBox())!
    expect(title.width).toBeCloseTo(720 - 80, 0)
    expect(await panel.title.evaluate((el) => getComputedStyle(el).fontSize)).toBe('36px')
    await page.keyboard.press('Escape')
    await expect(panel.root).toHaveAttribute('data-mode', 'side')
    await page.getByTestId('note-panel-close').click()
    await expect(panel.root).toHaveCount(0)
  })
})
