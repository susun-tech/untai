import { expect, test, type Locator } from '@playwright/test'
import { Ledger, chooseFolder, launch, type TestApp, showTab } from './app'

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
  ledger?.remove()
})

const column = (name: string): Locator => t.page.getByRole('region', { name, exact: true })
const card = (id: string): Locator => t.page.locator(`[data-bead="${id}"]:not([data-lifted])`)

test('a change made in a terminal shows up by itself', async () => {
  ledger.bd('update', model, '--title=Schedule model and migration')
  await expect(card(model)).toContainText('Schedule model and migration')
})

test('an open bead says when it was created, and when it was started once it has been', async () => {
  const year = new Date().getFullYear()
  const dates = t.page.getByRole('complementary').locator('dl')
  await card(picker).dblclick()
  await expect(dates).toHaveText(new RegExp(`^Created.*${year} by .+Updated.*${year}$`))
  await expect(dates).not.toContainText('Started')
  ledger.bd('update', picker, '--status=in_progress')
  await expect(dates).toHaveText(new RegExp(`^Created.*Started.*${year}Updated.*${year}$`))
  // Going back to open doesn't take away when it was first started.
  ledger.bd('update', picker, '--status=open')
  await expect(t.page.getByRole('combobox', { name: 'Status' })).toContainText('Open')
  await expect(dates).toContainText('Started')
  await t.page.getByRole('button', { name: 'Close', exact: true }).click()
})

test('an epic shows only what is inside it', async () => {
  await t.page
    .getByRole('navigation', { name: 'Project' })
    .getByRole('button', { name: /^All epics/ })
    .click()
  await t.page.getByRole('row').getByRole('button', { name: 'Recurring invoices' }).click()
  await t.page.getByRole('button', { name: 'Show only these' }).click()
  await t.page.keyboard.press('Escape')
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

  await made.dblclick()
  const panel = t.page.getByRole('complementary')
  await expect(panel.getByRole('listitem')).toHaveCount(2)
  await showTab(t.page, 'Comments')
  await panel.getByLabel('Add a comment').fill('--seen it too')
  await panel.getByRole('button', { name: 'Comment' }).click()
  await expect(panel.getByRole('article')).toContainText('seen it too')
  expect(ledger.get(id).comments?.[0].text.trim()).toBe('--seen it too')
  await t.page.keyboard.press('Escape')
})

test('Search names the key it has on this system', async () => {
  await t.page.getByRole('button', { name: 'Search' }).hover()
  const key = process.platform === 'darwin' ? '⌘K' : 'Ctrl+K'
  await expect(t.page.getByRole('tooltip')).toContainText(key)
})

test('the palette finds a bead and opens it', async () => {
  await t.page.keyboard.press('ControlOrMeta+k')
  await t.page.getByRole('combobox', { name: 'Find a bead' }).fill('dewi webhook')
  await t.page.keyboard.press('Enter')
  await expect(t.page.getByRole('complementary', { name: webhook })).toBeVisible()
})

test('a click on empty space closes the open bead, and keeps a comment being written', async () => {
  const panel = t.page.getByRole('complementary')
  await showTab(t.page, 'Comments')
  await panel.getByLabel('Add a comment').fill('half a thought')
  const empty = (await column('In progress').boundingBox())!
  await t.page.mouse.click(empty.x + 60, empty.y + 500)
  await expect(panel).toHaveCount(0)
  await card(webhook).dblclick()
  // It opens on the comments, since one is being written.
  await expect(panel.getByLabel('Add a comment')).toHaveValue('half a thought')
  // Another card opens in its place.
  await card(model).click()
  await expect(t.page.getByRole('complementary', { name: model })).toBeVisible()
})

test('an open bead sits beside its card, and expands and shrinks', async () => {
  const box = async (of: Locator): Promise<{ x: number; width: number }> =>
    (await of.boundingBox())!
  await t.page.keyboard.press('Escape')
  ledger.bd('close', webhook)
  await t.page.getByRole('button', { name: /^All beads/ }).click()
  const closed = column('Closed').locator(`[data-bead="${webhook}"]`)
  await closed.dblclick()
  const panel = t.page.getByRole('complementary', { name: webhook })
  await expect(panel).toBeVisible()
  const beside = await box(closed)
  const side = await box(panel)
  expect(beside.x + beside.width).toBeLessThanOrEqual(side.x)
  // No column is cut off at the panel's edge.
  await expect
    .poll(async () => {
      const columns = await t.page.locator('[data-drop]').all()
      const boxes = await Promise.all(columns.map(box))
      return boxes.filter((b) => b.x < side.x - 1 && b.x + b.width > side.x + 1).length
    })
    .toBe(0)

  await panel.getByRole('button', { name: 'Expand' }).click()
  const nav = await box(t.page.getByRole('navigation', { name: 'Project' }))
  expect((await box(panel)).x).toBeCloseTo(nav.x + nav.width, 0)
  // Escape goes back a step at a time.
  await t.page.keyboard.press('Escape')
  expect((await box(panel)).x).toBeCloseTo(side.x, 0)
  await t.page.keyboard.press('Escape')
  await expect(panel).toHaveCount(0)
  await card(model).dblclick()
})

test('the hierarchy nests beads, folds, and opens one by mouse or keyboard', async () => {
  await t.page.getByRole('button', { name: 'Hierarchy' }).click()
  const row = (name: string): Locator => t.page.getByRole('treeitem', { name })
  await expect(row('Recurring invoices').getByRole('treeitem')).toHaveCount(2)
  await row('Recurring invoices').first().press('ArrowLeft')
  await expect(row('Schedule picker')).toHaveCount(0)
  await t.page.keyboard.press('ArrowRight')
  await expect(row('Schedule picker')).toBeVisible()
  await expect(t.page.getByRole('complementary', { name: model })).toBeVisible()

  await card(picker).dblclick()
  await expect(t.page.getByRole('complementary', { name: picker })).toBeVisible()
  // The open panel follows the arrows, and once it is closed they only select.
  await t.page.keyboard.press('ArrowUp')
  await expect(t.page.getByRole('complementary', { name: model })).toBeVisible()
  await t.page.keyboard.press('Escape')
  await t.page.keyboard.press('ArrowDown')
  await expect(row('Schedule picker')).toHaveAttribute('aria-selected', 'true')
  // A letter finds a row without selecting it.
  await t.page.keyboard.press(model.replace('ldg-', '')[0])
  await expect(row('Schedule picker')).toHaveAttribute('aria-selected', 'true')
  await card(picker).click()
  await expect(t.page.getByRole('complementary')).toHaveCount(0)
  await t.page.keyboard.press('Enter')
  await expect(t.page.getByRole('complementary', { name: picker })).toBeVisible()

  // A match keeps its parent, to show where it belongs.
  await t.page.getByRole('searchbox').fill('picker')
  await expect(t.page.getByRole('treeitem')).toHaveCount(2)
  await t.page.getByRole('searchbox').fill('')
})
