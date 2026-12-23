import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type Locator } from '@playwright/test'
import { Ledger, chooseFolder, launch, type TestApp } from './app'

// An app that may update itself (UNTAI_UPDATES), with nothing reaching the network: the library's
// calls are replaced, and each test sends its events, as a release found on GitHub would.
interface FakeUpdater {
  checkForUpdates: () => Promise<unknown>
  downloadUpdate: () => Promise<unknown>
  quitAndInstall: () => void
  emit: (event: string, value: unknown) => void
}
type Calls = Record<'checks' | 'downloads' | 'installs', number>
type Globals = typeof globalThis & { updater: FakeUpdater; calls: Calls }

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

const inMenu = (t: TestApp, label: string, click: boolean): Promise<boolean> =>
  t.app.evaluate(
    ({ Menu }, [wanted, press]) => {
      const items = Menu.getApplicationMenu()!.items.flatMap((menu) => menu.submenu?.items ?? [])
      const item = items.find((one) => one.label === wanted)!
      if (press) item.click()
      return item.checked
    },
    [label, click] as const
  )

const question = (t: TestApp): Locator =>
  t.page.getByRole('region', { name: 'Check for updates automatically?' })
const pill = (t: TestApp, name: string): Locator => t.page.getByRole('button', { name })

async function makeReady(t: TestApp): Promise<void> {
  await inMenu(t, 'Check for Updates…', true)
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
  expect(await inMenu(t, 'Check for Updates Automatically', false)).toBe(false)
  await question(t).getByRole('button', { name: 'Yes' }).click()
  await expect(question(t)).toHaveCount(0)
  await expect.poll(async () => (await calls(t)).checks).toBe(1)
  expect(await inMenu(t, 'Check for Updates Automatically', false)).toBe(true)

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
  await inMenu(t, 'Check for Updates…', true)
  await expect(offer).toBeVisible()
  expect((await calls(t)).downloads).toBe(0)
  await t.page.reload()
  await expect(offer).toBeVisible()
  await expect(question(t)).toHaveCount(0)
  await t.close()
})

test('No is kept, and the menu can turn it on', async () => {
  const t = await launchUpdatable()
  await question(t).getByRole('button', { name: 'No' }).click()
  await expect(question(t)).toHaveCount(0)
  expect((await calls(t)).checks).toBe(0)
  await inMenu(t, 'Check for Updates Automatically', true)
  await expect.poll(async () => (await calls(t)).checks).toBe(1)
  // A check that fails by itself says nothing.
  await emit(t, 'error', new Error('offline'))
  await expect(t.page.getByText(/offline|update/i)).toHaveCount(0)
  await t.close()
})

test('in a project it is a pill, which downloads, says how far, and warns about unsaved text', async () => {
  const t = await launchUpdatable()
  const { page } = t
  await chooseFolder(t, ledger.path)
  await inMenu(t, 'Check for Updates…', true)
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
