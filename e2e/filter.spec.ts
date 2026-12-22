import { expect, test, type Locator } from '@playwright/test'
import { Ledger, chooseFolder, launch, type TestApp } from './app'

let t: TestApp
let ledger: Ledger

test.beforeAll(async () => {
  ledger = new Ledger()
  const epic = ledger.add('Billing', '--type=epic')
  ledger.add('Zero totals', '--type=bug', '--priority=0', '--labels=api', '--due=2020-01-02')
  ledger.add('Yearly plan', `--parent=${epic}`, '--priority=1', '--labels=api,web')
  ledger.add('Add a logo', '--priority=2', '--labels=web', '--assignee=Dewi')
  t = await launch()
  await chooseFolder(t, ledger.path)
})

test.afterAll(async () => {
  await t?.close()
  ledger?.remove()
})

const cards = (): Locator => t.page.getByRole('region', { name: 'Open' }).locator('[data-bead]')

test('beads filter by several things at once, and sort', async () => {
  const { page } = t
  const choose = async (search: string, ...names: string[]): Promise<void> => {
    await page.getByRole('button', { name: 'Filter', exact: true }).click()
    await page.keyboard.type(search)
    for (const name of names) await page.getByRole('option', { name }).click()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('listbox')).toHaveCount(0)
  }

  await expect(page.getByRole('main').getByText('3 open · 3 ready · 1 overdue')).toBeVisible()
  await expect(cards()).toHaveText([/Zero totals/, /Yearly plan/, /Add a logo/])
  await choose('label', 'web')
  await expect(cards()).toHaveText([/Yearly plan/, /Add a logo/])
  await choose('priority', 'P0 Critical', 'P1 High')
  await expect(cards()).toHaveText([/Yearly plan/])
  await expect(page.getByText('1 of 3 shown')).toBeVisible()
  await page.getByRole('button', { name: 'Remove the label filter' }).click()
  await expect(cards()).toHaveText([/Zero totals/, /Yearly plan/])
  await page.getByRole('button', { name: 'Clear', exact: true }).click()
  await expect(cards()).toHaveCount(3)

  // By keyboard alone, with a bead open, which Escape and Backspace here leave as they are.
  await cards().first().click()
  await page.getByRole('button', { name: 'Filter', exact: true }).focus()
  await page.keyboard.press('Enter')
  await page.keyboard.type('overd')
  await expect(page.getByRole('option')).toHaveCount(1)
  await page.keyboard.press('Enter')
  await expect(page.getByRole('option')).toHaveAttribute('aria-selected', 'true')
  for (let i = 0; i < 6; i++) await page.keyboard.press('Backspace')
  await page.keyboard.type('nothing like it')
  await expect(page.getByText('Nothing to filter by.')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: 'Filter', exact: true })).toBeFocused()
  await expect(page.getByRole('complementary')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('complementary')).toHaveCount(0)
  await expect(cards()).toHaveText([/Zero totals/])
  await page.getByRole('button', { name: 'Clear', exact: true }).click()

  await page.getByRole('button', { name: 'Sort: Priority' }).click()
  await page.getByRole('menuitemradio', { name: 'Title' }).click()
  await expect(cards()).toHaveText([/Add a logo/, /Yearly plan/, /Zero totals/])
})

test('the breadcrumb leads back from an epic', async () => {
  const { page } = t
  const crumbs = page.getByRole('navigation', { name: 'Breadcrumb' })
  await page
    .getByRole('navigation', { name: 'Project' })
    .getByRole('button', { name: /^All epics/ })
    .click()
  await page.getByRole('row').getByRole('button', { name: 'Billing' }).click()
  await expect(crumbs.getByRole('heading', { name: 'Billing' })).toBeVisible()
  await expect(cards()).toHaveCount(1)
  await crumbs.getByRole('button', { name: 'All epics' }).click()
  await expect(crumbs.getByRole('heading', { name: 'All epics' })).toBeVisible()
  await crumbs.getByRole('button').first().click()
  await expect(crumbs.getByRole('heading', { name: 'Active' })).toBeVisible()
  await expect(cards()).toHaveCount(3)
})

test('the list says who wrote a bead, who has it and when it changed', async () => {
  const { page } = t
  const author = JSON.parse(ledger.bd('list', '--json', '--brief', '--readonly'))[0].created_by
  await page.getByRole('button', { name: 'List', exact: true }).click()
  const open = page.getByRole('region', { name: 'Open' })
  for (const label of ['Author', 'Assignee', 'Updated'])
    await expect(open.getByText(label, { exact: true })).toBeVisible()
  const row = open.locator('[data-bead]', { hasText: 'Add a logo' })
  await expect(row.getByText(author, { exact: true })).toBeVisible()
  await expect(row.getByText('Dewi', { exact: true })).toBeVisible()
  await expect(row).toContainText(/minute|min/)
})
