import { expect, test } from './fixtures'
import { CanvasPage } from './pages/CanvasPage'
import { NotePanel } from './pages/NotePanel'

test.describe('[[links]] between notes', () => {
  test('[[ links one note to another; the target lists it under "Linked from"; renames and deletes show on the pill', async ({
    window: page,
    consoleProblems,
  }) => {
    const canvas = new CanvasPage(page)
    const panel = new NotePanel(page)
    await canvas.ready()
    await canvas.seed([
      { key: 'a', x: 120, y: 120, title: 'Launch plan' },
      { key: 'b', x: 120, y: 320, title: 'Homepage redo' },
    ])
    await canvas.card('Launch plan').click()
    await page.getByTestId('selection-open').click()
    await panel.ready()

    // `[[` opens the picker; what follows narrows it, and Enter puts a pill in its place.
    await panel.typeLines('Ship the ')
    await page.keyboard.type('[[')
    const picker = page.getByTestId('ref-picker')
    await expect(picker).toBeVisible()
    // The note being written in isn't offered.
    await expect(picker.getByTestId('ref-picker-option')).toHaveText(['Homepage redoNote'])
    await page.keyboard.type('home')
    await expect(picker.getByTestId('ref-picker-option')).toHaveCount(1)
    await page.keyboard.press('Enter')
    await expect(picker).toHaveCount(0)
    const pill = panel.editor.getByTestId('ref-pill')
    await expect(pill).toHaveText('Homepage redo')
    await expect(pill).toHaveAttribute('data-ref-id', 'n-b')
    await page.keyboard.type('on Monday.')

    // Esc closes the picker and keeps the text as typed.
    await page.keyboard.press('Enter')
    await page.keyboard.type('[[zz')
    await expect(picker).toBeVisible()
    await expect(picker).toContainText('No notes or drawings match')
    await page.keyboard.press('Escape')
    await expect(picker).toHaveCount(0)
    await expect(panel.editor).toContainText('[[zz')
    await expect(panel.root).toBeVisible()
    await panel.saved()
    await expect
      .poll(async () => (await panel.stored()).bodyText)
      .toBe('Ship the Homepage redo on Monday.\n[[zz')

    // Clicking the pill opens the target, which is linked from the first note.
    await pill.click()
    await expect(panel.title).toHaveValue('Homepage redo')
    const backlinks = page.getByTestId('backlinks')
    await expect(backlinks).toContainText('Linked from 1 note')
    const row = backlinks.getByTestId('backlink')
    await expect(row).toHaveAttribute('data-note-id', 'n-a')
    await expect(row).toContainText('Launch plan')
    await expect(row).toContainText('Ship the Homepage redo on Monday.')

    // A rename shows on the pill.
    await panel.title.click()
    await page.keyboard.press('Control+A')
    await page.keyboard.type('Homepage v2')
    await panel.saved()
    await row.click()
    await expect(panel.title).toHaveValue('Launch plan')
    await expect(pill).toHaveText('Homepage v2')

    // Deleting the target: the pill reads "Deleted note", struck through, and opens nothing.
    await canvas.card('Homepage v2').click()
    await page.keyboard.press('Delete')
    await expect(canvas.cards).toHaveCount(1)
    await expect(pill).toHaveText('Deleted note')
    await expect(pill).toHaveAttribute('data-deleted', 'true')
    await expect(pill).toHaveCSS('text-decoration-line', 'line-through')
    await pill.click({ force: true })
    await expect(panel.title).toHaveValue('Launch plan')
    // Undo brings it back.
    await page.getByTestId('toast-undo').click()
    await expect(pill).toHaveText('Homepage v2')
    expect(consoleProblems).toEqual([])
  })
})
