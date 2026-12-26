import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type Locator } from '@playwright/test'
import { Ledger, chooseFolder, launch, type TestApp } from './app'
import { standIn } from './standIn'

let ledger: Ledger
let bin: string
let log: string
let t: TestApp
let model: string
let form: string

test.beforeAll(async () => {
  ledger = new Ledger()
  model = ledger.add('Schedule model')
  form = ledger.add('Schedule form')
  bin = mkdtempSync(join(tmpdir(), 'untai-bd-'))
  log = join(bin, 'log').replaceAll('\\', '/')
  t = await launch({ UNTAI_BD: standIn(bin, 'noted', `echo "$1" >> '${log}'\nexec bd "$@"`) })
  await chooseFolder(t, ledger.path)
  await expect(t.page.locator(`[data-bead="${model}"]`)).toBeVisible()
})

test.afterAll(async () => {
  await t?.close()
  ledger?.remove()
  if (bin) rmSync(bin, { recursive: true, force: true })
})

// How often the app has read the beads.
const reads = (): number => readFileSync(log, 'utf8').match(/^list$/gm)?.length ?? 0

// Until it has been quiet for longer than it waits between two reads.
async function settled(): Promise<number> {
  for (let before = -1; before !== reads(); await t.page.waitForTimeout(3500)) before = reads()
  return reads()
}

// bd's own record of a write, last-touched, leaves out most of these.
test('whatever bd changes in a terminal shows by itself', async () => {
  test.setTimeout(90_000)
  const card = (id: string, column: string): Locator =>
    t.page.getByRole('region', { name: column }).locator(`[data-bead="${id}"]`)
  ledger.bd('label', 'add', model, 'backend')
  await expect(card(model, 'Open')).toContainText('backend')
  ledger.bd('close', model)
  // The board shows only what is active.
  await expect(card(model, 'Open')).toHaveCount(0)
  ledger.bd('reopen', model)
  await expect(card(model, 'Open')).toBeVisible()
  ledger.bd('defer', model)
  await expect(card(model, 'Deferred')).toBeVisible()
  ledger.bd('undefer', model)
  await expect(card(model, 'Open')).toBeVisible()

  await card(form, 'Open').dblclick()
  const panel = t.page.getByRole('complementary', { name: form })
  await expect(panel).toBeVisible()
  ledger.bd('dep', 'add', form, model)
  await expect(panel.getByRole('heading', { name: 'Waiting on' })).toBeVisible()
  ledger.bd('delete', form, '--force')
  await expect(panel).toHaveCount(0)
  await expect(card(form, 'Open')).toHaveCount(0)

  await t.page.getByRole('button', { name: 'Memories', exact: true }).click()
  ledger.bd('remember', 'Totals are in cents.', '--key=money')
  await expect(t.page.getByText('Totals are in cents.')).toBeVisible()
})

test('a run of changes is read back a few times, not once for each', async () => {
  test.setTimeout(60_000)
  await t.page.getByRole('button', { name: 'Active' }).click()
  const before = await settled()
  const started = Date.now()
  for (let i = 0; i < 10; i++) ledger.bd('label', 'add', model, `label-${i}`)
  ledger.bd('defer', model)
  const seconds = (Date.now() - started) / 1000
  const after = await settled()
  expect(after).toBeGreaterThan(before)
  expect(after - before).toBeLessThanOrEqual(2 + seconds / 3)
  // The last of them isn't left out.
  const deferred = t.page.getByRole('region', { name: 'Deferred' })
  await expect(deferred.locator(`[data-bead="${model}"]`)).toBeVisible()
})

test('reading, by the app or in a terminal, reads nothing again', async () => {
  const before = await settled()
  ledger.bd('list')
  ledger.bd('ready')
  ledger.bd('show', model)
  expect(await settled()).toBe(before)
})
