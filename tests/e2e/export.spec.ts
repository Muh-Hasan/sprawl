import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, revealed, setNow, stubFolderPicker, stubSaveDialog, test } from './fixtures'
import { CanvasPage } from './pages/CanvasPage'
import { NotePanel } from './pages/NotePanel'
import { Palette } from './pages/Palette'
import { SettingsPage } from './pages/SettingsPage'

/** A local wall-clock instant in November 2026 (the tests and the app share the timezone). */
const local = (d: number, h: number, m = 0) => new Date(2026, 10, d, h, m).getTime()

/** A real 3×2 PNG. */
const PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAMAAAACCAIAAAASFvFNAAAADklEQVR4nGNogAEGOAsAWhQJAbISPYcAAAAASUVORK5CYII='

const read = (...parts: string[]) => readFileSync(join(...parts), 'utf8')

test.describe('export as markdown', () => {
  test('Settings exports notes, drawings, attachments and the log to a folder of plain files', async ({
    app,
    dirs,
    window: page,
  }) => {
    await new CanvasPage(page).ready()
    await setNow(app, page, local(24, 9, 40))

    // A note with a checklist, an image and a [[link]] to a drawing, plus a done note and a
    // manual log entry, all through the API.
    await page.evaluate(async (png) => {
      const api = self.sprawl
      const bytes = Uint8Array.from(atob(png), (c) => c.charCodeAt(0))
      const image = await api.files.importFromBuffer('Wireframe.png', 'image/png', bytes)
      const drawing = await api.drawings.create('Onboarding flow')
      await api.drawings.save(
        drawing.id,
        JSON.stringify({ elements: [{ id: 'e1', type: 'rectangle' }], appState: {}, files: {} }),
        bytes,
      )
      await api.notes.create({ id: 'home', title: 'Homepage redo', color: 'sand' })
      const text = (t: string) => ({ type: 'text', text: t, styles: {} })
      await api.notes.update('home', {
        bodyJson: JSON.stringify([
          {
            id: 'b1',
            type: 'paragraph',
            props: {},
            content: [text('See '), { type: 'ref', props: { kind: 'drawing', id: drawing.id } }],
            children: [],
          },
          {
            id: 'b2',
            type: 'checkListItem',
            props: { checked: true },
            content: [text('Copy')],
            children: [],
          },
          {
            id: 'b3',
            type: 'image',
            props: { url: `sprawl-file://attachment/${image.id}`, name: 'Wireframe.png' },
            children: [],
          },
        ]),
      })
      await api.notes.create({ id: 'bank', title: 'Call the bank', color: 'stone' })
      await api.notes.setDone('bank', true)
      await api.log.addManual('2026-11-24', 'Fixed the nav bug')
    }, PNG_BASE64)

    const settings = new SettingsPage(page)
    await settings.open('backup')
    const exportButton = page.getByTestId('settings-export')
    await expect(exportButton).toBeEnabled()
    await stubFolderPicker(app, dirs.root)
    await exportButton.click()

    const showFolder = page.getByTestId('toast-show-folder')
    await expect(page.getByText('Exported your notes')).toBeVisible()
    const dir = join(dirs.root, 'export-2026-11-24')
    await showFolder.click()
    await expect.poll(() => revealed(app)).toEqual([dir])

    expect(readdirSync(join(dir, 'notes')).sort()).toEqual(['call-the-bank.md', 'homepage-redo.md'])
    const note = read(dir, 'notes', 'homepage-redo.md')
    expect(note).toMatch(/^---\nid: "home"\ntitle: "Homepage redo"\ncolor: sand\n/)
    expect(note).toContain(
      '# Homepage redo\n\nSee [[Onboarding flow]]\n\n- [x] Copy\n\n![Wireframe.png](../attachments/2026/11/',
    )
    expect(read(dir, 'notes', 'call-the-bank.md')).toMatch(/\ndone: 2026-11-2\dT\d\d:40:00\.000Z\n/)

    // The image link points at a copied file.
    const imagePath = /\]\(\.\.\/(attachments\/[^)]+)\)/.exec(note)?.[1]
    expect(imagePath).toBeDefined()
    expect(existsSync(join(dir, imagePath!))).toBe(true)

    const scene = JSON.parse(read(dir, 'drawings', 'onboarding-flow.excalidraw'))
    expect(scene).toMatchObject({ type: 'excalidraw', elements: [{ id: 'e1' }] })
    expect(existsSync(join(dir, 'drawings', 'onboarding-flow.png'))).toBe(true)

    expect(read(dir, 'log', '2026-11-24.md')).toBe(
      '# Tuesday 24 November 2026\n\n- 09:40 ✓ Call the bank\n- 09:40 Fixed the nav bug\n',
    )
  })

  test('the palette exports too, into a new folder beside the last one', async ({
    app,
    dirs,
    window: page,
  }) => {
    await new CanvasPage(page).ready()
    await setNow(app, page, local(24, 9, 40))
    await stubFolderPicker(app, dirs.root)
    const palette = new Palette(page)

    await palette.run('>export', 'palette-command-export')
    await expect(page.getByText('Exported your notes')).toBeVisible()
    await palette.run('>export vault', 'palette-command-export')
    await expect
      .poll(() =>
        readdirSync(dirs.root)
          .filter((name) => name.startsWith('export-'))
          .sort(),
      )
      .toEqual(['export-2026-11-24', 'export-2026-11-24-2'])
    // An empty vault still exports its folders.
    expect(readdirSync(join(dirs.root, 'export-2026-11-24')).sort()).toEqual([
      'drawings',
      'log',
      'notes',
    ])
  })

  test('the note panel exports one note, with what was just typed and its image beside it', async ({
    app,
    dirs,
    window: page,
  }) => {
    const canvas = new CanvasPage(page)
    const panel = new NotePanel(page)
    await canvas.ready()
    await canvas.seed([{ key: 'a', x: 100, y: 120, title: 'Homepage redo' }])
    const imageId = await page.evaluate(async (png) => {
      const bytes = Uint8Array.from(atob(png), (c) => c.charCodeAt(0))
      return (await self.sprawl.files.importFromBuffer('Wireframe.png', 'image/png', bytes)).id
    }, PNG_BASE64)
    await canvas.cards.first().click()
    await page.keyboard.press('Enter')
    await panel.ready()
    const id = await panel.noteId()
    await page.evaluate(
      async ({ id, imageId }) => {
        await self.sprawl.notes.update(id, {
          bodyJson: JSON.stringify([
            {
              id: 'b1',
              type: 'image',
              props: { url: `sprawl-file://attachment/${imageId}`, name: 'Wireframe.png' },
              children: [],
            },
          ]),
        })
      },
      { id, imageId },
    )
    // Reopen, so the editor shows the image, then type without waiting for the autosave.
    await page.keyboard.press('Escape')
    await canvas.cards.first().click()
    await page.keyboard.press('Enter')
    await panel.ready()
    await panel.typeLines('Ship the hero')

    const file = join(dirs.root, 'homepage.md')
    await stubSaveDialog(app, file)
    await page.getByTestId('note-panel-menu').click()
    await page.getByTestId('note-panel-export').click()
    await expect(page.getByText('Exported the note')).toBeVisible()
    await page.getByTestId('toast-show-file').click()
    await expect.poll(() => revealed(app)).toEqual([file])

    const note = read(file)
    expect(note).toMatch(/^---\nid: "[^"]+"\ntitle: "Homepage redo"\n/)
    expect(note).toContain('Ship the hero')
    const image = /!\[Wireframe\.png\]\((homepage-files\/[^)]+)\)/.exec(note)?.[1]
    expect(image).toBeDefined()
    expect(existsSync(join(dirs.root, image!))).toBe(true)
  })
})
