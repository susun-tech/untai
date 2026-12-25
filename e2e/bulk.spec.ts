import { expect, test, type Locator } from '@playwright/test'
import type { Bead } from '@shared/types'
import { Ledger, chooseFolder, launch, type TestApp } from './app'

let t: TestApp
let ledger: Ledger
let billing: string
let model: string
let picker: string
let webhook: string

// bd takes a while to start, and each step here starts it a few times.
test.describe.configure({ timeout: 120_000 })

test.beforeAll(async () => {
  ledger = new Ledger()
  billing = ledger.add('Billing', '--type=epic')
  // Sorted by priority, they are listed in this order.
  model = ledger.add('Schedule model', '--priority=0', '--assignee=Dewi', '--labels=api')
  picker = ledger.add('Schedule picker', '--priority=1')
  webhook = ledger.add('Duplicate webhook', '--priority=2', '--assignee=Ana', '--labels=api')
  ledger.add('Totals are wrong', '--priority=3')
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

const slow = { timeout: 30_000 }
const row = (id: string): Locator => t.page.locator(`[data-bead="${id}"]`)
const bar = (): Locator => t.page.getByRole('toolbar', { name: 'Change the selected beads' })
const inBar = (name: string): Locator => bar().getByRole('button', { name })
const said = (text: string | RegExp): Locator => t.page.getByText(text, { exact: true }).first()
const undo = (): Locator => t.page.getByRole('button', { name: 'Undo' })
// One read for them all: bd takes a while to start.
const saved = (expected: Record<string, Partial<Bead>>): Promise<void> =>
  expect
    .poll(() => {
      const all = JSON.parse(ledger.bd('list', '--all', '--json', '--readonly')) as Bead[]
      // bd leaves out what is empty.
      const whole = all.map((bead) => ({
        ...bead,
        assignee: bead.assignee ?? '',
        labels: bead.labels ?? []
      }))
      return Object.fromEntries(whole.map((bead) => [bead.id, bead]))
    }, slow)
    .toMatchObject(expected)
const allThree = (expected: Partial<Bead>): Promise<void> =>
  saved({ [model]: expected, [picker]: expected, [webhook]: expected })

const selectThree = async (): Promise<void> => {
  await row(model).click()
  await row(webhook).click({ modifiers: ['Shift'] })
  await expect(bar()).toContainText('3 selected')
}

test('several are assigned at once, and one undo gives each back to who had it', async () => {
  const { page } = t
  await selectThree()
  await inBar('Assign').click()
  await page.getByRole('option', { name: /^Dewi/ }).click()
  await expect(said('Assigned to Dewi')).toBeVisible(slow)
  // One had it already.
  await expect(said('2 beads')).toBeVisible()
  await expect(bar()).toContainText('3 selected')
  await undo().click()
  await expect(said('Undone. Assignee put back')).toBeVisible(slow)
  await saved({
    [webhook]: { assignee: 'Ana' },
    [picker]: { assignee: '' },
    [model]: { assignee: 'Dewi' }
  })
})

test('a right-click assigns them too', async () => {
  const { page } = t
  const person = page.getByRole('menuitemradio')
  await selectThree()
  await row(picker).click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Assign 3 beads to' }).hover()
  await expect(person.first()).toHaveText('Unassigned')
  // They have different people, so none is ticked.
  await expect(person.and(page.locator('[aria-checked="true"]'))).toHaveCount(0)
  await person.filter({ hasText: 'Ana' }).click()
  await expect(person).toHaveCount(0)
  await expect(said('Assigned to Ana')).toBeVisible(slow)
  await expect(bar()).toContainText('3 selected')
  await allThree({ assignee: 'Ana' })

  // By keyboard, for the one that has the focus.
  await page.keyboard.press('Escape')
  await row(webhook).click()
  await page.keyboard.press('Shift+F10')
  await page.keyboard.type('assign')
  await page.keyboard.press('ArrowRight')
  await expect(person.filter({ hasText: 'Ana' })).toHaveAttribute('aria-checked', 'true')
  await expect(person.first()).toBeFocused()
  await page.keyboard.type('ana')
  await expect(person.filter({ hasText: 'Ana' })).toBeFocused()
  await page.keyboard.press('Home')
  await page.keyboard.press('Enter')
  await expect(person).toHaveCount(0)
  await expect(row(webhook)).toBeFocused()
  await saved({ [webhook]: { assignee: '' }, [picker]: { assignee: 'Ana' } })

  await page.keyboard.press('ControlOrMeta+z')
  await expect(said('Undone. Assigned to Ana')).toBeVisible(slow)
  await page.keyboard.press('ControlOrMeta+z')
  await saved({
    [webhook]: { assignee: 'Ana' },
    [picker]: { assignee: '' },
    [model]: { assignee: 'Dewi' }
  })
})

test('what a filter hides is left alone', async () => {
  const { page } = t
  await selectThree()
  await page.getByRole('searchbox').fill('schedule')
  await expect(bar()).toContainText('2 selected')
  await inBar('Status').click()
  await page.getByRole('menuitem', { name: 'Blocked' }).click()
  await saved({
    [model]: { status: 'blocked' },
    [picker]: { status: 'blocked' },
    [webhook]: { status: 'open' }
  })
  await page.getByRole('searchbox').fill('')
  await page.keyboard.press('Escape')
  await row(model).focus()
  await page.keyboard.press('ControlOrMeta+z')
  await allThree({ status: 'open' })
})

test('priority and labels change together', async () => {
  const { page } = t
  await selectThree()

  await inBar('Priority').click()
  await page.getByRole('menuitem', { name: 'P4 Backlog' }).click()
  await allThree({ priority: 4 })
  await expect(bar()).toContainText('3 selected')
  await page.keyboard.press('ControlOrMeta+z')
  await saved({ [model]: { priority: 0 }, [picker]: { priority: 1 }, [webhook]: { priority: 2 } })

  // On two of the three, so choosing it puts it on the third, and then takes it off them all.
  await inBar('Labels').click()
  const api = page.getByRole('option', { name: /^api/ })
  await expect(api).toContainText('on 2 of 3')
  await expect(api).toHaveAttribute('aria-selected', 'false')
  await api.click()
  await expect(api).toHaveAttribute('aria-selected', 'true')
  await allThree({ labels: ['api'] })
  await api.click()
  await allThree({ labels: [] })
  await page.keyboard.press('Escape')
  await expect(inBar('Labels')).toBeFocused()
})

test('epic and status change together, and ids are copied', async () => {
  const { page } = t
  await selectThree()
  await inBar('Epic').click()
  await page.getByRole('option', { name: /^Billing/ }).click()
  await expect(said('Put in “Billing”')).toBeVisible(slow)
  await allThree({ parent: billing })

  // Closing goes one at a time.
  await inBar('Status').click()
  await expect(page.getByRole('menuitem')).toHaveText(['In progress', 'Blocked', 'Deferred'])
  await page.getByRole('menuitem', { name: 'Deferred' }).click()
  await allThree({ status: 'deferred' })
  await expect(bar()).toContainText('3 selected')
  await page.keyboard.press('ControlOrMeta+z')
  await allThree({ status: 'open' })

  // The computer's own clipboard is left alone.
  await page.evaluate(() => {
    navigator.clipboard.writeText = async (text) => void (document.body.dataset.copied = text)
  })
  await inBar('Copy ids').click()
  await expect(said('Copied 3 ids')).toBeVisible()
  await expect(page.locator('body')).toHaveAttribute(
    'data-copied',
    [model, picker, webhook].join(' ')
  )
})
