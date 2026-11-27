import type { Page } from '@playwright/test'
import { expect, relaunch, test } from './fixtures'
import { CanvasPage } from './pages/CanvasPage'
import { SettingsPage } from './pages/SettingsPage'

/** True while the window's root carries the attribute the motion CSS keys off. */
const reduced = (page: Page): Promise<boolean> =>
  page.evaluate(() => document.documentElement.hasAttribute('data-reduce-motion'))

/** A card's transition duration, in seconds: 0.18 normally, 0.08 with reduced motion. */
async function cardTransition(page: Page): Promise<number> {
  const card = page.getByTestId('note-card').first()
  return card.evaluate((el) => parseFloat(getComputedStyle(el).transitionDuration))
}

test('the reduce motion switch turns motion off, and stays on after a relaunch', async ({
  app,
  window,
  dirs,
  consoleProblems,
}) => {
  const canvas = new CanvasPage(window)
  await canvas.ready()
  await canvas.seed([{ key: 'a', x: 40, y: 40 }])
  expect(await reduced(window)).toBe(false)
  expect(await cardTransition(window)).toBeCloseTo(0.18)

  const settings = new SettingsPage(window)
  await settings.open('appearance')
  const toggle = window.getByTestId('settings-reduce-motion')
  await expect(toggle).toBeEnabled()
  await expect(toggle).toHaveAttribute('data-state', 'unchecked')
  await toggle.click()
  await expect(toggle).toHaveAttribute('data-state', 'checked')
  await expect.poll(() => reduced(window)).toBe(true)
  await expect
    .poll(() => window.evaluate(() => self.sprawl.settings.get('reduceMotion')))
    .toBe(true)

  // The canvas follows: cards drop their lift, and the camera jumps instead of gliding.
  await window.getByTestId('sidebar-canvas').click()
  await canvas.ready()
  expect(await cardTransition(window)).toBeCloseTo(0.08)
  await window.keyboard.press('Control+Equal')
  expect((await canvas.viewport()).zoom).toBe(1.1)
  await app.close()

  await relaunch(dirs, consoleProblems, async (_app, page) => {
    await expect(page.getByTestId('shell')).toBeVisible()
    await expect.poll(() => reduced(page)).toBe(true)
    await new SettingsPage(page).open('appearance')
    await page.getByTestId('settings-reduce-motion').click()
    await expect.poll(() => reduced(page)).toBe(false)
  })
})

test('Windows turning animation effects off reduces motion, whatever the switch says', async ({
  window,
}) => {
  await expect(window.getByTestId('shell')).toBeVisible()
  await window.emulateMedia({ reducedMotion: 'reduce' })
  await expect.poll(() => reduced(window)).toBe(true)

  await new SettingsPage(window).open('appearance')
  const toggle = window.getByTestId('settings-reduce-motion')
  await expect(toggle).toHaveAttribute('data-state', 'checked')
  await expect(toggle).toBeDisabled()
  await expect(window.getByTestId('settings-reduce-motion-row')).toContainText('Windows')

  await window.emulateMedia({ reducedMotion: 'no-preference' })
  await expect.poll(() => reduced(window)).toBe(false)
  await expect(toggle).toHaveAttribute('data-state', 'unchecked')
  await expect(toggle).toBeEnabled()
})
