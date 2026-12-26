import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Locator } from '@playwright/test'
import { Ledger, chooseFolder, launch, type TestApp } from './app'

let t: TestApp
let ledger: Ledger
let model: string
let picker: string
let webhook: string
let totals: string

test.beforeAll(async () => {
  ledger = new Ledger()
  // Sorted by priority, they are listed in this order.
  model = ledger.add('Schedule model', '--priority=0', '--assignee=Dewi', '--labels=api')
  picker = ledger.add('Schedule picker', '--priority=1')
  webhook = ledger.add('Duplicate webhook', '--priority=2', '--assignee=Ana', '--labels=api')
  totals = ledger.add('Totals are wrong', '--priority=3')
  ledger.add('Slow export', '--priority=1', '--status=in_progress')
  t = await launch()
  await chooseFolder(t, ledger.path)
  await t.page.getByRole('button', { name: 'List', exact: true }).click()
})

test.afterAll(async () => {
  await t?.close()
  ledger?.remove()
})

test.afterEach(async () => {
  for (let i = 0; i < 3; i++) await t.page.keyboard.press('Escape')
})

const row = (id: string): Locator => t.page.locator(`[data-bead="${id}"]`)
const chosen = (): Locator => t.page.locator('[data-bead][aria-selected="true"]')
const panel = (id?: string): Locator => t.page.getByRole('complementary', { name: id })
const bar = (): Locator => t.page.getByRole('toolbar', { name: 'Change the selected beads' })
const inBar = (name: string): Locator => bar().getByRole('button', { name })

const selectThree = async (): Promise<void> => {
  await row(model).click()
  await row(webhook).click({ modifiers: ['Shift'] })
  await expect(bar()).toContainText('3 selected')
}

test('a click selects, a double-click or Enter opens, and an open panel follows', async () => {
  const { page } = t
  await row(model).click()
  await expect(chosen()).toHaveText([/Schedule model/])
  await expect(panel()).toHaveCount(0)
  await expect(bar()).toHaveCount(0)

  await row(model).dblclick()
  await expect(panel(model)).toBeVisible()
  await row(picker).click()
  await expect(panel(picker)).toBeVisible()
  await page.keyboard.press('ArrowDown')
  await expect(panel(webhook)).toBeVisible()

  // Closing it keeps the place in the list, and the next Escape lets go of that.
  await page.keyboard.press('Escape')
  await expect(panel()).toHaveCount(0)
  await expect(chosen()).toHaveText([/Duplicate webhook/])
  await page.keyboard.press('ArrowUp')
  await expect(chosen()).toHaveText([/Schedule picker/])
  await expect(panel()).toHaveCount(0)
  await page.keyboard.press('Enter')
  await expect(panel(picker)).toBeVisible()
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await expect(chosen()).toHaveCount(0)

  // A letter is a shortcut here, not a search of the list.
  await row(model).click()
  await page.keyboard.press('d')
  await expect(chosen()).toHaveText([/Schedule model/])
  await page.keyboard.press('c')
  await expect(page.getByRole('dialog', { name: 'New bead' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(chosen()).toHaveText([/Schedule model/])
})

test('several are selected by box, by modifier and by keyboard', async () => {
  const { page } = t
  await row(model).click()
  await row(webhook).click({ modifiers: ['ControlOrMeta'] })
  await expect(chosen()).toHaveText([/Schedule model/, /Duplicate webhook/])
  await expect(bar()).toContainText('2 selected')
  await expect(panel()).toHaveCount(0)

  // The box at the start of a row needs no key held down, and a second press takes it out.
  const box = (id: string): Locator => row(id).locator('[data-tick]')
  await box(totals).click()
  await expect(bar()).toContainText('3 selected')
  await box(totals).dblclick()
  await expect(bar()).toContainText('3 selected')
  await expect(panel()).toHaveCount(0)
  await box(totals).click()
  await expect(chosen()).toHaveText([/Schedule model/, /Duplicate webhook/])

  // Down to one, whose own box lets go of it.
  await box(model).click()
  await expect(chosen()).toHaveText([/Duplicate webhook/])
  await box(webhook).click()
  await expect(chosen()).toHaveCount(0)

  // Two quick presses with a key held don't open it, which would let go of the rest.
  await row(model).click()
  await row(picker).dblclick({ modifiers: ['ControlOrMeta'] })
  await expect(chosen()).toHaveText([/Schedule model/])
  await expect(panel()).toHaveCount(0)
  await page.keyboard.press('Escape')

  await row(model).click()
  await expect(chosen()).toHaveCount(1)
  await page.keyboard.press('Shift+ArrowDown')
  await page.keyboard.press('Shift+ArrowDown')
  await expect(chosen()).toHaveCount(3)
  await page.keyboard.press('Shift+ArrowUp')
  await expect(chosen()).toHaveText([/Schedule model/, /Schedule picker/])

  await page.keyboard.press('ControlOrMeta+a')
  await expect(bar()).toContainText('5 selected')
  await page.keyboard.press('ControlOrMeta+a')
  await expect(bar()).toHaveCount(0)

  // What a filter hides leaves the selection, so it isn't changed out of sight.
  await selectThree()
  await page.getByRole('searchbox').fill('schedule')
  await expect(bar()).toContainText('2 selected')
  await page.getByRole('searchbox').fill('')
  await expect(bar()).toContainText('3 selected')
  await inBar('Unselect all').click()
  await expect(chosen()).toHaveCount(0)

  // Another layout or view starts with none.
  await selectThree()
  await page.getByRole('button', { name: 'Board', exact: true }).click()
  await page.getByRole('button', { name: 'List', exact: true }).click()
  await expect(chosen()).toHaveCount(0)
})

test('a click only highlights until something is ticked, and ticks from then on', async () => {
  const { page } = t
  const box = (id: string): Locator => row(id).locator('[data-tick]')
  const tick = (id: string): Locator => box(id).locator('svg')
  const shown = 'rgba(0, 0, 0, 0)'
  // The highlighted row offers its box, empty.
  await row(model).click()
  await expect(chosen()).toHaveText([/Schedule model/])
  await expect(bar()).toHaveCount(0)
  await expect(tick(model)).toHaveCSS('color', shown)
  await row(picker).click()
  await expect(chosen()).toHaveText([/Schedule picker/])

  // Its box ticks it, rather than letting go of it.
  await box(picker).click()
  await expect(bar()).toContainText('1 selected')
  await expect(tick(picker)).not.toHaveCSS('color', shown)
  await row(webhook).click()
  await row(totals).click()
  await expect(bar()).toContainText('3 selected')
  await row(webhook).click()
  await expect(chosen()).toHaveText([/Schedule picker/, /Totals are wrong/])

  // Two quick presses are two presses, and open nothing.
  await row(model).dblclick()
  await expect(bar()).toContainText('2 selected')
  await expect(panel()).toHaveCount(0)

  // The arrows only move, and Space or Enter ticks.
  await row(picker).focus()
  await page.keyboard.press('ArrowDown')
  await expect(row(webhook)).toBeFocused()
  await expect(bar()).toContainText('2 selected')
  await page.keyboard.press('Space')
  await expect(bar()).toContainText('3 selected')
  await page.keyboard.press('Enter')
  await expect(bar()).toContainText('2 selected')
  await expect(panel()).toHaveCount(0)

  // With the last one let go of, a click only highlights again.
  await row(picker).click()
  await row(totals).click()
  await expect(bar()).toHaveCount(0)
  await expect(chosen()).toHaveCount(0)
  await row(model).click()
  await expect(chosen()).toHaveText([/Schedule model/])
  await expect(bar()).toHaveCount(0)

  // By keyboard, Space ticks the highlighted one, and a screen reader is told.
  await expect(row(model)).not.toHaveAttribute('aria-checked')
  await page.keyboard.press('Space')
  await expect(bar()).toContainText('1 selected')
  await expect(row(model)).toHaveAttribute('aria-checked', 'true')
  await expect(row(picker)).toHaveAttribute('aria-checked', 'false')

  // Pressed outside, a popup of the bar closes and does nothing else.
  await inBar('Assign').click()
  await expect(page.getByRole('combobox', { name: 'Search people' })).toBeFocused()
  await row(totals).click({ position: { x: 300, y: 10 }, force: true })
  await expect(page.getByRole('combobox', { name: 'Search people' })).toHaveCount(0)
  await expect(chosen()).toHaveText([/Schedule model/])
  await expect(bar()).toContainText('1 selected')

  // Nor do two quick presses there open anything, however the ticking began.
  await page.keyboard.press('Escape')
  await row(model).click()
  await page.keyboard.press('Shift+ArrowDown')
  await expect(bar()).toContainText('2 selected')
  await inBar('Assign').click()
  await expect(page.getByRole('combobox', { name: 'Search people' })).toBeFocused()
  const place = (await row(totals).boundingBox())!
  await page.mouse.dblclick(place.x + 300, place.y + 10)
  await expect(page.getByRole('combobox', { name: 'Search people' })).toHaveCount(0)
  await expect(panel()).toHaveCount(0)
  await expect(bar()).toBeVisible()
  await page.keyboard.press('Escape')
  await row(model).click()
  await page.keyboard.press('Space')

  // Two quick presses on the last one let go of it, and don't open it.
  await row(model).dblclick()
  await expect(bar()).toHaveCount(0)
  await expect(panel()).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(chosen()).toHaveCount(0)

  // A box alone doesn't take along the row that was only highlighted, but a key held down does.
  await row(model).click()
  await box(totals).click()
  await expect(chosen()).toHaveText([/Totals are wrong/])
  await page.keyboard.press('Escape')
  await row(model).click()
  await row(totals).click({ modifiers: ['ControlOrMeta'] })
  await expect(chosen()).toHaveText([/Schedule model/, /Totals are wrong/])
  await page.keyboard.press('Escape')
  await row(model).click({ modifiers: ['ControlOrMeta'] })
  await expect(bar()).toContainText('1 selected')
  await page.keyboard.press('Escape')

  // An open panel stays where it is while others are ticked.
  await row(model).dblclick()
  await expect(panel(model)).toBeVisible()
  await box(totals).click()
  await expect(bar()).toContainText('1 selected')
  await expect(panel(model)).toBeVisible()
})

test('a double-click that also closes a menu opens the bead, whatever was ticked before', async () => {
  const { page } = t
  await row(model).click({ modifiers: ['ControlOrMeta'] })
  await page.keyboard.press('Escape')
  await expect(chosen()).toHaveCount(0)
  // Longer than any double-click takes.
  await page.waitForTimeout(1100)
  await row(picker).click({ button: 'right' })
  await expect(page.getByRole('menuitem').first()).toBeVisible()
  const place = (await row(totals).boundingBox())!
  await page.mouse.dblclick(place.x + 300, place.y + 10)
  await expect(page.getByRole('menuitem')).toHaveCount(0)
  await expect(panel()).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(panel()).toHaveCount(0)
  await page.keyboard.press('Escape')
})

test('a tap highlights one at a time too', async () => {
  const cdp = await t.page.context().newCDPSession(t.page)
  const tap = async (id: string): Promise<void> => {
    const { x, y } = (await row(id).boundingBox())!
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: x + 200, y: y + 10 }]
    })
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  }
  await tap(model)
  await expect(chosen()).toHaveText([/Schedule model/])
  await tap(picker)
  await expect(chosen()).toHaveText([/Schedule picker/])
  await expect(bar()).toHaveCount(0)
  await tap(picker)
  await expect(chosen()).toHaveText([/Schedule picker/])
})

test('a range starts where the last press was, however it was made', async () => {
  const { page } = t
  const box = (id: string): Locator => row(id).locator('[data-tick]')
  await row(webhook).click()
  await row(model).click({ modifiers: ['ControlOrMeta'] })
  await row(picker).click({ modifiers: ['Shift'] })
  await expect(chosen()).toHaveText([/Schedule model/, /Schedule picker/])

  await box(totals).click()
  await box(picker).click()
  await expect(chosen()).toHaveText([/Schedule model/, /Totals are wrong/])
  await box(totals).click({ modifiers: ['Shift'] })
  await expect(chosen()).toHaveText([/Schedule picker/, /Duplicate webhook/, /Totals are wrong/])

  // The focus goes with it, for the arrows after it.
  await row(model).click()
  await row(picker).click({ modifiers: ['Shift'] })
  await expect(row(picker)).toBeFocused()
  await page.keyboard.press('Shift+ArrowDown')
  await expect(chosen()).toHaveText([/Schedule model/, /Schedule picker/, /Duplicate webhook/])
  await page.keyboard.press('Shift+ArrowUp')
  await page.keyboard.press('Shift+ArrowUp')
  await expect(chosen()).toHaveText([/Schedule model/])

  // One opened from elsewhere is where the next range starts.
  await page.keyboard.press('ControlOrMeta+k')
  await page.getByRole('combobox').fill('totals')
  await page.keyboard.press('Enter')
  await expect(panel(totals)).toBeVisible()
  await page.keyboard.press('Escape')
  await row(webhook).click({ modifiers: ['Shift'] })
  await expect(chosen()).toHaveText([/Duplicate webhook/, /Totals are wrong/])

  // And from a box by keyboard.
  await page.keyboard.press('Escape')
  await box(picker).click()
  await page.keyboard.press('Shift+ArrowDown')
  await expect(chosen()).toHaveText([/Schedule picker/, /Duplicate webhook/])
})

test('the box shows on the row pointed at, and on all of them with several selected', async () => {
  const { page } = t
  const box = (id: string): Locator => row(id).locator('[data-tick] > span')
  await page.getByRole('searchbox').hover()
  await expect(box(model)).toHaveCSS('opacity', '0')
  await row(model).hover()
  await expect(box(model)).toHaveCSS('opacity', '1')
  await expect(box(totals)).toHaveCSS('opacity', '0')
  await row(model).click()
  await page.getByRole('searchbox').hover()
  await expect(box(model)).toHaveCSS('opacity', '1')
  await row(picker).click({ modifiers: ['ControlOrMeta'] })
  await expect(box(totals)).toHaveCSS('opacity', '1')
})

test('the selection outlives its popups, and the focus goes back to the list', async () => {
  const { page } = t
  // The focus is on the button for the layout, not on a row.
  await page.getByRole('button', { name: 'List', exact: true }).click()
  await page.keyboard.press('ControlOrMeta+a')
  await expect(bar()).toContainText('5 selected')
  await page.keyboard.press('ControlOrMeta+a')
  await expect(bar()).toHaveCount(0)

  await selectThree()
  await inBar('Labels').click()
  await expect(page.getByRole('combobox', { name: 'Search labels' })).toBeFocused()
  // Outside it, on a row: it closes, and does nothing else.
  await row(totals).click({ position: { x: 300, y: 10 }, force: true })
  await expect(page.getByRole('combobox', { name: 'Search labels' })).toHaveCount(0)
  await expect(bar()).toContainText('3 selected')

  // A letter in a menu isn't a shortcut.
  await inBar('Status').click()
  await page.keyboard.press('c')
  await expect(page.getByRole('menuitem').first()).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(bar()).toContainText('3 selected')

  // Going back to the rows by Shift+Tab isn't a range.
  await inBar('Assign').focus()
  // The headings of the next group come first.
  await expect(async () => {
    await page.keyboard.press('Shift+Tab')
    await expect(page.locator('[data-bead]:focus')).toHaveCount(1, { timeout: 100 })
  }).toPass()
  await expect(bar()).toContainText('3 selected')

  // A press let go of on another row is neither a click on one nor on nothing.
  const from = (await row(picker).boundingBox())!
  const to = (await row(totals).boundingBox())!
  await page.mouse.move(from.x + 200, from.y + 10)
  await page.mouse.down()
  await page.mouse.move(to.x + 200, to.y + 10, { steps: 3 })
  await page.mouse.up()
  await expect(bar()).toContainText('3 selected')

  await inBar('Unselect all').focus()
  await page.keyboard.press('Enter')
  await expect(bar()).toHaveCount(0)
  await expect(t.page.locator('[data-bead]:focus')).toHaveCount(1)
  await page.keyboard.press('ArrowUp')
  await expect(chosen()).toHaveCount(1)
})

test('a right-click is for the whole selection, or for one bead outside it', async () => {
  const { page } = t
  const item = page.getByRole('menuitem')
  await selectThree()
  await row(picker).click({ button: 'right' })
  await expect(page.getByText('Move 3 beads to')).toBeVisible()
  await expect(item).toHaveText([
    'Assign 3 beads to',
    'In progress',
    'Blocked',
    'Deferred',
    'Unselect all'
  ])
  await page.keyboard.press('Escape')
  await expect(bar()).toContainText('3 selected')

  await row(picker).click({ button: 'right' })
  await item.filter({ hasText: 'Unselect all' }).click()
  await expect(item).toHaveCount(0)
  await expect(chosen()).toHaveCount(0)
  await expect(bar()).toHaveCount(0)
  await expect(row(picker)).toBeFocused()

  await selectThree()
  await row(totals).click({ button: 'right' })
  await expect(chosen()).toHaveText([/Totals are wrong/])
  await expect(item).toHaveText([
    'Open',
    'Assign to',
    'In progress',
    'Blocked',
    'Deferred',
    'Closed'
  ])
  await item.first().click()
  await expect(panel(totals)).toBeVisible()
})

test('the headings and the bar work by keyboard', async () => {
  const { page } = t
  await selectThree()
  const heading = page
    .getByRole('group', { name: 'Open' })
    .getByRole('button', { name: /^Created/ })
  await heading.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('button', { name: 'Sort: Newest' })).toBeVisible()
  await expect(heading).toBeFocused()
  await expect(bar()).toContainText('3 selected')
  await page.keyboard.press('Space')
  await expect(page.getByRole('button', { name: 'Sort: Oldest' })).toBeVisible()
  await expect(bar()).toContainText('3 selected')

  // The arrows there leave the rows alone.
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('PageDown')
  await expect(heading).toBeFocused()
  await expect(bar()).toContainText('3 selected')

  await inBar('Assign').focus()
  await page.keyboard.press('ArrowRight')
  await expect(inBar('Priority')).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(page.getByRole('menuitem').first()).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(inBar('Priority')).toBeFocused()
  await expect(bar()).toContainText('3 selected')
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('combobox', { name: 'Search people' })).toBeFocused()
})

test('selecting all takes in the beads not drawn yet', async () => {
  const { page } = t
  const rows = Array.from({ length: 130 }, (_, i) => ({
    id: `ldg-row${i}`,
    title: `Row ${i}`,
    status: 'open',
    priority: 4,
    issue_type: 'task'
  }))
  rows.push({ id: 'ldg-late', title: 'Late', status: 'blocked', priority: 4, issue_type: 'task' })
  const file = join(ledger.path, 'rows.jsonl')
  writeFileSync(file, rows.map((bead) => JSON.stringify(bead)).join('\n'))
  // An import isn't seen by itself.
  ledger.bd('import', file)
  await page.getByRole('button', { name: 'Refresh' }).click()
  const more = page.getByRole('button', { name: 'Show 34 more' })
  await expect(more).toBeVisible()
  await expect(row('ldg-late')).toBeVisible()
  // A range over them takes them in as well.
  await row(model).click()
  await row('ldg-late').click({ modifiers: ['Shift'] })
  await expect(bar()).toContainText('136 selected')

  // At the end of the list, the bar coming and going doesn't move the rows under the pointer.
  const place = async (): Promise<number> => (await row('ldg-late').boundingBox())!.y
  const before = await place()
  await page.keyboard.press('Escape')
  await expect(bar()).toHaveCount(0)
  expect(await place()).toBe(before)

  await row(model).click()
  await page.keyboard.press('ControlOrMeta+a')
  await expect(bar()).toContainText('136 selected')
  await more.focus()
  await page.keyboard.press('Enter')
  await expect(chosen()).toHaveCount(136)
  await row(totals).click({ modifiers: ['ControlOrMeta'] })
  await expect(bar()).toContainText('135 selected')
})

test('on the board and in the hierarchy a click selects and a double-click opens', async () => {
  const { page } = t
  for (const layout of ['Board', 'Hierarchy']) {
    await page.getByRole('button', { name: layout, exact: true }).click()
    await row(totals).click()
    await expect(panel()).toHaveCount(0)
    await row(totals).dblclick()
    await expect(panel(totals)).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(panel()).toHaveCount(0)
    await row(totals).click()
    await page.keyboard.press('Enter')
    await expect(panel(totals)).toBeVisible()
    await page.keyboard.press('Escape')
    // One at a time here.
    await row(picker).click({ modifiers: ['ControlOrMeta'] })
    await expect(bar()).toHaveCount(0)
    await page.keyboard.press('Escape')
  }
  await page.getByRole('button', { name: 'List', exact: true }).click()
})

test('an open bead deleted elsewhere leaves nothing open', async () => {
  const { page } = t
  await row(totals).dblclick()
  await expect(panel(totals)).toBeVisible()
  ledger.bd('delete', totals, '--force')
  await page.getByRole('button', { name: 'Refresh' }).click()
  await expect(panel()).toHaveCount(0)
  await row(picker).click()
  await expect(chosen()).toHaveText([/Schedule picker/])
  await expect(panel()).toHaveCount(0)
})
