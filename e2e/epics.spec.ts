import { expect, test } from '@playwright/test'
import { Ledger, chooseFolder, launch, type TestApp } from './app'

let t: TestApp
let ledger: Ledger

test.beforeAll(async () => {
  ledger = new Ledger()
  const half = ledger.add('Half', '--type=epic', '--priority=0')
  const started = ledger.add('Started', '--type=epic', '--priority=1')
  ledger.add('Empty', '--type=epic', '--priority=2')
  const finished = ledger.add('Finished', '--type=epic', '--priority=3')
  const closed = [
    ledger.add('Half one', `--parent=${half}`),
    ledger.add('Started one', `--parent=${started}`),
    ledger.add('Finished one', `--parent=${finished}`)
  ]
  ledger.add('Half two', `--parent=${half}`)
  ledger.add('Started two', `--parent=${started}`)
  ledger.add('Started three', `--parent=${started}`)
  ledger.bd('close', ...closed)
  t = await launch()
  await chooseFolder(t, ledger.path)
})

test.afterAll(async () => {
  await t?.close()
  ledger?.remove()
})

test('epics sort by completion in the overview and the sidebar, and stay that way', async () => {
  const { page } = t
  const main = page.getByRole('main')
  const nav = page.getByRole('navigation', { name: 'Project' })
  const rows = main.locator('tbody tr')
  const listed = nav.getByRole('button', { name: /^\d of \d closed/ })
  const completion = main.getByRole('columnheader', { name: 'Completion' })

  await nav.getByRole('button', { name: /^All epics/ }).click()
  await expect(rows).toHaveText([/Finished.*100%/, /Half.*50%/, /Started.*33%/, /Empty.*No beads/])
  await expect(completion).toHaveAttribute('aria-sort', 'descending')
  await completion.getByRole('button').click()
  await expect(rows).toHaveText([/Started/, /Half/, /Finished/, /Empty/])
  await expect(completion).toHaveAttribute('aria-sort', 'ascending')

  await expect(listed).toHaveText([/Half/, /Started/, /Empty/, /Finished/])
  await nav.getByRole('button', { name: /^Sort epics/ }).click()
  await page.getByRole('menuitemradio', { name: 'Most complete' }).click()
  await expect(page.getByRole('menu')).toHaveCount(0)
  await expect(listed).toHaveText([/Finished/, /Half/, /Started/, /Empty/])

  await page.reload()
  await chooseFolder(t, ledger.path)
  await expect(listed).toHaveText([/Finished/, /Half/, /Started/, /Empty/])
  await nav.getByRole('button', { name: /^All epics/ }).click()
  await expect(rows).toHaveText([/Started/, /Half/, /Finished/, /Empty/])

  // Opening an epic drops the filter that found it.
  await page.getByRole('searchbox').fill('half')
  await expect(rows).toHaveCount(1)
  await rows.getByRole('button', { name: 'Half' }).click()
  await expect(main.getByRole('heading', { name: 'Half', exact: true })).toBeVisible()
  await expect(main.getByText('1 of 2 closed')).toBeVisible()
  await expect(page.getByRole('searchbox')).toHaveValue('')
})

test('beads with no epic have a row of their own, always last', async () => {
  const { page } = t
  const main = page.getByRole('main')
  const nav = page.getByRole('navigation', { name: 'Project' })
  const rows = main.locator('tbody tr')
  await nav.getByRole('button', { name: /^All epics/ }).click()
  await expect(rows).toHaveCount(4)
  await expect(nav.getByRole('button', { name: /No epic/ })).toHaveCount(0)

  const alone = ledger.add('Alone')
  ledger.add('Under alone', `--parent=${alone}`)
  await expect(rows.last()).toHaveText(/No epic.*0%.*0 of 2/)
  await main.getByRole('columnheader', { name: 'Completion' }).getByRole('button').click()
  await expect(rows.last()).toHaveText(/No epic/)
  await page.getByRole('searchbox').fill('half')
  await expect(rows).toHaveCount(1)
  await page.getByRole('searchbox').fill('no epic')
  await rows.getByRole('button', { name: 'No epic' }).click()

  await expect(main.getByRole('heading', { name: 'No epic', exact: true })).toBeVisible()
  await expect(main.getByText('0 of 2 closed')).toBeVisible()
  await expect(main.locator('[data-bead]')).toHaveCount(2)
  await expect(nav.getByRole('button', { name: /No epic/ })).toHaveAttribute('aria-current', 'page')
})

test('the Epic filter counts the epics each layout lists', async () => {
  const { page } = t
  const main = page.getByRole('main')
  const filter = main.getByRole('button', { name: 'Filter', exact: true })
  const epic = page.getByRole('option', { name: /^Epic/ })
  await page
    .getByRole('navigation', { name: 'Project' })
    .getByRole('button', { name: /^All beads/ })
    .click()

  // Top-level epics are in the sidebar, so the board has none to offer.
  await filter.click()
  await expect(page.getByRole('option', { name: /^Task/ })).toBeVisible()
  await expect(epic).toHaveCount(0)
  await page.keyboard.press('Escape')

  await main.getByRole('button', { name: 'Hierarchy' }).click()
  await filter.click()
  await expect(epic).toHaveText(/4$/)
  await epic.click()
  await page.keyboard.press('Escape')
  await expect(main.getByRole('treeitem')).toHaveCount(4)
  await expect(main.getByText(/^4 of \d+ shown$/)).toBeVisible()
})
