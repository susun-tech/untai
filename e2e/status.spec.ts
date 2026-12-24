import { expect, test, type Locator } from '@playwright/test'
import { Ledger, chooseFolder, launch, type TestApp } from './app'

let t: TestApp
let ledger: Ledger

test.beforeAll(async () => {
  ledger = new Ledger()
  const first = ledger.add('Pick a printer', '--priority=1', '--assignee=Dewi')
  ledger.add('Print the labels', '--priority=2', '--labels=shop', `--deps=${first}`)
  ledger.bd('update', ledger.add('Paint the sign', '--labels=shop'), '--status=in_progress')
  ledger.bd('update', ledger.add('Hang the sign'), '--status=deferred')
  ledger.bd('close', ledger.add('Rent the shop'))
  t = await launch()
  await chooseFolder(t, ledger.path)
})

test.afterAll(async () => {
  await t?.close()
  ledger?.remove()
})

const toggle = (name: RegExp): Locator =>
  t.page.getByRole('main').getByRole('button', { name, pressed: false })
const pressed = (name: RegExp): Locator =>
  t.page.getByRole('main').getByRole('button', { name, pressed: true })
const beads = (): Locator => t.page.getByRole('main').locator('[data-bead]')

test('statuses filter from a row of their own, one or several', async () => {
  const { page } = t
  const row = page.getByRole('group', { name: 'Status' }).getByRole('button')
  // Closed beads aren't in Active, so there is nothing to choose there.
  await expect(row).toHaveText([/^Open2$/, /^In progress1$/, /^Deferred1$/])
  await page
    .getByRole('navigation', { name: 'Project' })
    .getByRole('button', { name: /^All beads/ })
    .click()
  await expect(row).toHaveText([/^Open2$/, /^In progress1$/, /^Deferred1$/, /^Closed1$/])

  await toggle(/^In progress/).click()
  await expect(pressed(/^In progress/)).toBeVisible()
  await expect(beads()).toHaveText([/Paint the sign/])
  await expect(page.getByRole('region', { name: 'Open' })).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'In progress' })).toBeVisible()

  // By keyboard: one stop for the row, and the arrows inside it.
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Space')
  await expect(pressed(/^Deferred/)).toBeFocused()
  await expect(pressed(/./).filter({ hasText: /^(In progress|Deferred)/ })).toHaveCount(2)
  await expect(beads()).toHaveText([/Paint the sign/, /Hang the sign/])
  await expect(page.getByText('2 of 5 shown')).toBeVisible()
  await pressed(/^In progress/).click()
  await expect(beads()).toHaveText([/Hang the sign/])
  await page.getByRole('button', { name: 'Clear', exact: true }).click()
  await expect(beads()).toHaveCount(5)
})

test('Waiting finds what another bead holds up, until that one is closed', async () => {
  const { page } = t
  await toggle(/^Waiting/).click()
  await expect(beads()).toHaveText([/Print the labels/])
  await toggle(/^Deferred/).click()
  await expect(beads()).toHaveCount(0)
  await pressed(/^Deferred/).click()
  await expect(beads()).toHaveCount(1)
  const first = JSON.parse(ledger.bd('list', '--json', '--brief', '--readonly')).find(
    ({ title }: { title: string }) => title === 'Pick a printer'
  )
  ledger.bd('close', first.id)
  // The button stays while it is pressed, so it can be let go.
  await expect(beads()).toHaveCount(0)
  await pressed(/^Waiting 0$/).click()
  await expect(page.getByRole('button', { name: /^Waiting/ })).toHaveCount(0)
  await expect(beads()).toHaveCount(5)
})

test('the Filter menu shows a kind at a time, and a search looks through all of them', async () => {
  const { page } = t
  const menu = page.getByRole('dialog', { name: 'Filters' }).or(page.getByLabel('Filters'))
  const kinds = page.getByRole('group', { name: 'Kind of filter' })
  const kind = (name: RegExp): Locator => kinds.getByRole('button', { name })
  const options = page.getByRole('option')
  await page.getByRole('button', { name: 'Filter', exact: true }).click()
  await expect(options).toHaveText([/^P1 High1$/, /^P2 Medium4$/])
  await options.first().click()

  await kind(/^Label/).click()
  await expect(options).toHaveText([/^shop2$/, /^No label3$/])
  await expect(kind(/^Priority/)).toHaveText(/1$/)
  await expect(page.getByRole('combobox', { name: 'Search filters' })).toBeFocused()

  // The arrows change the kind until something is typed, going round at the end.
  await page.keyboard.press('ArrowLeft')
  await expect(options).toHaveText([/^Dewi1$/, /^Unassigned4$/])
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight')
  await expect(options).toHaveText([/^P1 High1$/, /^P2 Medium4$/])
  await expect(options.first()).toHaveAttribute('aria-selected', 'true')

  await page.keyboard.type('shop')
  await expect(kinds).toHaveCount(0)
  await expect(options).toHaveText([/^shop2$/])
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  await expect(menu).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Remove the priority filter' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Remove the label filter' })).toBeVisible()
  await expect(beads()).toHaveCount(0)
  await page.getByRole('button', { name: 'Clear', exact: true }).click()
  await expect(beads()).toHaveCount(5)
})
