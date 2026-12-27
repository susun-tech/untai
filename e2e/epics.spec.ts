import { expect, test, type Locator } from '@playwright/test'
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

test('epics sort by completion, and stay that way', async () => {
  const { page } = t
  const main = page.getByRole('main')
  const nav = page.getByRole('navigation', { name: 'Project' })
  const rows = main.locator('tbody tr')
  const completion = main.getByRole('columnheader', { name: 'Completion' })

  await nav.getByRole('button', { name: /^All epics/ }).click()
  await expect(rows).toHaveText([/Finished.*100%/, /Half.*50%/, /Started.*33%/, /Empty.*No beads/])
  await expect(completion).toHaveAttribute('aria-sort', 'descending')
  await completion.getByRole('button').click()
  await expect(rows).toHaveText([/Started/, /Half/, /Finished/, /Empty/])
  await expect(completion).toHaveAttribute('aria-sort', 'ascending')

  await page.reload()
  await chooseFolder(t, ledger.path)
  await nav.getByRole('button', { name: /^All epics/ }).click()
  await expect(rows).toHaveText([/Started/, /Half/, /Finished/, /Empty/])
})

test('epics sort by how many beads they have, the most first', async () => {
  const { page } = t
  const main = page.getByRole('main')
  const rows = main.locator('tbody tr')
  const beads = main.getByRole('columnheader', { name: 'Beads' })
  await page
    .getByRole('navigation', { name: 'Project' })
    .getByRole('button', { name: /^All epics/ })
    .click()

  await beads.getByRole('button').click()
  await expect(rows).toHaveText([/Started.*1 of 3/, /Half.*1 of 2/, /Finished.*1 of 1/, /Empty/])
  await expect(beads).toHaveAttribute('aria-sort', 'descending')
  await beads.getByRole('button').click()
  await expect(rows).toHaveText([/Empty/, /Finished/, /Half/, /Started/])
  await expect(beads).toHaveAttribute('aria-sort', 'ascending')
})

test('an epic opens beside the list, and its beads on a page of their own', async () => {
  const { page } = t
  const main = page.getByRole('main')
  const panel = page.getByRole('complementary')
  const rows = main.locator('tbody tr')
  const row = (title: string): Locator => rows.getByRole('button', { name: title })
  await page
    .getByRole('navigation', { name: 'Project' })
    .getByRole('button', { name: /^All epics/ })
    .click()
  await page.getByRole('searchbox').fill('started')
  await expect(rows).toHaveCount(1)
  await row('Started').click()
  await expect(panel.getByRole('heading', { name: 'Started', exact: true })).toBeVisible()
  await expect(panel.getByRole('heading', { name: 'Children' })).toBeVisible()
  await expect(main.getByRole('heading', { name: 'All epics' })).toBeVisible()
  await expect(row('Started')).toHaveAttribute('aria-current', 'true')

  // Another takes its place, and the list stays as it was.
  await page.getByRole('searchbox').fill('')
  await row('Half').focus()
  await page.keyboard.press('Enter')
  await expect(panel.getByRole('heading', { name: 'Half', exact: true })).toBeVisible()
  await expect(row('Started')).not.toHaveAttribute('aria-current')
  await expect(rows).toHaveCount(4)
  await row('Empty').click()
  await expect(panel.getByRole('heading', { name: 'Empty', exact: true })).toBeVisible()
  await expect(panel.getByRole('button', { name: 'Show only these' })).toHaveCount(0)

  // The filter that found the epic would hide what is inside it.
  await page.getByRole('searchbox').fill('half')
  await row('Half').click()
  await panel.getByRole('button', { name: 'Show only these' }).click()
  await expect(main.getByRole('heading', { name: 'Half', exact: true })).toBeVisible()
  await expect(main.getByText('1 of 2 closed')).toBeVisible()
  await expect(page.getByRole('searchbox')).toHaveValue('')
  await expect(panel.getByRole('heading', { name: 'Half', exact: true })).toBeVisible()
  await expect(panel.getByRole('button', { name: 'Show only these' })).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(panel).toHaveCount(0)
})

test('beads with no epic have a row of their own, always last', async () => {
  const { page } = t
  const main = page.getByRole('main')
  const nav = page.getByRole('navigation', { name: 'Project' })
  const rows = main.locator('tbody tr')
  await nav.getByRole('button', { name: /^All epics/ }).click()
  await expect(rows).toHaveCount(4)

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
  await expect(nav.getByRole('button', { name: /^All epics/ })).toHaveAttribute(
    'aria-current',
    'page'
  )
})

test('the Epic filter finds every epic, in each layout', async () => {
  const { page } = t
  const main = page.getByRole('main')
  const epic = page.getByRole('option', { name: /^Epic/ })
  const cards = main.locator('[data-bead]')
  await page
    .getByRole('navigation', { name: 'Project' })
    .getByRole('button', { name: /^All beads/ })
    .click()
  await main.getByRole('button', { name: 'Board', exact: true }).click()

  // Until they are asked for, the top-level epics are only in All epics.
  await expect(cards.filter({ hasText: 'Half one' })).toBeVisible()
  await expect(cards.filter({ hasText: 'Empty' })).toHaveCount(0)
  await main.getByRole('button', { name: 'Filter', exact: true }).click()
  await page
    .getByRole('group', { name: 'Kind of filter' })
    .getByRole('button', { name: 'Type' })
    .click()
  await expect(epic).toHaveText(/4$/)
  await epic.click()
  await expect(epic).toHaveText(/4$/)
  await page.keyboard.press('Escape')

  for (const layout of ['Board', 'List', 'Hierarchy']) {
    await main.getByRole('button', { name: layout, exact: true }).click()
    await expect(cards).toHaveCount(4)
    await expect(main.getByText(/^4 of \d+ shown$/)).toBeVisible()
  }
  await main.getByRole('button', { name: 'Board', exact: true }).click()
  await main.getByRole('button', { name: 'Clear' }).click()
  await expect(cards.filter({ hasText: 'Half one' })).toBeVisible()
  await expect(cards.filter({ hasText: 'Empty' })).toHaveCount(0)
})
