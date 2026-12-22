import { rmSync } from 'node:fs'
import { expect, test, type Locator } from '@playwright/test'
import { Ledger, chooseFolder, launch, type TestApp } from './app'

let t: TestApp
let ledger: Ledger
let model: string
let picker: string
let webhook: string

test.describe.configure({ mode: 'serial' })

test.beforeAll(async () => {
  ledger = new Ledger()
  const epic = ledger.add('Recurring invoices', '--type=epic', '--priority=1')
  model = ledger.add('Schedule model', `--parent=${epic}`, '--priority=1', '--labels=backend')
  picker = ledger.add('Schedule picker', `--parent=${epic}`, `--deps=${model}`)
  webhook = ledger.add('Duplicate webhook', '--type=bug', '--priority=0', '--assignee=Dewi')
  t = await launch()
  await chooseFolder(t, ledger.path)
})

test.afterAll(async () => {
  await t?.close()
  if (ledger) rmSync(ledger.path, { recursive: true, force: true })
})

const column = (name: string): Locator => t.page.getByRole('region', { name, exact: true })
const card = (id: string): Locator => t.page.locator(`[data-bead="${id}"]:not([data-lifted])`)

test('a change made in a terminal shows up by itself', async () => {
  ledger.bd('update', model, '--title=Schedule model and migration')
  await expect(card(model)).toContainText('Schedule model and migration')
})

test('an epic in the sidebar shows only what is inside it', async () => {
  await t.page.getByRole('navigation').getByRole('button', { name: 'Recurring invoices' }).click()
  await expect(t.page.getByRole('heading', { name: 'Recurring invoices' })).toBeVisible()
  await expect(card(picker)).toBeVisible()
  await expect(card(webhook)).toHaveCount(0)
  await t.page.getByRole('button', { name: /^Ready to start/ }).click()
  await expect(card(webhook)).toBeVisible()
  await expect(card(picker)).toHaveCount(0)
  await t.page.getByRole('button', { name: /^Active/ }).click()
})

test('text that starts with a hyphen survives a new bead and a comment', async () => {
  await card(webhook).focus()
  await t.page.keyboard.press('c')
  const dialog = t.page.getByRole('dialog')
  await dialog.getByLabel('Title').fill('--Totals are wrong')
  await dialog.getByLabel('Description').fill('- first\n- second')
  await dialog.getByRole('combobox', { name: 'Priority' }).click()
  await t.page.getByRole('option', { name: 'P1 High' }).click()
  await dialog.getByRole('button', { name: 'Create bead' }).click()
  const made = column('Open').locator('[data-bead]', { hasText: '--Totals are wrong' })
  await expect(made).toBeVisible()
  const id = (await made.getAttribute('data-bead'))!
  expect(ledger.get(id)).toMatchObject({ priority: 1, title: '--Totals are wrong' })
  expect(ledger.get(id).description?.trim()).toBe('- first\n- second')

  await made.click()
  const panel = t.page.getByRole('complementary')
  await expect(panel.getByRole('listitem')).toHaveCount(2)
  await panel.getByLabel('Add a comment').fill('--seen it too')
  await panel.getByRole('button', { name: 'Comment' }).click()
  await expect(panel.getByRole('article')).toContainText('seen it too')
  expect(ledger.get(id).comments?.[0].text.trim()).toBe('--seen it too')
  await t.page.keyboard.press('Escape')
})

test('the palette finds a bead and opens it', async () => {
  await t.page.keyboard.press('ControlOrMeta+k')
  await t.page.getByRole('combobox', { name: 'Find a bead' }).fill('dewi webhook')
  await t.page.keyboard.press('Enter')
  await expect(t.page.getByRole('complementary', { name: webhook })).toBeVisible()
})
