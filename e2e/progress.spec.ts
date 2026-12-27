import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Locator } from '@playwright/test'
import { Ledger, chooseFolder, launch, type TestApp } from './app'

let t: TestApp
let ledger: Ledger

const daysAgo = (days: number): string => {
  const at = new Date()
  at.setDate(at.getDate() - days)
  at.setHours(12, 0, 0, 0)
  return at.toISOString()
}

// bd keeps the dates of what it imports, so an epic can have a past.
function fill(): void {
  const inside = [
    { created: 9, started: 8, closed: 6, assignee: 'Aisyah', labels: ['web', 'api'] },
    { created: 9, started: 7, closed: 3, assignee: 'Aisyah', labels: ['web'] },
    { created: 5, started: 4, assignee: 'Kumar', labels: ['web'] },
    { created: 5 }
  ]
  const rows = [
    { id: 'ldg-e', title: 'Shop', issue_type: 'epic', status: 'open', created_at: daysAgo(10) },
    { id: 'ldg-f', title: 'Nothing in it', issue_type: 'epic', status: 'open' },
    ...inside.map(({ created, started, closed, ...rest }, i) => ({
      id: `ldg-e.${i + 1}`,
      title: `Bead ${i + 1}`,
      issue_type: 'task',
      status: closed ? 'closed' : started ? 'in_progress' : 'open',
      created_at: daysAgo(created),
      ...(started && { started_at: daysAgo(started) }),
      ...(closed && { closed_at: daysAgo(closed) }),
      dependencies: [{ issue_id: `ldg-e.${i + 1}`, depends_on_id: 'ldg-e', type: 'parent-child' }],
      ...rest
    }))
  ]
  const file = join(ledger.path, 'rows.jsonl')
  writeFileSync(file, rows.map((row) => JSON.stringify(row)).join('\n'))
  ledger.bd('import', file)
}

async function openEpic(title: string): Promise<Locator> {
  const { page } = t
  await page
    .getByRole('navigation', { name: 'Project' })
    .getByRole('button', { name: /^All epics/ })
    .click()
  await page.getByRole('main').locator('tbody').getByRole('button', { name: title }).click()
  await page.getByRole('button', { name: 'About this epic' }).click()
  return page.getByRole('complementary')
}

test.beforeAll(async () => {
  ledger = new Ledger()
  fill()
  t = await launch()
  await chooseFolder(t, ledger.path)
})

test.afterAll(async () => {
  await t?.close()
  ledger?.remove()
})

test('an epic shows how it came along, and what there was on an earlier day', async () => {
  const { page } = t
  const panel = await openEpic('Shop')
  const figures = panel.locator('dl').filter({ hasText: 'Total' }).locator('dd')
  const chart = panel.getByRole('slider', { name: 'Progress over time' })
  await expect(figures).toHaveText(['4', '1', '2'])

  // Ten days, from nine days ago to today: this points at the fourth.
  const box = (await chart.locator('..').boundingBox())!
  await page.mouse.move(box.x + box.width * 0.4, box.y + 40)
  await expect(figures).toHaveText(['2', '1', '1'])
  await expect(panel.getByText('1 closed', { exact: true })).toBeVisible()
  await page.mouse.move(box.x + box.width * 0.5, box.y + 40)
  await expect(figures).toHaveText(['4', '1', '1'])
  await expect(panel.getByText('0 closed', { exact: true })).toBeVisible()
  await page.mouse.move(5, 300)
  await expect(figures).toHaveText(['4', '1', '2'])

  await chart.focus()
  await page.keyboard.press('Home')
  await expect(figures).toHaveText(['2', '0', '0'])
  await page.keyboard.press('ArrowRight')
  await expect(figures).toHaveText(['2', '1', '0'])
  await expect(chart).toHaveAttribute('aria-valuetext', /: 2 in total, 1 started, 0 closed/)
  await page.keyboard.press('Tab')
  await expect(figures).toHaveText(['4', '1', '2'])
})

test('it says how far along each person and label is, and follows a change', async () => {
  const { page } = t
  const panel = await openEpic('Shop')
  const rows = panel.getByRole('tabpanel').getByRole('listitem')
  await expect(rows).toHaveText([/Aisyah.*100% of 2/, /Kumar.*0% of 1/, /No assignee.*0% of 1/])
  await panel.getByRole('tab', { name: 'Labels' }).click()
  await expect(rows).toHaveText([/web.*66% of 3/, /api.*100% of 1/, /No label.*0% of 1/])

  ledger.bd('close', 'ldg-e.3', '--force')
  await expect(rows.first()).toHaveText(/web.*100% of 3/)
  await expect(panel.locator('dl').filter({ hasText: 'Total' }).locator('dd')).toHaveText([
    '4',
    '0',
    '3'
  ])

  await panel.getByRole('button', { name: 'Progress' }).click()
  await expect(rows).toHaveCount(0)
  await page.reload()
  await chooseFolder(t, ledger.path)
  await openEpic('Shop')
  await expect(panel.getByRole('button', { name: 'Progress' })).toBeVisible()
  const by = panel.getByRole('tablist', { name: 'Progress by' })
  await expect(by).toHaveCount(0)
  await panel.getByRole('button', { name: 'Progress' }).click()
  await expect(by.getByRole('tab')).toHaveCount(2)
})

test('an epic with nothing in it has no chart', async () => {
  const panel = await openEpic('Nothing in it')
  await expect(panel.getByText('Created')).toBeVisible()
  await expect(panel.getByRole('button', { name: 'Progress' })).toHaveCount(0)
})
