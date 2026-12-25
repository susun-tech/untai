import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Locator } from '@playwright/test'
import type { Bead } from '@shared/types'
import { Ledger, chooseFolder, launch, type TestApp } from './app'

let t: TestApp
let ledger: Ledger

// bd takes a while to start, and each step here starts it a few times.
test.describe.configure({ timeout: 120_000 })

test.beforeAll(async () => {
  ledger = new Ledger()
  const closed = (reason: string): object => ({
    status: 'closed',
    close_reason: reason,
    closed_at: '2026-12-02T00:00:00Z'
  })
  const held = { status: 'in_progress', assignee: 'Dewi', priority: 4 }
  const rows: [string, object][] = [
    ['one', { priority: 0 }],
    ['two', { priority: 1 }],
    ['three', { priority: 2, assignee: 'Ana' }],
    ['started', { status: 'in_progress', priority: 0 }],
    ...['held-a', 'held-b', 'held-c', 'held-d'].map((id): [string, object] => [id, held]),
    ['base', closed('Built')],
    [
      'roof',
      {
        ...closed('On top of it'),
        // Newer, so bd lists it before the one that blocks it.
        created_at: '2026-12-01T12:00:00Z',
        dependencies: [{ issue_id: 'ldg-roof', depends_on_id: 'ldg-base', type: 'blocks' }]
      }
    ],
    ['fence', closed('Put up')]
  ]
  const lines = rows.map(([id, more]) =>
    JSON.stringify({
      id: `ldg-${id}`,
      title: `The ${id}`,
      issue_type: 'task',
      status: 'open',
      priority: 2,
      created_at: '2026-12-01T00:00:00Z',
      ...more
    })
  )
  const file = join(ledger.path, 'rows.jsonl')
  writeFileSync(file, lines.join('\n'))
  ledger.bd('import', file)
  t = await launch()
  await chooseFolder(t, ledger.path)
  await t.page.getByRole('button', { name: /^All beads/ }).click()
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
const row = (id: string): Locator => t.page.locator(`[data-bead="ldg-${id}"]`)
const bar = (): Locator => t.page.getByRole('toolbar', { name: 'Change the selected beads' })
const inBar = (name: string): Locator => bar().getByRole('button', { name, exact: true })
const notices = (): Locator => t.page.getByRole('region', { name: 'Notifications' })
const said = (text: string): Locator => notices().getByText(text, { exact: true })
const undo = (): Promise<void> => t.page.keyboard.press('ControlOrMeta+z')

const select = async (first: string, ...others: string[]): Promise<void> => {
  await row(first).click()
  for (const id of others) await row(id).click({ modifiers: ['ControlOrMeta'] })
  await expect(bar()).toContainText(`${others.length + 1} selected`)
}
const assign = async (name: string): Promise<void> => {
  await inBar('Assign').click()
  await t.page.getByRole('option', { name: new RegExp(`^${name}`) }).click()
}
const choose = async (menu: string, item: string): Promise<void> => {
  await inBar(menu).click()
  await t.page.getByRole('menuitem', { name: item }).click()
}

const now = (): Record<string, Bead> => {
  const all = JSON.parse(ledger.bd('list', '--all', '--json', '--readonly')) as Bead[]
  // bd leaves out what is empty.
  return Object.fromEntries(
    all.map((bead) => [bead.id.replace('ldg-', ''), { ...bead, assignee: bead.assignee ?? '' }])
  )
}
const saved = (expected: Record<string, Partial<Bead>>): Promise<void> =>
  expect.poll(now, slow).toMatchObject(expected)

test('one that bd refuses is named, and the rest still change', async () => {
  await select('two', 'held-a')
  await assign('Ana')
  await expect(said('Couldn’t change ldg-held-a')).toBeVisible(slow)
  await expect(notices().getByText(/held by "Dewi"/)).toBeVisible()
  await expect(notices().getByText('"schema_version"')).toHaveCount(0)
  await expect(said('The two')).toBeVisible()
  await undo()
  // Only the one that changed is put back.
  await expect(said('Undone. Unassigned')).toBeVisible(slow)
  await expect(notices().getByText(/^Couldn’t undo/)).toHaveCount(0)
  await saved({ two: { assignee: '' }, 'held-a': { assignee: 'Dewi' } })
  await expect(row('held-a')).toContainText('Dewi')
})

test('every one that bd refuses is named', async () => {
  const held = ['held-a', 'held-b', 'held-c', 'held-d']
  await select('held-a', 'held-b', 'held-c', 'held-d')
  await assign('Ana')
  await expect(said('Couldn’t change 4 beads')).toBeVisible(slow)
  const why = notices().getByText(/cannot reassign it: held by "Dewi"/)
  for (const id of held) await expect(why).toContainText(`ldg-${id}`)
  await expect(why).toHaveText(/^ldg-held-a, /)
  await expect(notices().getByRole('button', { name: 'Undo' })).toHaveCount(0)
})

test('an undo to different values is saved whole, before a newer change', async () => {
  await select('one', 'two', 'three')
  await choose('Priority', 'P4 Backlog')
  await expect(said('Priority set to P4 Backlog')).toBeVisible(slow)
  await undo()
  await choose('Priority', 'P3 Low')
  await expect(said('Priority set to P3 Low')).toBeVisible(slow)
  const low = { priority: 3 }
  await saved({ one: low, two: low, three: low })
  await undo()
  await expect(said('Undone. Priority put back')).toBeVisible(slow)
  await saved({ one: { priority: 0 }, two: { priority: 1 }, three: { priority: 2 } })
  // Nothing else was still on its way.
  expect(now()).toMatchObject({
    one: { priority: 0 },
    two: { priority: 1 },
    three: { priority: 2 }
  })
})

test('the focus goes to the rows left when the changed ones leave the view', async () => {
  const { page } = t
  await page.getByRole('button', { name: /^Ready to start/ }).click()
  await select('two', 'three')
  await choose('Status', 'In progress')
  await expect(row('two')).toHaveCount(0)
  await expect(page.locator('[data-bead]:focus')).toHaveCount(1)
  await undo()
  await expect(row('two')).toBeVisible()
  await saved({ two: { status: 'open' }, three: { status: 'open' } })
  await page.getByRole('button', { name: /^All beads/ }).click()
})

test('undoing an assignment takes back a bead in progress too', async () => {
  await select('one', 'started')
  await assign('Dewi')
  await expect(said('Assigned to Dewi')).toBeVisible(slow)
  await saved({ one: { assignee: 'Dewi' }, started: { assignee: 'Dewi' } })
  await undo()
  await expect(said('Undone. Unassigned')).toBeVisible(slow)
  await saved({ one: { assignee: '' }, started: { assignee: '' } })
  await expect(notices().getByText(/^Couldn’t/)).toHaveCount(0)
})

test('undoing a reopening closes one that another of them blocks', async () => {
  await select('base', 'roof')
  await choose('Status', 'Open')
  await expect(said('Moved to Open')).toBeVisible(slow)
  await undo()
  await expect(said('Undone. Status put back')).toBeVisible(slow)
  await saved({
    base: { status: 'closed', close_reason: 'Built' },
    roof: { status: 'closed', close_reason: 'On top of it' }
  })
  await expect(notices().getByText(/^Couldn’t/)).toHaveCount(0)
})

test('an undo that bd refuses in part says what was put back, and what was not', async () => {
  await select('roof', 'fence')
  await choose('Status', 'Open')
  await expect(said('Moved to Open')).toBeVisible(slow)
  ledger.bd('update', 'ldg-base', '--status=open')
  await expect(t.page.getByRole('group', { name: 'Open' }).locator(row('base'))).toBeVisible(slow)
  await undo()
  await expect(said('Couldn’t undo the change to ldg-roof')).toBeVisible(slow)
  await expect(said('The fence')).toBeVisible()
  // Still there once everything is read back.
  await expect(t.page.getByRole('group', { name: 'Open' }).locator(row('roof'))).toBeVisible(slow)
  await expect(said('The fence')).toBeVisible()
  await saved({ fence: { status: 'closed', close_reason: 'Put up' }, roof: { status: 'open' } })
})
