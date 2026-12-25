import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { Ledger } from '../e2e/app'
import { ROOT, startBuilt, stopBuilt } from './built'

// No release has had files for Windows yet, and GitHub says so.
const ANSWER =
  process.platform === 'win32'
    ? /^Up to date\.|is available\.$|Cannot find latest\.yml/
    : /^Up to date\.|is available\.$/

let ledger: Ledger | undefined
let dir: string | undefined

test.afterEach(async () => {
  await stopBuilt(dir)
  ledger?.remove()
})

test('the built app opens a project, saves a change, and has Settings that work', async () => {
  ledger = new Ledger()
  const bead = ledger.add('Schedule model')
  dir = mkdtempSync(join(tmpdir(), 'untai-release-'))
  const project = { path: ledger.path, name: 'try', prefix: 'ldg', openedAt: 1 }
  writeFileSync(join(dir, 'projects.json'), JSON.stringify([project]))

  const { main, pageAt } = await startBuilt(dir)
  const page = await pageAt('')
  await page.getByRole('list', { name: 'Recent projects' }).getByRole('button').first().click()
  await page.locator(`[data-bead="${bead}"]`).focus()
  await page.keyboard.press('Shift+ArrowRight')
  await expect.poll(() => ledger!.get(bead).status).toBe('in_progress')

  await main.evaluate(`
      const items = Menu.getApplicationMenu().items.flatMap((menu) => menu.submenu?.items ?? [])
      items.find((item) => item.label === 'Settings…').click()
    `)
  const settings = await pageAt('#settings')
  await settings.emulateMedia({ colorScheme: null })
  // Both, since the Mac is already in one of them.
  for (const [name, dark] of [
    ['Dark', true],
    ['Light', false]
  ] as const) {
    await settings.getByRole('combobox', { name: 'Theme' }).click()
    await settings.getByRole('option', { name }).click()
    await expect
      .poll(() => settings.evaluate(() => matchMedia('(prefers-color-scheme: dark)').matches))
      .toBe(dark)
  }

  // The version it was built as, and a real answer from GitHub.
  const { version } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'))
  await settings.getByRole('tab', { name: 'Updates' }).click()
  await expect(settings.getByRole('tabpanel')).toContainText(`Untai ${version}`)
  // More than once if need be: failing here would cost the whole build.
  await expect(async () => {
    await settings.getByRole('button', { name: 'Check now' }).click()
    await expect(settings.getByRole('status')).toHaveText(ANSWER, {
      timeout: 10_000
    })
  }).toPass({ timeout: 45_000 })

  expect(
    await main.evaluate(`
        const windows = BrowserWindow.getAllWindows()
        return { seen: windows.filter((w) => w.getOpacity() > 0).length, dock: app.dock?.isVisible() ?? false }
      `)
  ).toEqual({ seen: 0, dock: false })
})
