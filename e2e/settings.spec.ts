import { expect, test, type Page } from '@playwright/test'
import { Ledger, chooseFolder, launch, openSettings, pressInMenu, type TestApp } from './app'

let t: TestApp

test.beforeEach(async () => {
  t = await launch()
})

test.afterEach(async () => {
  await t?.close()
})

const isDark = (page: Page): Promise<boolean> =>
  page.evaluate(() => matchMedia('(prefers-color-scheme: dark)').matches)

test('the theme changes every window at once, and is kept', async () => {
  const settings = await openSettings(t)
  // Playwright holds every page to light otherwise.
  for (const page of [t.page, settings]) await page.emulateMedia({ colorScheme: null })
  const theme = settings.getByRole('combobox', { name: 'Theme' })
  await expect(theme).toHaveText('Same as system')
  for (const [name, dark] of [
    ['Dark', true],
    ['Light', false]
  ] as const) {
    await theme.click()
    await settings.getByRole('option', { name }).click()
    await expect.poll(() => isDark(t.page)).toBe(dark)
    await expect.poll(() => isDark(settings)).toBe(dark)
  }
  await settings.close()
  // Asked for while the first is still going, it would be brought to the front, not opened.
  await expect
    .poll(() => t.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length))
    .toBe(1)
  await expect((await openSettings(t)).getByRole('combobox', { name: 'Theme' })).toHaveText('Light')
})

test('the theme chosen before is there from the start', async () => {
  const dark = await launch({}, { 'settings.json': '{"theme":"dark"}' })
  expect(await dark.app.evaluate(({ nativeTheme }) => nativeTheme.themeSource)).toBe('dark')
  await dark.close()
})

test('there is one Settings window, and its sections work from the keyboard', async () => {
  const settings = await openSettings(t)
  await expect(settings).toHaveTitle('Settings')
  await pressInMenu(t, 'Settings…')
  const count = t.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)
  expect(await count).toBe(2)
  await settings.getByRole('tab', { name: 'Appearance' }).focus()
  await settings.keyboard.press('ArrowDown')
  // A copy run from the source code can't update itself.
  await expect(settings.getByRole('switch', { name: /^Check for updates/ })).toBeDisabled()
  await expect(settings.getByText('This copy can’t update itself')).toBeVisible()
})

test('a button opens Settings, with a project open or without', async () => {
  const ledger = new Ledger()
  try {
    const button = t.page.getByRole('button', { name: 'Settings', exact: true })
    const opened = t.app.waitForEvent('window')
    await button.click()
    await expect((await opened).getByRole('heading', { name: 'Appearance' })).toBeVisible()
    await chooseFolder(t, ledger.path)
    await expect(t.page.getByRole('navigation', { name: 'Project' })).toBeVisible()
    // It is on Updates, where it stays when it is asked for again.
    const settings = await opened
    await settings.getByRole('tab', { name: 'Updates' }).click()
    await button.click()
    await expect(settings.getByRole('tab', { name: 'Updates', selected: true })).toBeVisible()
    const count = t.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)
    expect(await count).toBe(2)
  } finally {
    ledger.remove()
  }
})

test('with only Settings open, the main window can be brought back', async () => {
  const settings = await openSettings(t)
  await t.page.close()
  test.skip(process.platform !== 'darwin', 'Elsewhere, Settings closes with it.')
  await expect(settings.getByRole('heading', { name: 'Appearance' })).toBeVisible()
  const opened = t.app.waitForEvent('window')
  await t.app.evaluate(({ app }) => void app.emit('activate'))
  await expect((await opened).getByRole('button', { name: 'Open folder…' })).toBeVisible()
})
