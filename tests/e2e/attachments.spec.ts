import { readdir } from 'node:fs/promises'
import { join, relative, sep } from 'node:path'
import type { Locator, Page } from '@playwright/test'
import { expect, openedFiles, test } from './fixtures'
import { CanvasPage } from './pages/CanvasPage'
import { NotePanel } from './pages/NotePanel'

/** A real 3×2 PNG. */
const PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAAMAAAACCAIAAAASFvFNAAAADklEQVR4nGNogAEGOAsAWhQJAbISPYcAAAAASUVORK5CYII='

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

/** Drops files from Explorer onto a point in the editor. */
async function dropFiles(target: Locator, files: FakeFile[]): Promise<void> {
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
    { list: files, x: box.x + box.width / 2, y: box.y + box.height / 2 },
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
})
