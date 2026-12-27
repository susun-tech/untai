import { expect, test, type Locator } from '@playwright/test'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Ledger, chooseFolder, launch, type TestApp } from './app'

let t: TestApp
let ledger: Ledger

test.beforeAll(async () => {
  ledger = new Ledger()
  const epic = ledger.add('Billing', '--type=epic')
  ledger.add('Zero totals', '--type=bug', '--priority=0', '--labels=api', '--due=2020-01-02')
  ledger.add('Yearly plan', `--parent=${epic}`, '--priority=1', '--labels=api,web')
  ledger.add('Add a logo', '--priority=2', '--labels=web', '--assignee=Dewi')
  t = await launch()
  await chooseFolder(t, ledger.path)
})

test.afterAll(async () => {
  await t?.close()
  ledger?.remove()
})

// A column of the board, or a group of the list.
const open = (): Locator => t.page.getByLabel('Open', { exact: true })
const cards = (): Locator => open().locator('[data-bead]')

test('beads filter by several things at once, and sort', async () => {
  const { page } = t
  const choose = async (search: string, ...names: string[]): Promise<void> => {
    await page.getByRole('button', { name: 'Filter', exact: true }).click()
    await page.keyboard.type(search)
    for (const name of names) await page.getByRole('option', { name }).click()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('listbox')).toHaveCount(0)
  }

  await expect(page.getByRole('main').getByText('3 open · 3 ready · 1 overdue')).toBeVisible()
  await expect(cards()).toHaveText([/Zero totals/, /Yearly plan/, /Add a logo/])
  await choose('label', 'web')
  await expect(cards()).toHaveText([/Yearly plan/, /Add a logo/])
  await choose('priority', 'P0 Critical', 'P1 High')
  await expect(cards()).toHaveText([/Yearly plan/])
  await expect(page.getByText('1 of 3 shown')).toBeVisible()
  await page.getByRole('button', { name: 'Remove the label filter' }).click()
  await expect(cards()).toHaveText([/Zero totals/, /Yearly plan/])
  await page.getByRole('button', { name: 'Clear', exact: true }).click()
  await expect(cards()).toHaveCount(3)

  // By keyboard alone, with a bead open, which Escape and Backspace here leave as they are.
  await cards().first().dblclick()
  await page.getByRole('button', { name: 'Filter', exact: true }).focus()
  await page.keyboard.press('Enter')
  await page.keyboard.type('overd')
  await expect(page.getByRole('option')).toHaveCount(1)
  await page.keyboard.press('Enter')
  await expect(page.getByRole('option')).toHaveAttribute('aria-selected', 'true')
  for (let i = 0; i < 6; i++) await page.keyboard.press('Backspace')
  await page.keyboard.type('nothing like it')
  await expect(page.getByText('Nothing to filter by.')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: 'Filter', exact: true })).toBeFocused()
  await expect(page.getByRole('complementary')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('complementary')).toHaveCount(0)
  await expect(cards()).toHaveText([/Zero totals/])
  await page.getByRole('button', { name: 'Clear', exact: true }).click()

  await page.getByRole('button', { name: 'Sort: Priority' }).click()
  await page.getByRole('menuitemradio', { name: 'Title' }).click()
  await expect(cards()).toHaveText([/Add a logo/, /Yearly plan/, /Zero totals/])
})

test('the breadcrumb leads back from an epic', async () => {
  const { page } = t
  const crumbs = page.getByRole('navigation', { name: 'Breadcrumb' })
  await page
    .getByRole('navigation', { name: 'Project' })
    .getByRole('button', { name: /^All epics/ })
    .click()
  await page.getByRole('row').getByRole('button', { name: 'Billing' }).click()
  await page.getByRole('button', { name: 'Show only these' }).click()
  await page.keyboard.press('Escape')
  await expect(crumbs.getByRole('heading', { name: 'Billing' })).toBeVisible()
  await expect(cards()).toHaveCount(1)
  await crumbs.getByRole('button', { name: 'All epics' }).click()
  await expect(crumbs.getByRole('heading', { name: 'All epics' })).toBeVisible()
  await crumbs.getByRole('button').first().click()
  await expect(crumbs.getByRole('heading', { name: 'Active' })).toBeVisible()
  await expect(cards()).toHaveCount(3)
})

test('the list says who wrote a bead, who has it, and when it was made and changed', async () => {
  const { page } = t
  const author = JSON.parse(ledger.bd('list', '--json', '--brief', '--readonly'))[0].created_by
  await page.getByRole('button', { name: 'List', exact: true }).click()
  for (const label of ['Author', 'Assignee', 'Created', 'Updated'])
    await expect(open().getByText(label, { exact: true })).toBeVisible()
  const row = open().locator('[data-bead]', { hasText: 'Add a logo' })
  await expect(row.getByText(author, { exact: true })).toBeVisible()
  await expect(row.getByText('Dewi', { exact: true })).toBeVisible()
  await expect(row.getByText(/^this minute$|^\d+ min\. ago$/)).toHaveCount(2)
})

test('the headings of the list sort it, in step with the Sort button', async () => {
  const { page } = t
  const heading = (name: RegExp): Locator => open().getByRole('button', { name })
  const sortedBy = (name: string): Locator => page.getByRole('button', { name: `Sort: ${name}` })

  // A bead nobody has stays below the ones somebody has, both ways.
  await heading(/^Assignee$/).click()
  await expect(cards()).toHaveText([/Add a logo/, /Zero totals/, /Yearly plan/])
  await expect(sortedBy('Assignee, A to Z')).toBeVisible()
  await heading(/^Assignee, sorted A to Z$/).click()
  await expect(cards()).toHaveText([/Add a logo/, /Zero totals/, /Yearly plan/])
  await expect(sortedBy('Assignee, Z to A')).toBeVisible()

  const yearly = cards().filter({ hasText: 'Yearly plan' })
  ledger.bd('update', (await yearly.getAttribute('data-bead'))!, '--title=Yearly plan, again')
  await expect(cards().filter({ hasText: 'again' })).toHaveCount(1)
  await heading(/^Updated$/).click()
  await expect(cards().first()).toContainText('Yearly plan')
  await expect(sortedBy('Recently updated')).toBeVisible()
  await expect(heading(/^Assignee$/)).toBeVisible()
  await heading(/^Updated, sorted newest first$/).click()
  await expect(cards().last()).toContainText('Yearly plan')
  await expect(sortedBy('Least recently updated')).toBeVisible()

  await heading(/^Created$/).click()
  await expect(sortedBy('Newest')).toBeVisible()
  await heading(/^Created, sorted newest first$/).click()
  await expect(sortedBy('Oldest')).toBeVisible()
  await expect(heading(/^Created, sorted oldest first$/)).toBeVisible()

  // The button's own menu moves the headings.
  await sortedBy('Oldest').click()
  await page.getByRole('menuitemradio', { name: 'Author, Z to A' }).click()
  await expect(heading(/^Author, sorted Z to A$/)).toBeVisible()
  await expect(heading(/^Updated$/)).toBeVisible()
})

test('a right-click on the headings says which columns to show', async () => {
  const { page } = t
  const heading = (name: RegExp): Locator =>
    open().locator('h2 ~ button').and(page.getByRole('button', { name }))
  const column = (name: string): Locator => page.getByRole('menuitemcheckbox', { name })
  const row = open().locator('[data-bead]', { hasText: 'Add a logo' })
  const author = await row.locator('[title]').nth(-4).textContent()
  await page.getByRole('heading', { name: 'Open' }).click({ button: 'right' })
  await expect(column('Author')).toHaveAttribute('aria-checked', 'true')
  await column('Author').click()
  // It stays open for the next one.
  await expect(column('Author')).toHaveAttribute('aria-checked', 'false')
  await column('Created').click()
  await page.keyboard.press('Escape')
  await expect(column('Author')).toHaveCount(0)
  await expect(heading(/./)).toHaveText(['Assignee', 'Updated'])
  await expect(row.getByText(author!, { exact: true })).toHaveCount(0)
  await expect(row.getByText('Dewi', { exact: true })).toBeVisible()
  await expect(row.getByText(/ago$|^this minute$/)).toHaveCount(1)

  // Kept, and by keyboard from a heading, down to none and back.
  await page.reload()
  await chooseFolder(t, ledger.path)
  await page.getByRole('button', { name: 'List', exact: true }).click()
  await expect(heading(/./)).toHaveText(['Assignee', 'Updated'])
  await heading(/^Assignee/).focus()
  await page.keyboard.press('Shift+F10')
  for (const name of ['Assignee', 'Updated']) {
    await page.keyboard.type(name.toLowerCase())
    await expect(column(name)).toBeFocused()
    await page.keyboard.press('Space')
  }
  await expect(heading(/./)).toHaveCount(0)
  await page.keyboard.press('Escape')
  await open().getByRole('heading').getByRole('button').focus()
  await page.keyboard.press('Shift+F10')
  await column('Created').click()
  // In a narrow list Created is the first to go, but it has the room of the others now.
  const size = (width: number): Promise<void> =>
    t.app.evaluate(
      ({ BrowserWindow }, w) => BrowserWindow.getAllWindows()[0].setContentSize(w, 800),
      width
    )
  await size(1000)
  await expect(heading(/^Created/)).toBeVisible()
  await expect(row.getByText(/ago$|^this minute$/)).toBeVisible()
  for (const name of ['Author', 'Assignee', 'Updated']) await column(name).click()
  await expect(heading(/^Created/)).toBeHidden()
  await expect(heading(/^Updated/)).toBeVisible()
  await size(1280)
  await page.keyboard.press('Escape')
  await expect(heading(/./)).toHaveText(['Author', 'Assignee', 'Created', 'Updated'])
  await expect(heading(/^Created/)).toBeVisible()
})

test('what a filter hides stays ticked, an epic that only its filter lists too', async () => {
  const { page } = t
  await page.getByRole('button', { name: 'List', exact: true }).click()
  const rows = page.locator('[data-bead]')
  const only = async (type: string): Promise<void> => {
    await page.getByRole('button', { name: 'Filter', exact: true }).click()
    await page.keyboard.type('type')
    await page.getByRole('option', { name: type }).click()
    await page.keyboard.press('Escape')
  }
  const clear = page.getByRole('button', { name: 'Clear', exact: true })
  await only('Epic')
  const epic = rows.filter({ hasText: 'Billing' })
  await epic.locator('[data-tick]').click()
  await expect(epic).toHaveAttribute('aria-checked', 'true')
  await clear.click()
  await expect(epic).toHaveCount(0)
  await rows.filter({ hasText: 'Yearly plan' }).locator('[data-tick]').click()
  await only('Epic')
  await expect(epic).toHaveAttribute('aria-checked', 'true')
  await clear.click()
  await page.keyboard.press('Escape')
})

test('sorting a list scrolled down goes back to the start of the group in view', async () => {
  const { page } = t
  const rows = Array.from({ length: 160 }, (_, i) => ({
    id: `ldg-row${i}`,
    title: `Row ${(i * 37) % 160}`,
    status: i % 2 ? 'open' : 'in_progress',
    priority: i % 5,
    issue_type: 'task'
  }))
  const file = join(ledger.path, 'rows.jsonl')
  writeFileSync(file, rows.map((row) => JSON.stringify(row)).join('\n'))
  // An import isn't seen by itself.
  ledger.bd('import', file)
  await page.getByRole('button', { name: 'Refresh' }).click()
  const started = page.getByRole('group', { name: 'In progress' })
  await expect(started.locator('[data-bead]')).toHaveCount(80)

  const fromTop = (): Promise<number> =>
    started.evaluate((group) =>
      Math.round(
        group.getBoundingClientRect().top - group.parentElement!.getBoundingClientRect().top
      )
    )
  for (const name of ['Title', 'Priority', 'Assignee, A to Z', 'Oldest']) {
    await started.evaluate((group) => {
      group.scrollIntoView()
      group.parentElement!.scrollTop += 1500
    })
    expect(await fromTop()).toBeLessThan(-1000)
    await page.getByRole('button', { name: /^Sort: / }).click()
    await page.getByRole('menuitemradio', { name, exact: true }).click()
    await expect.poll(fromTop).toBe(0)
  }
})
