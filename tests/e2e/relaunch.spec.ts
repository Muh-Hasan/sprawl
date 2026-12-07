import { closeLikeAUser, expect, relaunch, test } from './fixtures'
import { CanvasPage } from './pages/CanvasPage'
import { ListPage } from './pages/ListPage'
import { NotePanel } from './pages/NotePanel'

/**
 * The whole "pick up where you left off" promise in one session: change everything that's
 * remembered, close the window while the last keystrokes are still in the debounce, and check
 * the next launch has all of it (ARCHITECTURE §10.3).
 */
test('close mid-typing and relaunch: the text is saved, and the viewport, panel width and list filter are restored', async ({
  app,
  window: page,
  dirs,
  consoleProblems,
}) => {
  const canvas = new CanvasPage(page)
  const panel = new NotePanel(page)
  const list = new ListPage(page)
  await canvas.ready()
  // Edited order puts Groceries first once it's typed in; Title A–Z puts Apples first.
  await canvas.seed([
    { key: 'a', x: 100, y: 120, title: 'Apples' },
    { key: 'g', x: 400, y: 120, title: 'Groceries' },
  ])
  await list.seed([{ id: 'z', title: 'Zucchini', color: 'sage' }])

  // The list filter: the All tab, sand only, sorted by title.
  await list.open()
  await list.tab('all').click()
  await list.color('sand').click()
  await page.getByTestId('list-sort').click()
  await page.getByTestId('list-sort-title').click()
  await expect.poll(() => list.titles()).toEqual(['Apples', 'Groceries'])
  await page.getByTestId('sidebar-canvas').click()
  await canvas.ready()

  // The viewport: zoomed in a step.
  await page.keyboard.press('Control+Equal')
  await expect(canvas.zoomLabel).toHaveText('110%')

  // The panel width: three 16px steps wider than the default 440.
  await canvas.card('Groceries').click()
  await page.keyboard.press('Enter')
  await panel.ready()
  await page.getByTestId('note-panel-handle').focus()
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowLeft')
  await expect.poll(async () => Math.round((await panel.root.boundingBox())?.width ?? 0)).toBe(488)

  // Then type, pan with the wheel over the canvas, and close before either save goes out.
  const zoomed = await canvas.viewport()
  const c = await canvas.center()
  await panel.typeLines('Milk', '[] eggs')
  await page.mouse.move(c.x, c.y)
  await page.mouse.wheel(0, 120)
  const moved = { ...zoomed, y: zoomed.y - 120 }
  // Poll fast: the default backoff would outlast both debounces.
  await expect.poll(() => canvas.viewport(), { intervals: [20] }).toEqual(moved)
  await expect(panel.status).toHaveAttribute('data-status', 'saving')
  await closeLikeAUser(app)

  await relaunch(dirs, consoleProblems, async (_app, next) => {
    const canvas2 = new CanvasPage(next)
    const panel2 = new NotePanel(next)
    const list2 = new ListPage(next)
    await canvas2.ready()
    await expect.poll(() => canvas2.viewport()).toEqual(moved)
    await expect(canvas2.zoomLabel).toHaveText('110%')

    const card = canvas2.card('Groceries')
    await expect(card.getByTestId('note-card-preview')).toHaveText('Milk\neggs')
    await expect(card.getByTestId('chip-checklist')).toHaveText('0/1')

    await card.click()
    await next.keyboard.press('Enter')
    await panel2.ready()
    expect(Math.round((await panel2.root.boundingBox())?.width ?? 0)).toBe(488)
    await next.keyboard.press('Escape')
    await expect(panel2.root).toHaveCount(0)

    await list2.open()
    await expect(list2.tab('all')).toHaveAttribute('data-state', 'on')
    await expect(list2.color('sand')).toHaveAttribute('aria-pressed', 'true')
    await expect(list2.color('sage')).toHaveAttribute('aria-pressed', 'false')
    await expect(next.getByTestId('list-sort')).toHaveText('Title A–Z')
    await expect.poll(() => list2.titles()).toEqual(['Apples', 'Groceries'])
  })
})
