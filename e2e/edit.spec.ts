import { expect, test, type Locator } from '@playwright/test'
import type { BeadDetail } from '@shared/types'
import { Ledger, chooseFolder, launch, type TestApp } from './app'

let t: TestApp
let ledger: Ledger
let model: string
let webhook: string
let bare: string

test.beforeAll(async () => {
  ledger = new Ledger()
  model = ledger.add('Schedule model', '--labels=backend', '--description=First draft')
  webhook = ledger.add('Duplicate webhook', '--labels=api,payments')
  bare = ledger.add('Totals are wrong')
  t = await launch()
  await chooseFolder(t, ledger.path)
})

test.afterAll(async () => {
  await t?.close()
  ledger?.remove()
})

const card = (id: string): Locator => t.page.locator(`[data-bead="${id}"]`)
const panel = (): Locator => t.page.getByRole('complementary')
const heading = (): Locator => panel().getByRole('heading', { level: 1 })
const press = (name: string): Promise<void> =>
  panel().getByRole('button', { name, exact: true }).click()
// Not from the notice, which can be gone by the time bd has been asked what it saved.
const undo = (): Promise<void> => t.page.keyboard.press('ControlOrMeta+z')
const said = (text: string): Locator => t.page.getByText(text, { exact: true }).first()
const saved = (id: string, field: keyof BeadDetail): (() => unknown) => {
  return () => ledger.get(id)[field]
}
const slow = { timeout: 30_000 }

test('a title is edited with Enter or by leaving it, and Escape or nothing leaves it be', async () => {
  const { page } = t
  const field = panel().getByRole('textbox', { name: 'Title' })
  await card(model).dblclick()
  await press('Edit title')
  await expect(field).toBeFocused()
  await field.fill('--Schedule "model", again')
  await page.keyboard.press('Enter')
  await expect(heading()).toHaveText('--Schedule "model", again')
  await expect(card(model)).toContainText('--Schedule "model", again')
  await expect(panel().getByRole('button', { name: 'Edit title' })).toBeFocused()
  await expect.poll(saved(model, 'title'), slow).toBe('--Schedule "model", again')
  await undo()
  await expect(said('Undone. Title put back')).toBeVisible()
  await expect(heading()).toHaveText('Schedule model')
  await expect.poll(saved(model, 'title'), slow).toBe('Schedule model')

  await press('Edit title')
  await field.fill('Not this')
  await page.keyboard.press('Escape')
  await expect(heading()).toHaveText('Schedule model')
  await press('Edit title')
  await field.fill('  ')
  await page.keyboard.press('Enter')
  await expect(heading()).toHaveText('Schedule model')

  // Another card takes the panel, and the title is still saved to the first.
  await press('Edit title')
  await field.fill('Model of schedules')
  await card(webhook).click()
  await expect(heading()).toHaveText('Duplicate webhook')
  await expect(card(model)).toContainText('Model of schedules')
  await expect.poll(saved(model, 'title'), slow).toBe('Model of schedules')
  expect(ledger.get(webhook).title).toBe('Duplicate webhook')
})

test('a description is written, edited, emptied and undone', async () => {
  const { page } = t
  const field = panel().getByRole('textbox', { name: 'Description' })
  await card(bare).dblclick()
  await press('Add description')
  await expect(field).toBeFocused()
  await field.fill('- first\n- second')
  await page.keyboard.press('ControlOrMeta+Enter')
  await expect(field).toHaveCount(0, slow)
  await expect(panel().getByRole('listitem')).toHaveCount(2)
  expect(ledger.get(bare).description).toBe('- first\n- second')

  await press('Edit description')
  await field.fill('')
  await press('Save')
  await expect(panel().getByRole('button', { name: 'Add description' })).toBeVisible(slow)
  expect(ledger.get(bare).description ?? '').toBe('')
  await undo()
  await expect(said('Undone. Description put back')).toBeVisible(slow)
  await expect(panel().getByRole('listitem')).toHaveCount(2)
  expect(ledger.get(bare).description).toBe('- first\n- second')

  // Escape leaves the field while nothing in it has changed.
  await press('Edit description')
  await page.keyboard.press('Escape')
  await expect(field).toHaveCount(0)
  await expect(panel()).toBeVisible()
})

test('a description half written is kept, and never silently replaces someone else’s', async () => {
  const { page } = t
  const field = panel().getByRole('textbox', { name: 'Description' })
  await card(model).dblclick()
  await press('Edit description')
  await field.fill('Mine')
  await page.keyboard.press('Escape')
  await expect(panel()).toHaveCount(0)
  await card(model).dblclick()
  await expect(field).toHaveValue('Mine')

  ledger.bd('update', model, '--description=Theirs')
  const warning = panel().getByRole('alert')
  await expect(warning).toContainText('Theirs', slow)
  await expect(field).toHaveValue('Mine')
  await press('Replace')
  await expect(field).toHaveCount(0, slow)
  await expect(panel()).toContainText('Mine')
  expect(ledger.get(model).description).toBe('Mine')

  // Undoing would put back Theirs, but it has changed again.
  ledger.bd('update', model, '--description=Newer')
  await expect(panel()).toContainText('Newer', slow)
  await undo()
  await expect(said('The text has changed since.')).toBeVisible(slow)
  expect(ledger.get(model).description).toBe('Newer')
})

test('labels are ticked, made and taken off', async () => {
  const { page } = t
  const picker = panel().getByRole('button', { name: /^Labels:/ })
  await card(webhook).dblclick()
  await picker.click()
  await expect(page.getByRole('option')).toHaveText([/^api/, /^backend/, /^payments/])
  await page.getByRole('option', { name: 'backend' }).click()
  await page.getByRole('option', { name: 'api' }).click()
  await expect(picker).toHaveAccessibleName('Labels: backend, payments')
  // One bd would otherwise split in two, or refuse.
  await page.keyboard.type('a "b", c')
  await expect(page.getByRole('option')).toHaveText(['Add “a "b", c”'])
  await page.keyboard.press('Enter')
  await expect(picker).toHaveAccessibleName('Labels: a "b", c, backend, payments')
  await expect(page.getByRole('combobox', { name: 'Search labels' })).toHaveValue('')
  await page.keyboard.press('Backspace')
  await expect.poll(saved(webhook, 'labels'), slow).toEqual(['a "b", c', 'backend', 'payments'])

  await page.keyboard.press('Escape')
  await expect(page.getByRole('listbox')).toHaveCount(0)
  await expect(panel()).toBeVisible()
  await expect(picker).toBeFocused()
  await undo()
  await expect(said('Undone. Label “a "b", c” removed')).toBeVisible(slow)
  await expect.poll(saved(webhook, 'labels'), slow).toEqual(['backend', 'payments'])
})

for (const [field, label] of [
  ['acceptance_criteria', 'Acceptance criteria'],
  ['design', 'Design'],
  ['notes', 'Notes']
] as const)
  test(`${label} can be written, replaced, emptied and undone`, async () => {
    const { page } = t
    const box = panel().getByRole('textbox', { name: label, exact: true })
    const name = label.toLowerCase()
    await card(webhook).dblclick()
    await press(`Add ${name}`)
    await expect(box).toBeFocused()
    await box.fill(`--${name} "one"\n- two`)
    await page.keyboard.press('ControlOrMeta+Enter')
    await expect(box).toHaveCount(0, slow)
    await expect(panel().getByRole('button', { name: `Edit ${name}` })).toBeFocused()
    expect(ledger.get(webhook)[field]).toBe(`--${name} "one"\n- two`)

    await press(`Edit ${name}`)
    await box.fill('Replaced')
    await press('Save')
    await expect(box).toHaveCount(0, slow)
    expect(ledger.get(webhook)[field]).toBe('Replaced')

    await press(`Edit ${name}`)
    await box.fill('')
    await press('Save')
    await expect(panel().getByRole('button', { name: `Add ${name}` })).toBeFocused(slow)
    expect(ledger.get(webhook)[field] ?? '').toBe('')
    await undo()
    await expect(said(`Undone. ${label} put back`)).toBeVisible(slow)
    await expect.poll(saved(webhook, field), slow).toBe('Replaced')
  })

test('two texts of a bead are edited at once, and notes added meanwhile are not lost', async () => {
  const design = panel().getByRole('textbox', { name: 'Design' })
  const notes = panel().getByRole('textbox', { name: 'Notes' })
  await card(bare).dblclick()
  await press('Add design')
  await design.fill('My design')
  await press('Add notes')
  await notes.fill('My notes')
  ledger.bd('note', bare, 'From an agent')
  await expect(panel().getByRole('alert')).toContainText('From an agent', slow)
  await expect(design).toHaveValue('My design')
  await expect(notes).toHaveValue('My notes')
  const cancel = panel().getByRole('button', { name: 'Cancel' })
  await cancel.last().click()
  await expect(panel()).toContainText('From an agent')
  await press('Save')
  await expect(design).toHaveCount(0, slow)
  expect(ledger.get(bare)).toMatchObject({ design: 'My design', notes: 'From an agent' })
})
