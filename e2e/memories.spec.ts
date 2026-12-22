import { expect, test } from '@playwright/test'
import { Ledger, chooseFolder, launch, type TestApp } from './app'

let t: TestApp
let ledger: Ledger

test.beforeAll(async () => {
  ledger = new Ledger()
  t = await launch()
  await chooseFolder(t, ledger.path)
})

test.afterAll(async () => {
  await t?.close()
  ledger?.remove()
})

test('memories can be read and searched', async () => {
  const { page } = t
  await page.getByRole('button', { name: 'Memories', exact: true }).click()
  await expect(page.getByText('No memories yet.')).toBeVisible()

  ledger.bd('remember', 'Totals are in cents, see app/money/** and lib/**.', '--key=money-in-cents')
  ledger.bd('remember', 'Run the tests with the race flag.', '--key=race-flag')
  await page.getByRole('button', { name: 'Refresh' }).click()
  await expect(page.getByText('2 memories')).toBeVisible()

  const money = page.getByRole('button', { name: /money-in-cents/ })
  await money.click()
  await expect(money).toHaveAttribute('aria-expanded', 'true')
  const text = page
    .getByRole('main')
    .getByRole('paragraph')
    .filter({ hasText: 'app/money/** and lib/**.' })
  await expect(text).toBeVisible()
  await money.click()
  await expect(text).toHaveCount(0)

  // Looks in the text as well as the key.
  const filter = page.getByLabel('Filter by text')
  await filter.fill('tests race')
  await expect(page.getByText('1 of 2 memories')).toBeVisible()
  await expect(money).toHaveCount(0)
  await filter.fill('nothing like it')
  await expect(page.getByText('No memory matches the filter.')).toBeVisible()
  await filter.fill('')

  await page.getByRole('button', { name: /^Active/ }).click()
  await expect(page.getByRole('region', { name: 'Open' })).toBeVisible()
})
