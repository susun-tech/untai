import { expect, test, type Locator } from '@playwright/test'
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

test('a card is assigned by a right-click', async () => {
  const { page } = t
  const card = page.locator(`[data-bead="${free}"]`)
  await card.click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Assign to' }).click()
  await page.getByRole('menuitemradio', { name: 'Dewi' }).click()
  await expect(card.getByTitle('Dewi')).toBeVisible()
  await expect.poll(() => ledger.get(free).assignee, { timeout: 30_000 }).toBe('Dewi')
})

test('the focus goes to the next row when the menu takes a bead out of the view', async () => {
  const { page } = t
  ledger.bd('update', held, '--status=open')
  const other = ledger.add('Totals are wrong', '--priority=4', '--assignee=Dewi')
  const row = (id: string): Locator => page.locator(`[data-bead="${id}"]`)
  await expect(row(other)).toBeVisible({ timeout: 30_000 })
  await page.getByRole('button', { name: 'Filter', exact: true }).click()
  await page.keyboard.type('dewi')
  await page.getByRole('option', { name: 'Dewi' }).click()
  await page.keyboard.press('Escape')

  for (const [layout, id] of [
    ['List', free],
    ['Hierarchy', held]
  ]) {
    await page.getByRole('button', { name: layout, exact: true }).click()
    await row(id).click()
    // From the keyboard, the way every one of these menus opens.
    await page.keyboard.press('Shift+F10')
    await page.getByRole('menuitem', { name: 'Assign to' }).click()
    await page.getByRole('menuitemradio', { name: 'Unassigned' }).click()
    await expect(row(id)).toHaveCount(0)
    const focused = page.locator('[role="option"]:focus, [role="treeitem"]:focus')
    await expect(focused).toHaveCount(1)
    await expect.poll(() => ledger.get(id).assignee, { timeout: 30_000 }).toBe(undefined)
  }

  await page.getByRole('button', { name: 'Clear', exact: true }).click()
  await page.getByRole('button', { name: 'Board', exact: true }).click()
  ledger.bd('update', held, '--assignee=Dewi')
  ledger.bd('update', held, '--status=in_progress')
  await expect(page.getByLabel('In progress').locator(row(held))).toBeVisible({ timeout: 30_000 })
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
