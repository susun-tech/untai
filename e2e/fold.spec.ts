import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Locator } from '@playwright/test'
import { Ledger, chooseFolder, launch, type TestApp } from './app'

let t: TestApp
let ledger: Ledger
let model: string
let picker: string
let slow: string
let stuck: string

test.beforeAll(async () => {
  ledger = new Ledger()
  model = ledger.add('Schedule model', '--priority=0')
  picker = ledger.add('Schedule picker', '--priority=1')
  slow = ledger.add('Slow export', '--status=in_progress')
  stuck = ledger.add('Stuck schedule', '--status=blocked')
  t = await launch()
  await chooseFolder(t, ledger.path)
  await t.page.getByRole('button', { name: 'List', exact: true }).click()
})

test.afterAll(async () => {
  await t?.close()
  ledger?.remove()
})

const row = (id: string): Locator => t.page.locator(`[data-bead="${id}"]`)
const rows = (): Locator => t.page.locator('[data-bead]')
const chosen = (): Locator => t.page.locator('[data-bead][aria-selected="true"]')
const bar = (): Locator => t.page.getByRole('toolbar', { name: 'Change the selected beads' })
const group = (name: string): Locator => t.page.getByRole('group', { name, exact: true })
const fold = (name: string): Locator => group(name).getByRole('heading').getByRole('button')

test('a group folds away and comes back, and each view keeps its own', async () => {
  const { page } = t
  await expect(fold('Open')).toHaveAttribute('aria-expanded', 'true')
  await fold('Open').click()
  await expect(fold('Open')).toHaveAttribute('aria-expanded', 'false')
  await expect(fold('Open')).toHaveText('Open2')
  await expect(rows()).toHaveText([/Slow export/, /Stuck schedule/])
  // Nothing is left there to sort.
  await expect(group('Open').getByRole('button')).toHaveCount(1)
  await expect(group('Blocked').getByRole('button', { name: 'Updated' })).toBeVisible()

  await page.getByRole('button', { name: /^All beads/ }).click()
  await expect(rows()).toHaveCount(4)
  await page.getByRole('button', { name: /^Active/ }).click()
  await expect(rows()).toHaveCount(2)

  await page.reload()
  await chooseFolder(t, ledger.path)
  await page.getByRole('button', { name: 'List', exact: true }).click()
  await expect(rows()).toHaveText([/Slow export/, /Stuck schedule/])

  // By keyboard, from where the columns' menu opens too.
  await fold('Open').focus()
  await page.keyboard.press('Shift+F10')
  await expect(page.getByRole('menuitemcheckbox', { name: 'Author' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(fold('Open')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(rows()).toHaveCount(4)
  await page.keyboard.press('Space')
  await expect(rows()).toHaveCount(2)
  await expect(chosen()).toHaveCount(0)
  await fold('Open').click()
  await expect(rows()).toHaveCount(4)
})

test('what is folded away isn’t selected, nor changed with the rest', async () => {
  const { page } = t
  await row(model).click()
  await row(stuck).click({ modifiers: ['Shift'] })
  await expect(bar()).toContainText('4 selected')
  await fold('In progress').click()
  await expect(bar()).toContainText('3 selected')
  await fold('In progress').click()
  await expect(bar()).toContainText('4 selected')
  await fold('In progress').click()

  // Ticked before it was folded away, it still is afterwards, whatever else was ticked meanwhile.
  await row(stuck).click()
  await expect(bar()).toContainText('2 selected')
  await fold('In progress').click()
  await expect(chosen()).toHaveText([/Schedule model/, /Schedule picker/, /Slow export/])
  await fold('In progress').click()

  // The same with a filter.
  await page.getByRole('searchbox').fill('stuck')
  await expect(rows()).toHaveCount(1)
  await row(stuck).locator('[data-tick]').click()
  await expect(bar()).toContainText('1 selected')
  await page.getByRole('searchbox').fill('')
  await expect(bar()).toContainText('3 selected')

  // But one that left the view meanwhile comes back unticked.
  ledger.bd('close', picker)
  await expect(bar()).toContainText('2 selected')
  await row(model).click()
  await expect(bar()).toContainText('1 selected')
  // Not `bd reopen`, which bd's own record of writes leaves out, so no window hears of it.
  ledger.bd('update', picker, '--status=open')
  await expect(row(picker)).toHaveAttribute('aria-checked', 'false')
  await row(model).click()
  await expect(chosen()).toHaveText([/Schedule model/, /Stuck schedule/])

  await page.keyboard.press('Escape')
  await page.keyboard.press('ControlOrMeta+a')
  await expect(bar()).toContainText('3 selected')
  await page.keyboard.press('ControlOrMeta+a')
  await expect(bar()).toHaveCount(0)

  // Neither a range nor the arrows stop in there.
  await row(picker).click()
  await row(stuck).click({ modifiers: ['Shift'] })
  await expect(bar()).toContainText('2 selected')
  await row(picker).click()
  await page.keyboard.press('ArrowDown')
  await expect(chosen()).toHaveText([/Stuck schedule/])
  await fold('In progress').click()
  await expect(row(slow)).toBeVisible()
  await expect(chosen()).toHaveText([/Stuck schedule/])

  // With everything folded away there is nothing to select, and the headings stay.
  for (const name of ['Open', 'In progress', 'Blocked']) await fold(name).click()
  await expect(rows()).toHaveCount(0)
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.press('ArrowDown')
  await expect(bar()).toHaveCount(0)
  for (const name of ['Open', 'In progress', 'Blocked']) await fold(name).click()
  await expect(rows()).toHaveCount(4)
})

test('folded from its middle, a group leaves the list at its heading', async () => {
  const { page } = t
  const many = Array.from({ length: 180 }, (_, i) => ({
    id: `ldg-row${i}`,
    title: `Row ${i}`,
    status: ['open', 'in_progress', 'blocked'][i % 3],
    priority: 4,
    issue_type: 'task'
  }))
  const file = join(ledger.path, 'rows.jsonl')
  writeFileSync(file, many.map((bead) => JSON.stringify(bead)).join('\n'))
  // An import isn't seen by itself.
  ledger.bd('import', file)
  await page.getByRole('button', { name: 'Refresh' }).click()
  await expect(rows()).toHaveCount(184)

  const started = group('In progress')
  const fromTop = (): Promise<number> =>
    started.evaluate((one) =>
      Math.round(one.getBoundingClientRect().top - one.parentElement!.getBoundingClientRect().top)
    )
  await started.evaluate((one) => {
    one.scrollIntoView()
    one.parentElement!.scrollTop += 1200
  })
  expect(await fromTop()).toBeLessThan(-1000)
  const before = (await fold('In progress').boundingBox())!
  await fold('In progress').click()
  await expect(started.locator('[data-bead]')).toHaveCount(0)
  await expect.poll(fromTop).toBe(0)
  const after = (await fold('In progress').boundingBox())!
  expect(Math.round(after.y)).toBe(Math.round(before.y))
  await expect(group('Blocked').locator('[data-bead]').first()).toBeInViewport()

  // One whose heading is in view already doesn't move the list.
  await group('Open').evaluate((one) => one.scrollIntoView())
  const place = async (): Promise<number> => (await fold('Open').boundingBox())!.y
  const top = await place()
  await fold('Open').click()
  expect(await place()).toBe(top)
  await fold('Open').click()
  await expect(group('Open').locator('[data-bead]')).toHaveCount(62)
  expect(await place()).toBe(top)
})
