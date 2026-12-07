import type { ElectronApplication, Locator, Page } from '@playwright/test'
import { expect, fetchedPages, openedUrls, setPages, test } from './fixtures'
import { CanvasPage } from './pages/CanvasPage'
import { NotePanel } from './pages/NotePanel'

/** Drops a link dragged from a browser onto `target` at `at` (page px). */
async function dropUrl(target: Locator, url: string, at: { x: number; y: number }): Promise<void> {
  await target.evaluate(
    (el, { url, x, y }) => {
      const transfer = new DataTransfer()
      transfer.setData('text/uri-list', `# dragged from a browser\r\n${url}`)
      transfer.setData('text/plain', url)
      const init = {
        dataTransfer: transfer,
        clientX: x,
        clientY: y,
        bubbles: true,
        cancelable: true,
      }
      el.dispatchEvent(new DragEvent('dragover', init))
      el.dispatchEvent(new DragEvent('drop', init))
    },
    { url, ...at },
  )
}

async function storedLinks(canvas: CanvasPage) {
  return (await canvas.stored()).filter((i) => i.kind === 'link')
}

/** Hovers the middle of `el` with a stepped move, as a real pointer makes. */
async function hover(page: Page, el: Locator): Promise<void> {
  const b = (await el.boundingBox())!
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 8 })
}

test.describe('link cards', () => {
  let canvas: CanvasPage
  test.beforeEach(async ({ window }) => {
    canvas = new CanvasPage(window)
    await canvas.ready()
  })

  test('a pasted URL becomes a link card whose label can be edited and that opens', async ({
    app,
    window: page,
    consoleProblems,
  }) => {
    const links = page.getByTestId('link-card')
    await app.evaluate(({ clipboard }) => clipboard.writeText('https://www.github.com/sprawl/'))
    await canvas.root.click({ position: { x: 200, y: 520 } })
    await page.keyboard.press('Control+KeyV')

    await expect(links).toHaveCount(1)
    const link = links.first()
    await expect(link.getByTestId('link-card-letter')).toHaveText('G')
    await expect(link.getByTestId('link-card-label')).toHaveText('github.com/sprawl')
    await expect(link.getByTestId('link-card-domain')).toHaveText('github.com')
    await expect(link).toHaveAttribute('data-selected', 'true')
    // Centered under the pointer (snapped), at the link card's size; no note was made.
    await expect
      .poll(() => storedLinks(canvas))
      .toEqual([
        expect.objectContaining({
          url: 'https://www.github.com/sprawl/',
          title: null,
          refId: null,
          x: 72,
          y: 488,
          w: 260,
          h: 60,
        }),
      ])
    await expect(canvas.cards).toHaveCount(0)

    // Plain text is still a note.
    await app.evaluate(({ clipboard }) => clipboard.writeText('notes.txt'))
    await canvas.root.click({ position: { x: 600, y: 200 } })
    await page.keyboard.press('Control+KeyV')
    await expect(canvas.card('notes.txt')).toBeVisible()

    // A double-click edits the label: Esc keeps the old one, Enter saves the new one.
    await link.getByTestId('link-card-label').dblclick()
    const input = link.getByTestId('link-card-label-input')
    await expect(input).toBeFocused()
    await expect(input).toHaveAttribute('placeholder', 'github.com/sprawl')
    await page.keyboard.type('Never mind')
    await page.keyboard.press('Escape')
    await expect(link.getByTestId('link-card-label')).toHaveText('github.com/sprawl')
    await link.dblclick()
    await page.keyboard.type('  Sprawl   repo ')
    await page.keyboard.press('Enter')
    await expect(link.getByTestId('link-card-label')).toHaveText('Sprawl repo')
    await expect.poll(async () => (await storedLinks(canvas))[0]?.title).toBe('Sprawl repo')
    // One Ctrl+Z puts the address back.
    await page.keyboard.press('Control+z')
    await expect(link.getByTestId('link-card-label')).toHaveText('github.com/sprawl')
    await expect.poll(async () => (await storedLinks(canvas))[0]?.title).toBeNull()

    // A plain click selects, Ctrl+click opens it in the browser (recorded in E2E mode).
    await canvas.root.click({ position: { x: 600, y: 600 } })
    await link.click()
    await expect(link).toHaveAttribute('data-selected', 'true')
    expect(await openedUrls(app)).toEqual([])
    await canvas.root.click({ position: { x: 600, y: 600 } })
    await link.click({ modifiers: ['Control'] })
    await expect(link).toHaveAttribute('data-selected', 'true')
    await expect.poll(() => openedUrls(app)).toEqual(['https://www.github.com/sprawl/'])

    // The open button shows on hover and opens it too, without moving or selecting anything.
    const open = link.getByTestId('link-card-open')
    await hover(page, link)
    await expect(open).toHaveCSS('opacity', '1')
    await open.click()
    await expect.poll(async () => (await openedUrls(app)).length).toBe(2)
    expect((await storedLinks(canvas))[0]).toMatchObject({ x: 72, y: 488 })

    // The context menu has Open link and Edit label for a link card, and no note-only items.
    await link.click({ button: 'right' })
    await expect(page.getByTestId('menu-open-link')).toBeVisible()
    await expect(page.getByTestId('menu-done')).toHaveCount(0)
    await expect(page.getByTestId('menu-duplicate')).toHaveCount(0)
    await page.getByTestId('menu-edit-label').click()
    await expect(link.getByTestId('link-card-label-input')).toBeFocused()
    await page.keyboard.type('From the menu')
    await page.keyboard.press('Enter')
    await expect(link.getByTestId('link-card-label')).toHaveText('From the menu')
    await link.click({ button: 'right' })
    await page.getByTestId('menu-open-link').click()
    await expect.poll(async () => (await openedUrls(app)).length).toBe(3)
    expect(consoleProblems).toEqual([])
  })

  test('the Link tool asks for a URL where it is clicked', async ({
    window: page,
    consoleProblems,
  }) => {
    const links = page.getByTestId('link-card')
    const draft = page.getByTestId('link-draft')
    const field = page.getByTestId('link-draft-input')

    await page.keyboard.press('KeyL')
    await expect(page.getByTestId('tool-link')).toHaveAttribute('aria-pressed', 'true')
    await expect(canvas.root).toHaveClass(/cursor-crosshair/)
    const at = await canvas.pagePoint(400, 300)
    await page.mouse.click(at.x, at.y)
    await expect(field).toBeFocused()
    await expect(field).toHaveAttribute('placeholder', 'Paste a URL')
    // One card per click: the tool goes back to Select.
    await expect(page.getByTestId('tool-select')).toHaveAttribute('aria-pressed', 'true')

    // Something Sprawl can't open is marked and kept for fixing; nothing is stored.
    await page.keyboard.type('javascript:alert(1)')
    await page.keyboard.press('Enter')
    await expect(field).toHaveAttribute('aria-invalid', 'true')
    await expect(page.getByTestId('link-draft-hint')).toHaveText(
      'Only http, https and mailto links',
    )
    expect(await storedLinks(canvas)).toEqual([])

    // A bare address gets https://, and the card takes the draft's place.
    await field.fill('example.com/docs')
    await expect(field).not.toHaveAttribute('aria-invalid')
    await expect(draft.getByTestId('link-card-letter')).toHaveText('E')
    await page.keyboard.press('Enter')
    await expect(draft).toHaveCount(0)
    await expect(links).toHaveCount(1)
    await expect(links.getByTestId('link-card-label')).toHaveText('example.com/docs')
    await expect
      .poll(() => storedLinks(canvas))
      .toEqual([expect.objectContaining({ url: 'https://example.com/docs', x: 272, y: 272 })])

    // Esc drops a draft, and so does clicking away from an empty one.
    await page.keyboard.press('KeyL')
    await page.mouse.click(at.x + 300, at.y + 200)
    await expect(field).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(draft).toHaveCount(0)
    await page.keyboard.press('KeyL')
    await page.mouse.click(at.x + 300, at.y + 200)
    await expect(field).toBeFocused()
    await canvas.root.click({ position: { x: 100, y: 100 } })
    await expect(draft).toHaveCount(0)
    // Esc with the tool on just puts Select back.
    await page.keyboard.press('KeyL')
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('tool-select')).toHaveAttribute('aria-pressed', 'true')
    expect(await storedLinks(canvas)).toHaveLength(1)
    expect(consoleProblems).toEqual([])
  })

  test('a link dragged in from a browser becomes a link card where it is dropped', async ({
    window: page,
    consoleProblems,
  }) => {
    await dropUrl(canvas.root, 'mailto:hello@example.com', await canvas.pagePoint(500, 400))
    const link = page.getByTestId('link-card')
    await expect(link).toHaveCount(1)
    await expect(link.getByTestId('link-card-label')).toHaveText('hello@example.com')
    await expect
      .poll(() => storedLinks(canvas))
      .toEqual([expect.objectContaining({ url: 'mailto:hello@example.com', x: 368, y: 368 })])
    // Deleting it is one Ctrl+Z away from coming back.
    await page.keyboard.press('Delete')
    await expect(link).toHaveCount(0)
    await page.keyboard.press('Control+z')
    await expect(link).toHaveCount(1)
    expect(consoleProblems).toEqual([])
  })
})

/** A page with Open Graph tags (E2E never reaches the web: main sees it through a test hook). */
const POST = 'https://example.test/post'
const POST_HTML = `<!doctype html><html><head>
  <title>Fallback title</title>
  <meta property="og:title" content="Sprawl ships">
  <meta property="og:description" content="A canvas for everything.">
  <meta property="og:image" content="https://img.test/card.png">
  <link rel="icon" href="https://img.test/icon.png">
</head><body></body></html>`
/** A 1×1 PNG, served for the page's image and icon. */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
)

/** Serves the page's image and icon, or (with `fail`) refuses them, as when offline. */
async function serveImages(page: Page, fail = false): Promise<void> {
  await page.route('https://img.test/**', (route) =>
    fail ? route.abort() : route.fulfill({ contentType: 'image/png', body: PNG }),
  )
}

async function pasteLink(
  app: ElectronApplication,
  page: Page,
  canvas: CanvasPage,
  url: string,
): Promise<void> {
  await app.evaluate(({ clipboard }, u) => clipboard.writeText(u), url)
  await canvas.root.click({ position: { x: 200, y: 200 } })
  await page.keyboard.press('Control+KeyV')
}

test.describe('link previews', () => {
  let canvas: CanvasPage
  test.beforeEach(async ({ window }) => {
    canvas = new CanvasPage(window)
    await canvas.ready()
  })

  test("a link card shows the page's title, description, image and icon", async ({
    app,
    window: page,
    consoleProblems,
  }) => {
    await serveImages(page)
    await setPages(app, { [POST]: POST_HTML })
    await pasteLink(app, page, canvas, POST)

    const link = page.getByTestId('link-card')
    await expect(link).toHaveAttribute('data-rich', 'true')
    await expect(link.getByTestId('link-card-label')).toHaveText('Sprawl ships')
    await expect(link.getByTestId('link-card-description')).toHaveText('A canvas for everything.')
    await expect(link.getByTestId('link-card-domain')).toHaveText('example.test')
    await expect(link.getByTestId('link-card-image')).toHaveJSProperty('naturalWidth', 1)
    await expect(link.locator('[data-icon="site"]')).toHaveCount(1)
    // The card grows to the rich size; the page's title isn't stored as its label.
    await expect
      .poll(() => storedLinks(canvas))
      .toEqual([expect.objectContaining({ url: POST, title: null, w: 260, h: 232 })])
    await expect.poll(() => link.boundingBox()).toMatchObject({ width: 260, height: 232 })

    // Growing follows the page, so it's no undo step: one Ctrl+Z takes the paste away.
    await page.keyboard.press('Control+z')
    await expect(link).toHaveCount(0)
    await page.keyboard.press('Control+Shift+KeyZ')
    await expect(link).toHaveAttribute('data-rich', 'true')

    // A label still wins over the page's title, and an empty one goes back to it.
    await link.getByTestId('link-card-label').dblclick()
    const input = link.getByTestId('link-card-label-input')
    await expect(input).toHaveAttribute('placeholder', 'Sprawl ships')
    await input.fill('Read later')
    await page.keyboard.press('Enter')
    await expect(link.getByTestId('link-card-label')).toHaveText('Read later')
    await expect
      .poll(() => storedLinks(canvas))
      .toEqual([expect.objectContaining({ title: 'Read later' })])

    // The page was asked once, however often the card showed.
    expect(await fetchedPages(app)).toEqual([POST])
    expect(consoleProblems).toEqual([])
  })

  test("a card keeps its size when the image doesn't load, and a page that can't be reached stays compact", async ({
    app,
    window: page,
    consoleProblems,
  }) => {
    await serveImages(page, true)
    await setPages(app, { [POST]: POST_HTML })
    await pasteLink(app, page, canvas, POST)

    const link = page.getByTestId('link-card')
    await expect(link.getByTestId('link-card-image-fallback')).toBeVisible()
    await expect(link.getByTestId('link-card-image')).toHaveCount(0)
    // No icon either: the domain's letter, in the image's place too.
    await expect(link.getByTestId('link-card-image-fallback')).toHaveText('E')
    await expect
      .poll(() => storedLinks(canvas))
      .toEqual([expect.objectContaining({ w: 260, h: 232 })])

    await page.keyboard.press('Delete')
    await pasteLink(app, page, canvas, 'https://offline.test/')
    await expect(link.getByTestId('link-card-label')).toHaveText('offline.test')
    await expect.poll(() => fetchedPages(app)).toContain('https://offline.test/')
    await expect(link).not.toHaveAttribute('data-rich')
    await expect(link.getByTestId('link-card-letter')).toHaveText('O')
    await expect
      .poll(() => storedLinks(canvas))
      .toEqual([expect.objectContaining({ w: 260, h: 60 })])
    // Only the refused image and icon complain.
    const refused = /Failed to load resource: net::ERR_FAILED/
    expect(consoleProblems.filter((p) => !refused.test(p))).toEqual([])
    consoleProblems.splice(0)
  })

  test("a note's link shows the page's title and icon until it's given a label", async ({
    app,
    window: page,
    consoleProblems,
  }) => {
    await serveImages(page)
    await setPages(app, { [POST]: POST_HTML })
    await canvas.seed([{ key: 'a', x: 100, y: 120, title: 'Reading' }])
    await canvas.cards.first().click()
    await page.keyboard.press('Enter')
    const panel = new NotePanel(page)
    await panel.ready()

    await panel.addLink('example.test/post')
    const row = page.getByTestId('note-link')
    await expect(row.getByTestId('note-link-open')).toHaveText('Sprawl ships')
    await expect(row.getByTestId('note-link-icon')).toHaveAttribute('data-icon', 'site')

    await row.hover()
    await row.getByTestId('note-link-edit').click()
    const input = page.getByTestId('note-link-label-input')
    await expect(input).toHaveAttribute('placeholder', 'Sprawl ships')
    await input.fill('Launch post')
    await page.keyboard.press('Enter')
    await expect(row.getByTestId('note-link-open')).toHaveText('Launch post')
    expect(consoleProblems).toEqual([])
  })

  test("a URL pasted into a note stays a link, or becomes a bookmark with the page's preview", async ({
    app,
    window: page,
    consoleProblems,
  }) => {
    await serveImages(page)
    await setPages(app, { [POST]: POST_HTML })
    await canvas.seed([{ key: 'a', x: 100, y: 120, title: 'Reading' }])
    await canvas.cards.first().click()
    await page.keyboard.press('Enter')
    const panel = new NotePanel(page)
    await panel.ready()
    const menu = page.getByTestId('paste-link-menu')
    const bookmark = page.getByTestId('bookmark')
    const links = panel.editor.locator(`a[href="${POST}"]`)
    await app.evaluate(({ clipboard }, u) => clipboard.writeText(u), POST)

    // Esc keeps it a link in the text (so does any other key).
    await panel.typeLines('Read ')
    await page.keyboard.press('Control+v')
    await expect(menu).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(menu).toHaveCount(0)
    await expect(panel.root).toBeVisible()
    await expect(links).toHaveCount(1)
    await expect(bookmark).toHaveCount(0)

    // ↓ Enter makes a bookmark: the URL leaves the text and the page's card takes its line.
    await page.keyboard.press('Enter')
    await page.keyboard.press('Control+v')
    await expect(menu).toBeVisible()
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    await expect(menu).toHaveCount(0)
    await expect(bookmark).toHaveAttribute('data-rich', 'true')
    await expect(bookmark.getByTestId('bookmark-title')).toHaveText('Sprawl ships')
    await expect(bookmark.getByTestId('bookmark-description')).toHaveText(
      'A canvas for everything.',
    )
    await expect(bookmark.getByTestId('bookmark-domain')).toHaveText('example.test')
    await expect(bookmark.getByTestId('bookmark-image')).toHaveJSProperty('naturalWidth', 1)
    await expect(links).toHaveCount(1)
    await panel.saved()
    const blocks = JSON.parse((await panel.stored()).bodyJson) as {
      type: string
      props: { url?: string }
    }[]
    expect(blocks.filter((b) => b.type === 'bookmark').map((b) => b.props.url)).toEqual([POST])
    expect((await panel.stored()).bodyText).toContain(POST)

    // A click opens the page in the browser.
    await bookmark.click()
    await expect.poll(() => openedUrls(app)).toEqual([POST])

    // From the / menu, an empty bookmark asks for its link.
    await panel.editor.locator('[data-content-type="paragraph"]').last().click()
    await page.keyboard.type('/bookmark')
    await expect(page.getByTestId('slash-menu-option')).toHaveCount(1)
    await page.keyboard.press('Enter')
    const input = page.getByTestId('bookmark-input')
    await expect(input).toBeFocused()
    await input.fill('example.test/post')
    await page.keyboard.press('Enter')
    await expect(bookmark).toHaveCount(2)
    await expect(bookmark.nth(1).getByTestId('bookmark-title')).toHaveText('Sprawl ships')
    // The page was asked once for both.
    expect(await fetchedPages(app)).toEqual([POST])
    expect(consoleProblems).toEqual([])
  })
})
