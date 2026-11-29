import { readdir, rm, writeFile } from 'node:fs/promises'
import { join, relative, sep } from 'node:path'
import type { Locator, Page } from '@playwright/test'
import { expect, openedFiles, stubFolderPicker, test } from './fixtures'
import { CanvasPage } from './pages/CanvasPage'
import { NotePanel } from './pages/NotePanel'

/** A real 3×2 PNG. */
const PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAAMAAAACCAIAAAASFvFNAAAADklEQVR4nGNogAEGOAsAWhQJAbISPYcAAAAASUVORK5CYII='

/** A different image: a real 1×1 PNG. */
const DOT =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

interface FakeFile {
  name: string
  type: string
  /** The bytes, base64. */
  data: string
}

/** Pastes files into the editor, as Ctrl+V with a screenshot on the clipboard does. */
async function pasteFiles(body: Locator, files: FakeFile[]): Promise<void> {
  await body.evaluate((el, list) => {
    const transfer = new DataTransfer()
    for (const f of list) {
      const bytes = Uint8Array.from(atob(f.data), (c) => c.charCodeAt(0))
      transfer.items.add(new File([bytes], f.name, { type: f.type }))
    }
    el.dispatchEvent(
      new ClipboardEvent('paste', { clipboardData: transfer, bubbles: true, cancelable: true }),
    )
  }, files)
}

/** Drops files from Explorer onto `target`, at `at` (page px) or else its middle. */
async function dropFiles(
  target: Locator,
  files: FakeFile[],
  at?: { x: number; y: number },
): Promise<void> {
  const box = await target.boundingBox()
  if (!box) throw new Error('The drop target is not visible')
  await target.evaluate(
    (el, { list, x, y }) => {
      const transfer = new DataTransfer()
      for (const f of list) {
        const bytes = Uint8Array.from(atob(f.data), (c) => c.charCodeAt(0))
        transfer.items.add(new File([bytes], f.name, { type: f.type }))
      }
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
    { list: files, x: at?.x ?? box.x + box.width / 2, y: at?.y ?? box.y + box.height / 2 },
  )
}

/** Every file under the vault's attachments folder, relative to the vault, with `/`. */
async function attachmentFiles(vault: string): Promise<string[]> {
  const dir = join(vault, 'attachments')
  const entries = await readdir(dir, { recursive: true, withFileTypes: true }).catch(() => [])
  return entries
    .filter((e) => e.isFile())
    .map((e) => relative(vault, join(e.parentPath, e.name)).split(sep).join('/'))
}

async function openNote(page: Page): Promise<NotePanel> {
  const canvas = new CanvasPage(page)
  const panel = new NotePanel(page)
  await canvas.ready()
  await canvas.seed([{ key: 'a', x: 100, y: 120, title: 'Homepage redo' }])
  await canvas.cards.first().click()
  await page.keyboard.press('Enter')
  await panel.ready()
  return panel
}

test.describe('attachments', () => {
  test('a pasted image is copied into the vault once and shown in the note', async ({
    window: page,
    dirs,
    consoleProblems,
  }) => {
    const panel = await openNote(page)
    const card = new CanvasPage(page).cards.first()
    const images = panel.editor.locator('[data-content-type="image"] img')

    await panel.typeLines('The new hero:')
    await pasteFiles(panel.body, [{ name: 'image.png', type: 'image/png', data: PNG }])
    await expect(images).toHaveCount(1)
    await expect(images.first()).toHaveAttribute('src', /^sprawl-file:\/\/attachment\/[\w-]+$/)
    // The protocol serves the file: the image decodes at its real size.
    await expect
      .poll(() => images.first().evaluate((img: HTMLImageElement) => img.naturalWidth))
      .toBe(3)

    const month = await page.evaluate(() => {
      const d = new Date()
      return `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}`
    })
    const stored = await attachmentFiles(dirs.vault)
    expect(stored).toHaveLength(1)
    expect(stored[0]).toMatch(new RegExp(`^attachments/${month}/[\\w-]+-image\\.png$`))

    // The same image again is a second block over the same single file.
    await pasteFiles(panel.body, [{ name: 'image.png', type: 'image/png', data: PNG }])
    await expect(images).toHaveCount(2)
    expect(await images.nth(1).getAttribute('src')).toBe(await images.first().getAttribute('src'))
    expect(await attachmentFiles(dirs.vault)).toEqual(stored)

    await panel.saved()
    await expect(card.getByTestId('chip-attachments')).toHaveText('2')
    const body = JSON.parse((await panel.stored()).bodyJson) as {
      type: string
      props?: { url?: string }
    }[]
    expect(body.filter((b) => b.type === 'image').map((b) => b.props?.url)).toEqual([
      await images.first().getAttribute('src'),
      await images.first().getAttribute('src'),
    ])
    expect(consoleProblems).toEqual([])
  })

  test('a dropped file becomes a file block that opens the vault copy', async ({
    app,
    window: page,
    dirs,
    consoleProblems,
  }) => {
    const panel = await openNote(page)
    await panel.typeLines('Brand guidelines attached.')
    const pdf = Buffer.from('%PDF-1.4\n% sprawl test\n').toString('base64')
    await dropFiles(panel.editor.locator('.bn-block-content').first(), [
      { name: 'Brand Guidelines.pdf', type: 'application/pdf', data: pdf },
    ])

    const fileBlock = panel.editor.locator('[data-content-type="file"]')
    await expect(fileBlock).toHaveCount(1)
    await expect(fileBlock).toContainText('Brand Guidelines.pdf')
    const stored = await attachmentFiles(dirs.vault)
    expect(stored).toHaveLength(1)
    expect(stored[0]).toMatch(/-brand-guidelines\.pdf$/)

    // Selecting the block shows its toolbar; Open hands the attachment to main.
    await fileBlock.locator('.bn-file-name-with-icon').click()
    await page.getByRole('button', { name: 'Open file' }).click()
    await expect.poll(() => openedFiles(app)).toEqual([{ id: expect.any(String), how: 'open' }])
    expect(consoleProblems).toEqual([])
  })

  test('the / menu offers Image and File, and an empty block picks a file', async ({
    window: page,
  }) => {
    const panel = await openNote(page)
    await panel.body.click()
    await page.keyboard.type('/image')
    const menu = page.locator('.bn-suggestion-menu')
    await expect(menu.getByText('Image', { exact: true })).toBeVisible()
    await page.keyboard.press('Enter')
    await expect(panel.editor.locator('[data-content-type="image"]')).toHaveCount(1)
    // Its panel picks a file from the PC.
    await expect(page.getByTestId('file-panel-choose')).toHaveText('Choose an image…')
    await page.getByTestId('file-panel-input').setInputFiles({
      name: 'chosen.png',
      mimeType: 'image/png',
      buffer: Buffer.from(PNG, 'base64'),
    })
    await expect(page.getByTestId('file-panel')).toHaveCount(0)
    await expect(panel.editor.locator('[data-content-type="image"] img')).toHaveAttribute(
      'src',
      /^sprawl-file:\/\/attachment\//,
    )

    await panel.typeLines('/file')
    await expect(menu.getByText('File', { exact: true })).toBeVisible()
  })

  test('a dropped image becomes an image card, stored once however often it is dropped', async ({
    window: page,
    dirs,
    consoleProblems,
  }) => {
    const canvas = new CanvasPage(page)
    await canvas.ready()
    const images = page.getByTestId('image-card')
    const png = { name: 'Hero shot.png', type: 'image/png', data: PNG }
    await dropFiles(canvas.root, [png], await canvas.pagePoint(400, 300))

    await expect(images).toHaveCount(1)
    const img = images.getByTestId('image-card-img')
    await expect(img).toHaveAttribute('src', /^sprawl-file:\/\/attachment\/[\w-]+$/)
    await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBe(3)
    // Centered on the drop point (snapped), at the image's 3:2 ratio, longest side 320.
    await expect
      .poll(async () => (await canvas.stored()).find((i) => i.kind === 'image'))
      .toMatchObject({ title: 'Hero shot.png', w: 320, h: 213, x: 240, y: 192 })
    await expect(images).toHaveAttribute('data-selected', 'true')
    expect(await attachmentFiles(dirs.vault)).toEqual([
      expect.stringMatching(/^attachments\/\d{4}\/\d{2}\/[\w-]+-hero-shot\.png$/),
    ])

    // The same bytes again: no second card or file; the card that has them is selected.
    await page.keyboard.press('Escape')
    await expect(images).not.toHaveAttribute('data-selected')
    await dropFiles(canvas.root, [{ ...png, name: 'copy.png' }], await canvas.pagePoint(900, 500))
    await expect(images).toHaveAttribute('data-selected', 'true')
    await expect(page.getByText('That image is already on the canvas')).toBeVisible()
    expect(await attachmentFiles(dirs.vault)).toHaveLength(1)
    expect((await canvas.stored()).filter((i) => i.kind === 'image')).toHaveLength(1)

    // Any other file becomes a note holding it, with the attachment chip.
    const pdf = Buffer.from('%PDF-1.4\n% sprawl test\n').toString('base64')
    await dropFiles(canvas.root, [{ name: 'Brief.pdf', type: 'application/pdf', data: pdf }])
    const note = canvas.card('Brief.pdf')
    await expect(note).toBeVisible()
    await expect(note.getByTestId('chip-attachments')).toHaveText('1')
    expect(await attachmentFiles(dirs.vault)).toHaveLength(2)

    // A screenshot pasted on the canvas is an image card too, and one Ctrl+Z takes it back.
    await pasteFiles(page.locator('body'), [{ name: 'image.png', type: 'image/png', data: DOT }])
    await expect(images).toHaveCount(2)
    expect(await attachmentFiles(dirs.vault)).toHaveLength(3)
    await page.keyboard.press('Control+z')
    await expect(images).toHaveCount(1)
    expect(consoleProblems).toEqual([])
  })

  test('the Image tool picks images, and a double-click shows one full window', async ({
    window: page,
    consoleProblems,
  }) => {
    const canvas = new CanvasPage(page)
    await canvas.ready()
    const chooser = page.waitForEvent('filechooser')
    await page.getByTestId('tool-image').click()
    await (
      await chooser
    ).setFiles({ name: 'diagram.png', mimeType: 'image/png', buffer: Buffer.from(PNG, 'base64') })
    const card = page.getByTestId('image-card')
    await expect(card).toHaveCount(1)
    await expect(card.getByTestId('image-card-name')).toHaveText('diagram.png')

    await card.dblclick()
    const lightbox = page.getByTestId('image-lightbox')
    await expect(lightbox).toBeVisible()
    const src = await card.getByTestId('image-card-img').getAttribute('src')
    await expect(lightbox.getByTestId('image-lightbox-img')).toHaveAttribute('src', src!)
    await page.keyboard.press('Escape')
    await expect(lightbox).toHaveCount(0)
    // Esc closed the lightbox only; the card is still selected.
    await expect(card).toHaveAttribute('data-selected', 'true')

    // I opens the picker too, for several images at once.
    const again = page.waitForEvent('filechooser')
    await page.keyboard.press('i')
    expect((await again).isMultiple()).toBe(true)
    expect(consoleProblems).toEqual([])
  })

  test('an image whose file is gone shows a placeholder to locate or remove it', async ({
    app,
    window: page,
    dirs,
    consoleProblems,
  }) => {
    const canvas = new CanvasPage(page)
    await canvas.ready()
    await dropFiles(canvas.root, [{ name: 'shot.png', type: 'image/png', data: PNG }])
    await expect(page.getByTestId('image-card-img')).toBeVisible()
    const [stored] = await attachmentFiles(dirs.vault)
    await rm(join(dirs.vault, stored!))
    await page.reload()
    await canvas.ready()

    const missing = page.getByTestId('image-missing')
    await expect(missing).toContainText('File missing')
    await expect(missing).toContainText('shot.png')

    // Locate… copies the chosen file back into the vault, and the image shows again.
    const found = join(dirs.root, 'found.png')
    await writeFile(found, Buffer.from(PNG, 'base64'))
    await stubFolderPicker(app, found)
    await page.getByTestId('image-locate').click()
    await expect(missing).toHaveCount(0)
    await expect
      .poll(() =>
        page.getByTestId('image-card-img').evaluate((el: HTMLImageElement) => el.naturalWidth),
      )
      .toBe(3)
    expect(await attachmentFiles(dirs.vault)).toEqual([stored])

    // Remove takes the card off the canvas.
    await rm(join(dirs.vault, stored!))
    await page.reload()
    await canvas.ready()
    await page.getByTestId('image-remove').click()
    await expect(page.getByTestId('image-card')).toHaveCount(0)
    await expect.poll(() => canvas.stored()).toEqual([])
    // The missing file's 404s are expected (Chromium logs every failed image load); only those.
    const notFound = (p: string) => p.includes('status of 404')
    expect(consoleProblems.filter((p) => !notFound(p))).toEqual([])
    consoleProblems.splice(0, consoleProblems.length)
  })
})
