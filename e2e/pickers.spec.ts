import { expect, test, type Locator } from '@playwright/test'
import { Ledger, chooseFolder, launch, type TestApp } from './app'

let t: TestApp
let ledger: Ledger
let bare: string
let billing: string
let refunds: string

test.beforeAll(async () => {
  ledger = new Ledger()
  bare = ledger.add('Totals are wrong')
  billing = ledger.add('Billing', '--type=epic')
  refunds = ledger.add('Refunds', '--type=epic', `--parent=${billing}`)
  t = await launch()
  await chooseFolder(t, ledger.path)
})

test.afterAll(async () => {
  await t?.close()
  ledger?.remove()
})

const card = (id: string): Locator => t.page.locator(`[data-bead="${id}"]`)
const panel = (): Locator => t.page.getByRole('complementary')
// Not from the notice, which can be gone by the time bd has been asked what it saved.
const undo = (): Promise<void> => t.page.keyboard.press('ControlOrMeta+z')
const said = (text: string): Locator => t.page.getByText(text, { exact: true }).first()
const slow = { timeout: 30_000 }

test('a type is chosen and undone', async () => {
  const { page } = t
  const type = panel().getByRole('combobox', { name: 'Type' })
  await card(bare).dblclick()
  await expect(type).toHaveText('Task')
  await type.click()
  await page.getByRole('option', { name: 'Bug' }).click()
  await expect(type).toHaveText('Bug')
  await expect(said('Type set to Bug')).toBeVisible(slow)
  expect(ledger.get(bare).issue_type).toBe('bug')
  await undo()
  await expect(said('Undone. Type set to Task')).toBeVisible(slow)
  expect(ledger.get(bare).issue_type).toBe('task')
})

test('a bead is put in an epic, moved and taken out, and an epic can’t go inside itself', async () => {
  const { page } = t
  const picker = panel().getByRole('button', { name: /^Epic:/ })
  await card(bare).dblclick()
  await expect(picker).toHaveAccessibleName('Epic: none')
  await picker.click()
  await expect(page.getByRole('option')).toHaveText([/^Billing/, /^Refunds/])
  await page.keyboard.type('ref')
  await page.keyboard.press('Enter')
  await expect(picker).toHaveAccessibleName('Epic: Refunds')
  await expect(picker).toBeFocused()
  await expect(said('Put in “Refunds”')).toBeVisible(slow)
  expect(ledger.get(bare).parent).toBe(refunds)

  await picker.click()
  await page.getByRole('option', { name: 'Billing' }).click()
  await expect.poll(() => ledger.get(bare).parent, slow).toBe(billing)
  await picker.click()
  await page.getByRole('option', { name: 'No epic' }).click()
  await expect(said('No longer in an epic')).toBeVisible(slow)
  expect(ledger.get(bare).parent ?? '').toBe('')
  await undo()
  await expect(said('Undone. Put in “Billing”')).toBeVisible(slow)
  expect(ledger.get(bare).parent).toBe(billing)

  // The link opens the epic. Billing holds the only other one, so it has nowhere to go.
  await panel()
    .getByRole('button', { name: /^Open \S+ Billing$/ })
    .click()
  await expect(panel().getByRole('heading', { level: 1 })).toHaveText('Billing')
  await expect(picker).toHaveCount(0)
})
