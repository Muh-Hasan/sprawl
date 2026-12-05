import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { unzipSync } from 'fflate'
import { dailyBackup, expect, revealed, setNow, test } from './fixtures'
import { CanvasPage } from './pages/CanvasPage'
import { Palette } from './pages/Palette'
import { SettingsPage } from './pages/SettingsPage'

/** A local wall-clock instant in November 2026 (the tests and the app share the timezone). */
const local = (d: number, h: number, m = 0) => new Date(2026, 10, d, h, m).getTime()

/** A real 3×2 PNG. */
const PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAMAAAACCAIAAAASFvFNAAAADklEQVR4nGNogAEGOAsAWhQJAbISPYcAAAAASUVORK5CYII='

const zips = (dir: string) => readdirSync(dir).filter((name) => name.endsWith('.zip'))

test.describe('backup', () => {
  test('Back up now zips the database and the attachments, and keeps the newest 7', async ({
    app,
    dirs,
    window: page,
  }) => {
    await new CanvasPage(page).ready()
    await setNow(app, page, local(24, 9, 40))
    const rel = await page.evaluate(async (png) => {
      const bytes = Uint8Array.from(atob(png), (c) => c.charCodeAt(0))
      const image = await self.sprawl.files.importFromBuffer('Wireframe.png', 'image/png', bytes)
      await self.sprawl.notes.create({ id: 'bank', title: 'Call the bank', color: 'sand' })
      return `attachments/2026/11/${image.id}-wireframe.png`
    }, PNG_BASE64)

    // Eight older backups and a file of the user's own.
    const dir = join(dirs.vault, 'backups')
    mkdirSync(dir)
    for (let day = 10; day <= 17; day++) writeFileSync(join(dir, `sprawl-2026-11-${day}.zip`), '')
    writeFileSync(join(dir, 'mine.txt'), 'keep me')

    await new SettingsPage(page).open('backup')
    await page.getByTestId('settings-backup-now').click()
    await expect(page.getByText('Saved backup')).toBeVisible()
    const zip = join(dir, 'sprawl-2026-11-24.zip')
    await page.getByTestId('toast-show-file').click()
    await expect.poll(() => revealed(app)).toEqual([zip])
    await expect(page.getByTestId('settings-backup-now')).toHaveText('Back up now')

    expect(zips(dir)).toEqual([
      'sprawl-2026-11-12.zip',
      'sprawl-2026-11-13.zip',
      'sprawl-2026-11-14.zip',
      'sprawl-2026-11-15.zip',
      'sprawl-2026-11-16.zip',
      'sprawl-2026-11-17.zip',
      'sprawl-2026-11-24.zip',
    ])
    expect(readFileSync(join(dir, 'mine.txt'), 'utf8')).toBe('keep me')

    const files = unzipSync(readFileSync(zip))
    expect(Object.keys(files).sort()).toEqual([rel, 'sprawl.db'])
    expect(Buffer.from(files[rel]!).toString('base64')).toBe(PNG_BASE64)
    const db = Buffer.from(files['sprawl.db']!)
    expect(db.subarray(0, 16).toString()).toBe('SQLite format 3\0')
    // The note was only just written (it's still in the WAL), and the copy has it.
    expect(db.includes('Call the bank')).toBe(true)
  })

  test('the palette backs up too', async ({ app, dirs, window: page }) => {
    await new CanvasPage(page).ready()
    await setNow(app, page, local(24, 9, 40))
    await new Palette(page).run('>back up', 'palette-command-backup')
    await expect(page.getByText('Saved backup')).toBeVisible()
    expect(zips(join(dirs.vault, 'backups'))).toEqual(['sprawl-2026-11-24.zip'])
  })

  test('the daily backup makes one zip a day, and its switch turns it off', async ({
    app,
    dirs,
    window: page,
  }) => {
    const dir = join(dirs.vault, 'backups')
    await new CanvasPage(page).ready()
    await setNow(app, page, local(24, 9, 40))
    expect(await dailyBackup(app)).toBe(join(dir, 'sprawl-2026-11-24.zip'))
    expect(await dailyBackup(app)).toBeNull()

    const settings = new SettingsPage(page)
    await settings.open('backup')
    const daily = page.getByTestId('settings-auto-backup')
    await expect(daily).toBeChecked()
    await daily.click()
    await expect(daily).not.toBeChecked()
    await expect.poll(() => page.evaluate(() => self.sprawl.settings.get('autoBackup'))).toBe(false)

    await setNow(app, page, local(25, 8))
    expect(await dailyBackup(app)).toBeNull()

    // Turning it back on backs up today right away.
    await daily.click()
    await expect.poll(() => existsSync(join(dir, 'sprawl-2026-11-25.zip'))).toBe(true)
    expect(zips(dir)).toEqual(['sprawl-2026-11-24.zip', 'sprawl-2026-11-25.zip'])
  })
})
