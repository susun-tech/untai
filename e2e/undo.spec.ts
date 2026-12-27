import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type Locator } from '@playwright/test'
import type { Bead } from '@shared/types'
import { Ledger, chooseFolder, launch, type TestApp, showTab } from './app'
import { standIn } from './standIn'

let t: TestApp
let ledger: Ledger
let model: string
let webhook: string
let shipped: string

test.beforeAll(async () => {
  ledger = new Ledger()
  model = ledger.add('Schedule model', '--priority=2')
  webhook = ledger.add('Duplicate webhook', '--assignee=Dewi')
  shipped = ledger.add('Totals are wrong')
  ledger.bd('close', shipped, '--reason=Fixed in 1.2')
  t = await launch()
  await chooseFolder(t, ledger.path)
})

test.afterAll(async () => {
  await t?.close()
  ledger?.remove()
})

const saved = (id: string, expected: Partial<Bead>): Promise<void> =>
  expect.poll(() => ledger.get(id), { timeout: 30_000 }).toMatchObject(expected)
const card = (id: string): Locator => t.page.locator(`[data-bead="${id}"]`)
const undo = (): Locator => t.page.getByRole('button', { name: 'Undo' })
const said = (text: string): Locator => t.page.getByText(text, { exact: true }).first()

test('each change says what it did, and its notice or the keyboard takes it back', async () => {
  const { page } = t
  const panel = page.getByRole('complementary')
  const picker = panel.getByRole('button', { name: /^Assignee:/ })
  await card(webhook).dblclick()
  await picker.click()
  await page.getByRole('option', { name: 'Unassigned' }).click()
  await expect(said('Unassigned')).toBeVisible()
  await undo().click()
  await expect(said('Undone. Assigned to Dewi')).toBeVisible()
  await expect(undo()).toHaveCount(0)
  await expect(picker).toHaveText('Dewi')
  await saved(webhook, { assignee: 'Dewi' })

  // Two changes, taken back last first.
  await card(model).dblclick()
  await panel.getByRole('combobox', { name: 'Priority' }).click()
  await page.getByRole('option', { name: 'P0 Critical' }).click()
  await expect(said('Priority set to P0 Critical')).toBeVisible()
  await card(model).focus()
  await page.keyboard.press('Shift+ArrowRight')
  await expect(said('Moved to In progress')).toBeVisible()
  await saved(model, { status: 'in_progress', priority: 0 })

  // In a text field it takes back the typing instead.
  await showTab(page, 'Comments')
  const comment = panel.getByLabel('Add a comment')
  await comment.pressSequentially('hi')
  await page.keyboard.press('ControlOrMeta+z')
  await expect(page.getByRole('region', { name: 'In progress' }).locator(card(model))).toBeVisible()
  await comment.fill('')

  await card(model).focus()
  await page.keyboard.press('ControlOrMeta+z')
  await expect(page.getByRole('region', { name: 'Open' }).locator(card(model))).toBeVisible()
  await expect(said('Undone. Moved to Open')).toBeVisible()
  await saved(model, { status: 'open', priority: 0 })
  await page.keyboard.press('ControlOrMeta+z')
  await expect(said('Undone. Priority set to P2 Medium')).toBeVisible()
  await saved(model, { status: 'open', priority: 2 })
})

test('undoing a reopened bead closes it again for the reason it had', async () => {
  const { page } = t
  await page.getByRole('button', { name: /^All beads/ }).click()
  await card(shipped).focus()
  await page.keyboard.press('Shift+ArrowLeft')
  await expect(said('Moved to Deferred').or(said('Moved to Blocked'))).toBeVisible()
  await undo().click()
  await expect(said('Undone. Moved to Closed')).toBeVisible()
  await saved(shipped, { status: 'closed', close_reason: 'Fixed in 1.2' })
})

test('an undo does not overwrite what someone else changed since', async () => {
  const { page } = t
  await card(model).focus()
  await page.keyboard.press('Shift+ArrowRight')
  await saved(model, { status: 'in_progress' })
  await expect(said('Moved to In progress')).toBeVisible()
  ledger.bd('update', model, '--status=blocked')
  await expect(page.getByRole('region', { name: 'Blocked' }).locator(card(model))).toBeVisible()
  await card(model).focus()
  await page.keyboard.press('ControlOrMeta+z')
  await expect(said('It has changed again since.')).toBeVisible()
  await expect(undo()).toHaveCount(0)
  expect(ledger.get(model).status).toBe('blocked')
})

test('after a change that failed, undo takes back the one before it', async () => {
  const bin = mkdtempSync(join(tmpdir(), 'untai-bd-'))
  // Refuses one title, and is slow to read everything back after that.
  const failed = join(bin, 'failed').replaceAll('\\', '/')
  const refuses = `case "$1 $*" in update*Third*) touch '${failed}'; echo "disk full" >&2; exit 1;; esac`
  const slow = `if [ "$1" = list ] && [ -e '${failed}' ]; then sleep 3; fi`
  const bead = ledger.add('First name')
  const other = await launch({
    UNTAI_BD: standIn(bin, 'refusing', `${refuses}\n${slow}\nexec bd "$@"`)
  })
  try {
    const { page } = other
    await chooseFolder(other, ledger.path)
    await page.locator(`[data-bead="${bead}"]`).dblclick()
    const panel = page.getByRole('complementary', { name: bead })
    const rename = async (title: string): Promise<void> => {
      await panel.getByRole('button', { name: 'Edit title' }).click()
      await panel.getByRole('textbox', { name: 'Title' }).fill(title)
      await page.keyboard.press('Enter')
    }
    await rename('Second name')
    await saved(bead, { title: 'Second name' })
    await rename('Third name')
    await expect(page.getByText('disk full').first()).toBeVisible()
    const card = page.locator(`[data-bead="${bead}"]`)
    await expect(card).toContainText('Second name', { timeout: 1500 })
    // The third is back in its field, to be tried again.
    await page.keyboard.press('Escape')
    await expect(panel.getByRole('heading', { name: 'Second name' })).toBeVisible({ timeout: 1500 })
    await page.keyboard.press('ControlOrMeta+z')
    await saved(bead, { title: 'First name' })
  } finally {
    await other.close()
    rmSync(bin, { recursive: true, force: true })
  }
})
