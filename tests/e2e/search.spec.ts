import type { Page } from '@playwright/test'
import { expect, setNow, test } from './fixtures'
import { CanvasPage } from './pages/CanvasPage'
import { ListPage } from './pages/ListPage'
import { LogPage } from './pages/LogPage'
import { NotePanel } from './pages/NotePanel'
import { Palette } from './pages/Palette'

/** A local wall-clock instant in November 2026 (the tests and the app share the timezone). */
const local = (d: number, h: number, m = 0) => new Date(2026, 10, d, h, m).getTime()

/** A BlockNote body of plain paragraphs, one per line. */
const body = (...lines: string[]): string =>
  JSON.stringify(
    lines.map((line, i) => ({
      id: `p${i}`,
      type: 'paragraph',
      props: {},
      content: [{ type: 'text', text: line, styles: {} }],
      children: [],
    })),
  )

/** Writes a note's body straight through the API. */
const writeBody = (page: Page, id: string, ...lines: string[]): Promise<unknown> =>
  page.evaluate(([id, json]) => self.sprawl.notes.update(id, { bodyJson: json }), [
    id,
    body(...lines),
  ] as const)

test.describe('full-text search in the palette', () => {
  test.beforeEach(async ({ window: page }) => {
    await new CanvasPage(page).ready()
  })

  test('finds a note by a body word, marks it, and Enter glides the canvas to the card', async ({
    window: page,
  }) => {
    const palette = new Palette(page)
    const list = new ListPage(page)
    const canvas = new CanvasPage(page)
    const panel = new NotePanel(page)
    await list.seed([
      { id: 'trip', title: 'Lisbon trip', color: 'sky', card: { x: 3800, y: 2600 } },
      { id: 'other', title: 'Groceries', card: { x: 0, y: 0 } },
    ])
    await writeBody(page, 'trip', 'Book the hotel near Alfama', 'Pack the travel adapter')
    await writeBody(page, 'other', 'eggs, milk')
    // From the list, so the canvas loads the seeded cards when it opens again.
    await list.open()

    await palette.open()
    // Words are matched as the start of a word, in any order, case aside.
    await palette.input.fill('ADAPT trav')
    await expect(palette.notes).toHaveCount(1)
    const row = palette.note('trip')
    await expect(row).toContainText('Lisbon trip')
    await expect(row).toContainText('Pack the travel adapter')
    await expect(row.locator('mark')).toHaveText(['travel', 'adapter'])
    await expect(page.getByTestId('palette').locator('[cmdk-group-heading]')).toHaveText(['Notes'])

    // Not inside a word.
    await palette.input.fill('dapter')
    await expect(palette.notes).toHaveCount(0)

    await palette.input.fill('alfama')
    await expect(palette.selected).toHaveAttribute('data-testid', 'palette-note-trip')
    await page.keyboard.press('Enter')
    await expect(palette.root).toBeHidden()
    await panel.ready()
    expect(await panel.noteId()).toBe('trip')
    await canvas.ready()
    await expect(canvas.card('Lisbon trip')).toHaveAttribute('data-selected', /.*/)
    // The card ends up in the middle of the canvas the panel leaves.
    await expect
      .poll(async () => {
        const [card, view, side] = await Promise.all([
          canvas.card('Lisbon trip').boundingBox(),
          canvas.root.boundingBox(),
          panel.root.boundingBox(),
        ])
        if (!card || !view || !side) return Infinity
        const dx = card.x + card.width / 2 - (view.x + (side.x - view.x) / 2)
        const dy = card.y + card.height / 2 - (view.y + view.height / 2)
        return Math.round(Math.hypot(dx, dy))
      })
      .toBeLessThan(40)
  })

  test('finds a drawing by its text, and Enter opens it on the canvas', async ({
    window: page,
  }) => {
    const palette = new Palette(page)
    const canvas = new CanvasPage(page)
    const id = await page.evaluate(async () => {
      const d = await self.sprawl.drawings.create('Signup flow')
      const scene = {
        elements: [{ type: 'text', text: 'Verify email', originalText: 'Verify email' }],
        appState: {},
        files: {},
      }
      await self.sprawl.drawings.save(d.id, JSON.stringify(scene), null)
      return d.id
    })

    await palette.open()
    await palette.input.fill('verify')
    const row = page.getByTestId(`palette-drawing-${id}`)
    await expect(row).toContainText('Signup flow')
    await expect(row).toContainText('Verify email')
    await expect(row.locator('mark')).toHaveText(['Verify'])
    // It has no card yet: it lives in the List's Drawings.
    await expect(row).toContainText('List')
    await expect(page.getByTestId('palette').locator('[cmdk-group-heading]')).toHaveText([
      'Drawings',
    ])

    await page.keyboard.press('Enter')
    await expect(palette.root).toBeHidden()
    // Opening it places a card and opens the editor on it.
    await expect(page.getByTestId('drawing-editor')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('drawing-editor')).toHaveCount(0)
    await expect(canvas.root.getByTestId('drawing-card')).toHaveCount(1)
  })

  test('finds a log entry, and Enter opens its day on it', async ({ app, window: page }) => {
    const palette = new Palette(page)
    const log = new LogPage(page)
    await setNow(app, page, local(26, 10))
    await page.evaluate(
      async ([at]) => {
        for (let h = 8; h < 20; h++) {
          await self.sprawl.log.addManual('2026-11-24', `Filler ${h}`, at - (20 - h) * 3_600_000)
        }
        await self.sprawl.log.addManual('2026-11-24', 'Called the plumber about the leak', at)
      },
      [local(24, 20, 30)] as const,
    )

    await palette.open()
    await palette.input.fill('plumb')
    const rows = palette.root.locator('[data-testid^="palette-log-"]')
    await expect(rows).toHaveCount(1)
    await expect(rows).toContainText('Called the plumber about the leak')
    await expect(rows).toContainText('24 Nov 20:30')
    await expect(rows.locator('mark')).toHaveText(['plumber'])
    await expect(page.getByTestId('palette').locator('[cmdk-group-heading]')).toHaveText(['Log'])

    await page.keyboard.press('Enter')
    await expect(palette.root).toBeHidden()
    await log.showing('2026-11-24')
    const entry = log.entry('Called the plumber about the leak')
    await expect(entry).toBeInViewport()
    await expect(entry).toHaveClass(/animate-row-highlight/)
  })

  test('groups come notes, drawings, log, then commands; > lists commands only', async ({
    window: page,
  }) => {
    const palette = new Palette(page)
    await new ListPage(page).seed([{ id: 'n', title: 'New pricing', card: { x: 0, y: 0 } }])
    await page.evaluate(async () => {
      await self.sprawl.drawings.create('New logo')
      const today = new Date()
      const day = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
      await self.sprawl.log.addManual(day, 'New hire started')
    })

    await palette.open()
    await palette.input.fill('new')
    await expect(page.getByTestId('palette').locator('[cmdk-group-heading]')).toHaveText([
      'Notes',
      'Drawings',
      'Log',
      'Commands',
    ])
    await expect(palette.selected).toHaveAttribute('data-testid', 'palette-note-n')

    await palette.input.fill('>new')
    await expect(page.getByTestId('palette').locator('[cmdk-group-heading]')).toHaveText([
      'Commands',
    ])
    await expect(palette.selected).toHaveAttribute('data-testid', 'palette-command-new-note')
    await page.keyboard.press('ArrowDown')
    await expect(palette.selected).toHaveAttribute('data-testid', 'palette-command-new-drawing')
    await page.keyboard.press('Enter')
    await expect(page.getByTestId('drawing-editor')).toBeVisible()
  })
})
