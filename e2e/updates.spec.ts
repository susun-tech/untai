import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type Locator } from '@playwright/test'
import { Ledger, chooseFolder, launch, openSettings, pressInMenu, type TestApp } from './app'

// An app that may update itself (UNTAI_UPDATES), with nothing reaching the network: the library's
// calls are replaced, and each test sends its events, as a release found on GitHub would.
interface FakeUpdater {
  checkForUpdates: () => Promise<unknown>
  downloadUpdate: () => Promise<unknown>
  quitAndInstall: () => void
  emit: (event: string, value: unknown) => void
}
type Calls = Record<'checks' | 'downloads' | 'installs', number>
type Globals = typeof globalThis & { updater: FakeUpdater; calls: Calls; answers: string[] }

let ledger: Ledger
let bead: string
let bin: string

test.beforeAll(() => {
  ledger = new Ledger()
  bead = ledger.add('Schedule model')
  bin = mkdtempSync(join(tmpdir(), 'untai-bd-'))
})

test.afterAll(() => {
  ledger?.remove()
  if (bin) rmSync(bin, { recursive: true, force: true })
})

async function launchUpdatable(env: Record<string, string> = {}): Promise<TestApp> {
  const t = await launch({ UNTAI_UPDATES: '1', ...env })
  await t.app.evaluate(({ app }) => {
    // The copy of the library that the main process has loaded.
    const { createRequire } = process.mainModule!.require(
      'node:module'
    ) as typeof import('node:module')
    const { autoUpdater } = createRequire(`${app.getAppPath()}/package.json`)(
      'electron-updater'
    ) as { autoUpdater: FakeUpdater }
    const globals = globalThis as Globals
    const calls = (globals.calls = { checks: 0, downloads: 0, installs: 0 })
    globals.updater = autoUpdater
    autoUpdater.checkForUpdates = () => {
      calls.checks++
      return new Promise(() => undefined)
    }
    autoUpdater.downloadUpdate = () => {
      calls.downloads++
      return new Promise(() => undefined)
    }
    autoUpdater.quitAndInstall = () => {
      calls.installs++
    }
  })
  return t
}

const emit = (t: TestApp, event: string, value: unknown): Promise<void> =>
  t.app.evaluate(
    (_electron, [name, info]) => (globalThis as Globals).updater.emit(name as string, info),
    [event, value]
  )

const calls = (t: TestApp): Promise<Calls> => t.app.evaluate(() => (globalThis as Globals).calls)

const question = (t: TestApp): Locator =>
  t.page.getByRole('region', { name: 'Check for updates automatically?' })
const pill = (t: TestApp, name: string): Locator => t.page.getByRole('button', { name })

async function makeReady(t: TestApp): Promise<void> {
  await pressInMenu(t, 'Check for Updates…')
  await emit(t, 'update-available', { version: '9.9.9' })
  await pill(t, 'Update available').click()
  await t.page.getByRole('dialog').getByRole('button', { name: 'Download' }).click()
  await emit(t, 'update-downloaded', { version: '9.9.9' })
  await expect(pill(t, 'Update ready')).toBeVisible()
}

// A bd that takes two seconds over each update, then does `then`.
function slowBd(name: string, then: string): string {
  const file = join(bin, name)
  const script = `#!/bin/sh\nif [ "$1" = update ]; then sleep 2; ${then}; fi\nexec bd "$@"\n`
  writeFileSync(file, script, { mode: 0o755 })
  return file
}

test('nothing is checked before the answer, and Yes checks and is kept', async () => {
  const t = await launchUpdatable()
  await expect(question(t)).toBeVisible()
  expect((await calls(t)).checks).toBe(0)
  const settings = await openSettings(t)
  await settings.getByRole('tab', { name: 'Updates' }).click()
  const automatic = settings.getByRole('switch', { name: /^Check for updates automatically/ })
  await expect(automatic).not.toBeChecked()
  await question(t).getByRole('button', { name: 'Yes' }).click()
  await expect(question(t)).toHaveCount(0)
  await expect.poll(async () => (await calls(t)).checks).toBe(1)
  await expect(automatic).toBeChecked()
  await settings.close()

  // The start screen offers a version in a card, and Later puts it off.
  await emit(t, 'update-available', { version: '9.9.9' })
  const offer = t.page.getByRole('region', { name: 'Untai 9.9.9 is available' })
  await expect(offer.getByRole('link', { name: 'Release notes' })).toHaveAttribute(
    'href',
    'https://github.com/susun-tech/untai/releases/tag/v9.9.9'
  )
  await offer.getByRole('button', { name: 'Later' }).click()
  await expect(offer).toHaveCount(0)
  // Asking for it by hand brings it back.
  await pressInMenu(t, 'Check for Updates…')
  await expect(offer).toBeVisible()
  expect((await calls(t)).downloads).toBe(0)
  await t.page.reload()
  await expect(offer).toBeVisible()
  await expect(question(t)).toHaveCount(0)
  await t.close()
})

test('No is kept, and Settings can turn it on', async () => {
  const t = await launchUpdatable()
  await question(t).getByRole('button', { name: 'No' }).click()
  await expect(question(t)).toHaveCount(0)
  expect((await calls(t)).checks).toBe(0)
  const settings = await openSettings(t)
  await settings.getByRole('tab', { name: 'Updates' }).click()
  await settings.getByRole('switch', { name: /^Check for updates automatically/ }).click()
  await expect.poll(async () => (await calls(t)).checks).toBe(1)
  // A check that fails by itself says nothing.
  await emit(t, 'error', new Error('offline'))
  await expect(t.page.getByText(/offline|update/i)).toHaveCount(0)
  await t.close()
})

test('Settings checks when asked, says how it went, and downloads', async () => {
  const t = await launchUpdatable()
  await question(t).getByRole('button', { name: 'No' }).click()
  const settings = await openSettings(t)
  await settings.getByRole('tab', { name: 'Updates' }).click()
  const status = settings.getByRole('status')
  const check = settings.getByRole('button', { name: 'Check now' })
  await expect(status).toHaveText('Not checked since Untai opened.')
  await check.click()
  await expect(status).toHaveText('Checking…')
  await expect(check).toBeDisabled()
  await emit(t, 'update-not-available', {})
  await expect(status).toHaveText(/^Up to date\. Last checked .+\.$/)
  await check.click()
  await emit(t, 'error', new Error('offline\n    at a stack trace'))
  await expect(status).toHaveText('Couldn’t check for updates: offline')
  await check.focus()
  await settings.keyboard.press('Enter')
  await emit(t, 'update-available', { version: '9.9.9' })
  await expect(status).toHaveText('9.9.9 is available.')
  // The button pressed is still the one with the focus.
  await expect(settings.getByRole('button', { name: 'Download' })).toBeFocused()
  await settings.keyboard.press('Enter')
  await expect.poll(async () => (await calls(t)).downloads).toBe(1)
  await emit(t, 'download-progress', { percent: 40.2 })
  await expect(status).toHaveText('Downloading 9.9.9…')
  await expect(settings.getByText('Downloading 9.9.9… 40%')).toBeVisible()
  await emit(t, 'update-downloaded', { version: '9.9.9' })
  await expect(status).toHaveText('9.9.9 is ready, and installs when you quit Untai.')
  // The main window has it as well, with the way to restart.
  await expect(pill(t, 'Update ready')).toBeVisible()
  await t.close()
})

test('with only Settings open, Check for Updates… answers in the main window, not behind it', async () => {
  test.skip(process.platform !== 'darwin', 'Elsewhere, Settings closes with the main window.')
  const t = await launchUpdatable()
  await question(t).getByRole('button', { name: 'No' }).click()
  const settings = await openSettings(t)
  await expect(settings.getByRole('heading', { name: 'Appearance' })).toBeVisible()
  await t.app.evaluate(({ BrowserWindow, dialog }) => {
    const nameOf = (window: Electron.BrowserWindow): string =>
      window.webContents.getURL().endsWith('#settings') ? 'Settings' : 'the main window'
    // The one in front, which a window out of sight never is.
    const settings = BrowserWindow.getAllWindows().find((w) => nameOf(w) === 'Settings')!
    BrowserWindow.getFocusedWindow = () => settings
    const globals = globalThis as Globals
    globals.answers = []
    dialog.showMessageBox = (async (...args: unknown[]) => {
      const { message } = args.at(-1) as { message: string }
      const on = args.length > 1 ? nameOf(args[0] as Electron.BrowserWindow) : 'nothing'
      globals.answers.push(`${message}, on ${on}`)
      return { response: 0 }
    }) as typeof dialog.showMessageBox
  })
  const answers = (): Promise<string[]> => t.app.evaluate(() => (globalThis as Globals).answers)

  // An answer that comes before the main window has opened stands on its own.
  await t.page.close()
  const opened = t.app.waitForEvent('window')
  await t.app.evaluate(({ Menu }) => {
    const items = Menu.getApplicationMenu()!.items.flatMap((menu) => menu.submenu?.items ?? [])
    items.find((item) => item.label === 'Check for Updates…')!.click()
    ;(globalThis as Globals).updater.emit('error', new Error('offline'))
  })
  await expect.poll(answers).toEqual(['Untai couldn’t check for updates, on nothing'])

  // One that comes after is on it.
  const main = await opened
  await expect(main.getByRole('button', { name: 'Open folder…' })).toBeVisible()
  await pressInMenu(t, 'Check for Updates…')
  await emit(t, 'update-not-available', {})
  await expect
    .poll(async () => (await answers())[1])
    .toBe('Untai is up to date, on the main window')
  await t.close()
})

test('in a project it is a pill, which downloads, says how far, and warns about unsaved text', async () => {
  const t = await launchUpdatable()
  const { page } = t
  await chooseFolder(t, ledger.path)
  await pressInMenu(t, 'Check for Updates…')
  await emit(t, 'update-available', { version: '9.9.9' })
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await pill(t, 'Update available').click()
  await page
    .getByRole('dialog', { name: 'Untai 9.9.9 is available' })
    .getByRole('button', { name: 'Download' })
    .click()
  await expect.poll(async () => (await calls(t)).downloads).toBe(1)
  await emit(t, 'download-progress', { percent: 40.2 })
  await expect(page.getByText('Downloading update… 40%')).toBeVisible()
  // It was asked for, so failing is said.
  await emit(t, 'error', new Error('disk full'))
  await expect(page.getByText('Couldn’t download the update')).toBeVisible()
  await expect(page.getByText('disk full')).toBeVisible()

  await makeReady(t)
  await page.locator(`[data-bead="${bead}"]`).click()
  await page.getByRole('textbox', { name: 'Add a comment' }).fill('Half written')
  await pill(t, 'Update ready').click()
  const ready = page.getByRole('dialog', { name: 'Untai 9.9.9 is ready to install' })
  await expect(ready.getByText('You have text you haven’t saved.')).toBeVisible()
  await expect(ready.getByRole('button', { name: 'Restart anyway' })).toBeVisible()
  await ready.getByRole('button', { name: 'Later' }).click()
  await expect(pill(t, 'Update ready')).toHaveCount(0)
  expect((await calls(t)).installs).toBe(0)
  await t.close()
})

test('Restart now installs only once the changes are saved', async () => {
  const t = await launchUpdatable({ UNTAI_BD: slowBd('slow', ':') })
  await chooseFolder(t, ledger.path)
  await makeReady(t)
  await t.page.locator(`[data-bead="${bead}"]`).focus()
  await t.page.keyboard.press('Shift+ArrowRight')
  await pill(t, 'Update ready').click()
  await t.page.getByRole('button', { name: 'Restart now' }).click()
  expect((await calls(t)).installs).toBe(0)
  await expect.poll(async () => (await calls(t)).installs, { timeout: 30_000 }).toBe(1)
  expect(ledger.get(bead).status).toBe('in_progress')
  await t.close()
})

test('a change that fails to save stops the restart, and a later quit is only a quit', async () => {
  const t = await launchUpdatable({ UNTAI_BD: slowBd('failing', 'echo "disk full" >&2; exit 1') })
  await chooseFolder(t, ledger.path)
  await makeReady(t)
  await t.page.locator(`[data-bead="${bead}"]`).focus()
  await t.page.keyboard.press('Shift+ArrowRight')
  await pill(t, 'Update ready').click()
  await t.page.getByRole('button', { name: 'Restart now' }).click()
  await expect(t.page.getByText('disk full').first()).toBeVisible()
  expect((await calls(t)).installs).toBe(0)
  // Had the restart still been pending, this would hand over to the library and never exit.
  await t.close()
})
