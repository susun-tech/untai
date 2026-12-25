import { expect, test } from '@playwright/test'
import { Ledger, chooseFolder, launch, type TestApp } from './app'

let t: TestApp
let ledger: Ledger
let free: string
let held: string

test.beforeAll(async () => {
  ledger = new Ledger()
  free = ledger.add('Schedule model')
  held = ledger.add('Duplicate webhook', '--assignee=Dewi')
  ledger.bd('update', held, '--status=in_progress')
  t = await launch()
  await chooseFolder(t, ledger.path)
})

test.afterAll(async () => {
  await t?.close()
  ledger?.remove()
})

test('a bead is assigned, to someone new too, and unassigned', async () => {
  const { page } = t
  const saved = (name: string | undefined): Promise<void> =>
    expect.poll(() => ledger.get(free).assignee, { timeout: 30_000 }).toBe(name)
  const picker = page.getByRole('complementary').getByRole('button', { name: /^Assignee:/ })

  await page.locator(`[data-bead="${free}"]`).dblclick()
  await expect(picker).toHaveText('Unassigned')
  // Closed without choosing, the focus goes to the button and not back to the card.
  await picker.click()
  await page.keyboard.press('Escape')
  await expect(picker).toBeFocused()
  await picker.click()
  await page.getByRole('option', { name: 'Dewi' }).click()
  await expect(picker).toHaveText('Dewi')
  await expect(page.getByRole('listbox')).toHaveCount(0)
  await saved('Dewi')

  // By keyboard, to a name no bead has yet.
  await expect(picker).toBeFocused()
  await page.keyboard.press('Enter')
  await page.keyboard.type('Ana Lim')
  await expect(page.getByRole('option')).toHaveText(['Assign to “Ana Lim”'])
  await page.keyboard.press('Enter')
  await expect(picker).toHaveText('Ana Lim')
  await saved('Ana Lim')

  await picker.click()
  await page.getByRole('option', { name: 'Unassigned' }).click()
  await expect(picker).toHaveText('Unassigned')
  await saved(undefined)
})

test('a bead someone has in progress stays theirs, and says why', async () => {
  const { page } = t
  const picker = page.getByRole('complementary').getByRole('button', { name: /^Assignee:/ })
  await page.locator(`[data-bead="${held}"]`).dblclick()
  await picker.click()
  await page.getByRole('option', { name: 'Unassigned' }).click()
  await expect(page.getByText(/held by "Dewi"/).first()).toBeVisible()
  await expect(picker).toHaveText('Dewi')
  expect(ledger.get(held).assignee).toBe('Dewi')
})
