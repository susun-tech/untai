import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type Locator } from '@playwright/test'
import { Ledger, chooseFolder, launch, type TestApp, showTab } from './app'
import { standIn } from './standIn'

let t: TestApp
let ledger: Ledger
let bead: string
let other: string

const filler = Array.from({ length: 40 }, (_, i) => `Paragraph ${i} of no interest.`).join('\n\n')
const description = `The **Wilson** interval on the
[blended](https://example.com) point.

Ends here with Wilson

interval starts the next one.

\`\`\`
${'x'.repeat(400)} far = right(a+b)
\`\`\`

${filler}`

test.beforeAll(async () => {
  ledger = new Ledger()
  bead = ledger.add('Retention estimate', '--priority=0', `--description=${description}`)
  ledger.bd('comment', bead, 'DECISION: build the wilson INTERVAL on the blend.')
  other = ledger.add('Another bead', '--priority=1')
  t = await launch()
  await chooseFolder(t, ledger.path)
  await t.page.getByRole('button', { name: 'List', exact: true }).click()
})

test.afterAll(async () => {
  await t?.close()
  ledger?.remove()
})

const row = (id: string): Locator => t.page.locator(`[data-bead="${id}"]`)
const panel = (id?: string): Locator => t.page.getByRole('complementary', { name: id })
const field = (): Locator => panel().getByRole('textbox', { name: 'Find in this bead' })
const count = (): Locator => panel().getByRole('search').getByRole('status')
const marked = (name = 'found'): Promise<string[]> =>
  t.page.evaluate(
    (key) =>
      [...(CSS.highlights.get(key) ?? [])].map((marked) => {
        const range = new Range()
        range.setStart(marked.startContainer, marked.startOffset)
        range.setEnd(marked.endContainer, marked.endOffset)
        return range.toString()
      }),
    name
  )
// Whether the one it is at can be seen in the panel.
const inSight = (): Promise<boolean> =>
  t.page.evaluate(() => {
    const [marked] = CSS.highlights.get('found-current')!
    const range = new Range()
    range.setStart(marked.startContainer, marked.startOffset)
    range.setEnd(marked.endContainer, marked.endOffset)
    const { left, right, top, bottom } = range.getBoundingClientRect()
    const hit = document.elementFromPoint((left + right) / 2, (top + bottom) / 2)
    return hit?.closest('aside') !== null && hit!.contains(marked.startContainer)
  })

test('⌘F finds a phrase in the open bead, wherever it is in there', async () => {
  const { page } = t
  // With none open there is nothing to look in.
  await page.keyboard.press('ControlOrMeta+f')
  await expect(page.getByRole('search')).toHaveCount(0)

  await row(bead).dblclick()
  await expect(panel(bead).getByText('DECISION')).toBeAttached()
  await page.keyboard.press('ControlOrMeta+f')
  await expect(field()).toBeFocused()
  await expect(count()).toBeEmpty()

  // Across bold and a line break, in any case, but not from one paragraph to the next.
  await page.keyboard.type('wilson interval')
  await expect(count()).toHaveText('1 of 2')
  expect(await marked()).toEqual(['Wilson interval', 'wilson INTERVAL'])
  expect(await marked('found-current')).toEqual(['Wilson interval'])
  await page.keyboard.press('Enter')
  await expect(count()).toHaveText('2 of 2')
  expect(await marked('found-current')).toEqual(['wilson INTERVAL'])
  expect(await inSight()).toBe(true)
  await page.keyboard.press('Enter')
  await expect(count()).toHaveText('1 of 2')
  expect(await inSight()).toBe(true)
  await page.keyboard.press('Shift+Enter')
  await expect(count()).toHaveText('2 of 2')

  await field().fill('on the blended point')
  await expect(count()).toHaveText('1 of 1')
  expect((await marked())[0].replace(/\s+/g, ' ')).toBe('on the blended point')

  // What means something in a pattern is only itself, and a long line of code scrolls to it.
  await field().fill('right(a+b)')
  await expect(count()).toHaveText('1 of 1')
  expect(await inSight()).toBe(true)
  await field().fill('.*')
  await expect(count()).toHaveText('Not found')
  await expect(panel().getByRole('button', { name: 'Next' })).toBeDisabled()
  await field().fill('   ')
  await expect(count()).toBeEmpty()

  // The title counts, and the text of what isn't shown doesn't.
  await field().fill('retention')
  await expect(count()).toHaveText('1 of 1')
})

test('the find bar opens from its button, and Escape closes it before the bead', async () => {
  const { page } = t
  await panel().getByRole('button', { name: 'Stop finding' }).click()
  await expect(field()).toHaveCount(0)
  expect(await marked()).toEqual([])

  await row(bead).click()
  await page.keyboard.press('ControlOrMeta+f')
  await page.keyboard.type('paragraph')
  await expect(count()).toHaveText('1 of 40')
  // Again picks out what is there, to type over.
  await page.keyboard.press('ControlOrMeta+f')
  await page.keyboard.type('paragraph 3')
  await expect(count()).toHaveText('1 of 11')
  await panel().getByRole('button', { name: 'Previous' }).click()
  await expect(count()).toHaveText('11 of 11')
  await page.keyboard.press('ControlOrMeta+g')
  await expect(count()).toHaveText('1 of 11')
  await page.keyboard.press('ControlOrMeta+Shift+g')
  await expect(count()).toHaveText('11 of 11')

  await field().focus()
  await page.keyboard.press('Escape')
  await expect(field()).toHaveCount(0)
  await expect(panel(bead)).toBeVisible()
  // Back where it was, for the arrows.
  await expect(row(bead)).toBeFocused()
  expect(await marked()).toEqual([])

  // The same with the bead over the whole window.
  await page.keyboard.press('ControlOrMeta+f')
  await page.keyboard.type('Paragraph 20 of')
  expect(await inSight()).toBe(true)
  // The text moves up as it gets wider, and what was found stays in sight, unless it was left.
  await panel().getByRole('button', { name: 'Expand' }).click()
  expect(await inSight()).toBe(true)
  await panel().getByRole('button', { name: 'Shrink to the side' }).click()
  expect(await inSight()).toBe(true)
  const scroller = panel().locator('[data-finding]')
  await scroller.evaluate(async (one) => {
    one.scrollTop = 0
    await new Promise((done) => requestAnimationFrame(() => setTimeout(done)))
  })
  await panel().getByRole('button', { name: 'Expand' }).click()
  expect(await scroller.evaluate((one) => one.scrollTop)).toBe(0)
  await page.keyboard.press('Escape')
  await panel().getByRole('button', { name: 'Find in this bead' }).click()
  await page.keyboard.type('decision')
  await expect(count()).toHaveText('1 of 1')
  expect(await inSight()).toBe(true)
  await page.keyboard.press('Escape')
  await expect(field()).toHaveCount(0)
  await expect(panel().getByRole('button', { name: 'Shrink to the side' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(panel().getByRole('button', { name: 'Expand' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(panel()).toHaveCount(0)
})

test('it keeps up with the text, and leaves the place alone when that changes', async () => {
  const { page } = t
  await row(bead).dblclick()
  await expect(panel(bead).getByText('DECISION')).toBeAttached()
  await page.keyboard.press('ControlOrMeta+f')
  await page.keyboard.type('wilson')
  await expect(count()).toHaveText('1 of 3')

  // Read further down, then a comment arrives.
  const scroller = panel().locator('.overflow-y-auto')
  await scroller.evaluate((one) => (one.scrollTop = 500))
  ledger.bd('comment', bead, 'Wilson again.')
  await expect(count()).toHaveText('1 of 4', { timeout: 30_000 })
  expect(await scroller.evaluate((one) => one.scrollTop)).toBe(500)

  // What is being written isn't looked in, and stays as it is.
  await page.keyboard.press('Escape')
  await showTab(page, 'Comments')
  await panel().getByRole('textbox', { name: 'Add a comment' }).fill('wilson')
  await page.keyboard.press('ControlOrMeta+f')
  await page.keyboard.type('wilson')
  await expect(count()).toHaveText('1 of 4')
  await panel().getByRole('button', { name: 'Edit description' }).click()
  await expect(count()).toHaveText('1 of 2')
  await page.keyboard.press('ControlOrMeta+f')
  await expect(field()).toBeFocused()
  await panel().getByRole('button', { name: 'Cancel' }).click()
  await expect(count()).toHaveText('1 of 4')

  // Another bead is another search.
  await row(other).click()
  await expect(panel(other)).toBeVisible()
  await expect(field()).toHaveCount(0)
  expect(await marked()).toEqual([])
})

test('Escape closes what is over the bead first, and the focus goes back to what was being written', async () => {
  const { page } = t
  await row(bead).dblclick()
  await expect(panel(bead).getByText('DECISION').first()).toBeAttached()
  await page.keyboard.press('ControlOrMeta+f')
  await page.keyboard.type('wilson')
  await panel()
    .getByRole('button', { name: /^Labels/ })
    .click()
  const labels = page.getByRole('combobox', { name: 'Search labels' })
  await expect(labels).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(labels).toHaveCount(0)
  await expect(field()).toHaveValue('wilson')

  await page.keyboard.press('Escape')
  await showTab(page, 'Comments')
  const comment = panel().getByRole('textbox', { name: 'Add a comment' })
  await comment.fill('Half a sen')
  await page.keyboard.press('ControlOrMeta+f')
  await expect(field()).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(comment).toBeFocused()
  await comment.fill('')

  // Not over a menu, which would stay open.
  await row(other).click({ button: 'right' })
  await expect(page.getByRole('menuitem').first()).toBeVisible()
  await page.keyboard.press('ControlOrMeta+f')
  await expect(field()).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('menuitem')).toHaveCount(0)

  // Nor over the bead's own lists, which would take the focus back or stay in the way.
  await panel()
    .getByRole('button', { name: /^Labels/ })
    .click()
  await expect(labels).toBeFocused()
  await page.keyboard.press('ControlOrMeta+f')
  await expect(field()).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(labels).toHaveCount(0)
  await panel().getByRole('combobox', { name: 'Status' }).click()
  await expect(page.getByRole('option').first()).toBeVisible()
  await page.keyboard.press('ControlOrMeta+f')
  await expect(field()).toHaveCount(0)
  await page.keyboard.press('Escape')
  await page.keyboard.press('ControlOrMeta+f')
  await expect(field()).toBeFocused()
  await page.keyboard.press('Escape')

  // ⌃⌘F is for the whole screen.
  await page.keyboard.press('Control+Meta+f')
  await expect(field()).toHaveCount(process.platform === 'darwin' ? 0 : 1)
  await page.keyboard.press('Escape')
})

test('a title that is cut off shows whole while finding', async () => {
  const { page } = t
  const epic = ledger.add('Reports', '--type=epic')
  const title = `${'A long title that goes on '.repeat(8)}to the lighthouse`
  ledger.add(title, `--parent=${epic}`)
  await page.getByRole('button', { name: 'Refresh' }).click()
  await page.keyboard.press('ControlOrMeta+k')
  await page.keyboard.type('reports')
  await page.getByRole('option', { name: /Reports/ }).click()
  const link = panel(epic).getByRole('button', { name: /lighthouse/ })
  const height = async (): Promise<number> => (await link.boundingBox())!.height
  const before = await height()
  await page.keyboard.press('ControlOrMeta+f')
  await page.keyboard.type('lighthouse')
  await expect(count()).toHaveText('1 of 1')
  expect(await height()).toBeGreaterThan(before)
  expect(await inSight()).toBe(true)
  await page.keyboard.press('Escape')
  expect(await height()).toBe(before)
  expect(
    await link
      .locator('span')
      .last()
      .evaluate((one) => one.scrollLeft)
  ).toBe(0)
})

test('a long label and a long name show whole while finding, and a long id leaves the title room', async () => {
  const { page } = t
  const named = ledger.add(
    'Named at length',
    '--labels=needs-a-verdict-before-it-starts',
    '--assignee=christopher.montgomery@engineering.example.com'
  )
  const long = 'ldg-payments-reconciliation-export-timeout'
  const file = join(ledger.path, 'long.jsonl')
  writeFileSync(
    file,
    JSON.stringify({ id: long, title: 'Export', status: 'open', priority: 4, issue_type: 'task' })
  )
  ledger.bd('import', file)
  ledger.bd('dep', 'add', named, long)
  await page.getByRole('button', { name: 'Refresh' }).click()
  await row(named).dblclick()
  await expect(panel(named).getByRole('heading', { name: 'Named at length' })).toBeVisible()
  await page.keyboard.press('ControlOrMeta+f')
  for (const words of ['it-starts', 'example.com']) {
    await field().fill(words)
    await expect(count()).toHaveText('1 of 1')
    expect(await inSight()).toBe(true)
  }
  await page.keyboard.press('Escape')

  const edge = page.getByRole('separator', { name: 'Resize the open bead' })
  await edge.focus()
  await page.keyboard.press('End')
  await page.keyboard.press('Home')
  const title = panel(named)
    .getByRole('button', { name: /Export$/ })
    .locator('span')
    .last()
  await expect(title).toHaveText('Export')
  for (const key of ['Home', 'End']) {
    await edge.press(key)
    expect(await title.evaluate((one) => one.scrollWidth <= one.clientWidth)).toBe(true)
  }
  await edge.dblclick()

  // The link to the epic is only as wide as what it says, so nothing is cut off there.
  const epic = 'ldg-payments-export'
  writeFileSync(
    file,
    JSON.stringify({ id: epic, title: 'Q3', status: 'open', priority: 4, issue_type: 'epic' })
  )
  ledger.bd('import', file)
  const inside = ledger.add('Inside', `--parent=${epic}`)
  await page.getByRole('button', { name: 'Refresh' }).click()
  await row(inside).dblclick()
  const id = panel(inside)
    .getByRole('button', { name: /Q3$/ })
    .getByText('payments-export', { exact: true })
  await expect(id).toBeVisible()
  expect(await id.evaluate((one) => one.scrollWidth <= one.clientWidth)).toBe(true)
})

test('what loads after the search began is found too', async () => {
  const bin = mkdtempSync(join(tmpdir(), 'untai-bd-'))
  const go = join(bin, 'go')
  const wait = `if [ "$1" = show ]; then until [ -e "${go}" ]; do sleep 0.1; done; fi`
  const held = await launch({ UNTAI_BD: standIn(bin, 'held', `${wait}\nexec bd "$@"`) })
  const { page } = held
  await chooseFolder(held, ledger.path)
  await page.locator(`[data-bead="${bead}"]`).dblclick()
  await page.keyboard.press('ControlOrMeta+f')
  await page.keyboard.type('decision')
  const status = page.getByRole('search').getByRole('status')
  await expect(status).toHaveText('Not found')
  writeFileSync(go, '')
  await expect(status).toHaveText('1 of 1', { timeout: 30_000 })
  await expect(page.getByText('DECISION')).toBeInViewport()
  await held.close()
  rmSync(bin, { recursive: true, force: true })
})

test('a bead that another waits on, or that is inside it, goes by its id and its title', async () => {
  const { page } = t
  const epic = ledger.add('Launch', '--type=epic')
  const first = ledger.add('Write the page', `--parent=${epic}`)
  const second = ledger.add('Print the poster', `--parent=${epic}`)
  ledger.bd('dep', 'add', second, first)
  await page.getByRole('button', { name: 'Refresh' }).click()
  await row(second).dblclick()
  const short = (id: string): string => id.replace(/^ldg-/, '')
  const link = (id: string, title: string, status = 'Open'): Locator =>
    panel().getByRole('button', { name: `${status} ${short(id)} ${title}`, exact: true })
  await expect(panel(second).getByRole('heading', { name: 'Waiting on' })).toBeVisible()
  await expect(link(first, 'Write the page')).toBeVisible()
  // The other one says so too, open or closed.
  await link(first, 'Write the page').click()
  await expect(panel(first).getByRole('heading', { name: 'Blocks' })).toBeVisible()
  await expect(panel(first).getByRole('heading', { name: 'Waiting on' })).toHaveCount(0)
  await expect(link(second, 'Print the poster')).toBeVisible()
  ledger.bd('close', second, '--force')
  await expect(link(second, 'Print the poster', 'Closed')).toBeVisible()
  // Closed, it isn't waiting any more.
  await link(second, 'Print the poster', 'Closed').click()
  await expect(panel(second).getByRole('heading', { name: 'Depends on' })).toBeVisible()
  await expect(panel(second).getByRole('heading', { name: 'Waiting on' })).toHaveCount(0)
  await link(first, 'Write the page').click()
  ledger.bd('reopen', second)
  await expect(link(second, 'Print the poster')).toBeVisible()
  // What it is in is named as its parent, and as an epic if it is one.
  const above = (id: string): Locator => panel(id).getByText(/^(Parent|Epic)$/)
  const part = ledger.add('Draw the poster', `--parent=${first}`)
  await expect(above(first)).toHaveText(['Parent', 'Epic'])
  await link(part, 'Draw the poster').click()
  await expect(above(part)).toHaveText(['Parent'])
  await link(first, 'Write the page').click()
  // The epic opens too, and lists both.
  await link(epic, 'Launch').click()
  await expect(panel(epic).getByRole('heading', { name: 'Children' })).toBeVisible()
  await expect(link(first, 'Write the page')).toBeVisible()
  await expect(link(second, 'Print the poster')).toBeVisible()
  await link(second, 'Print the poster').click()
  await expect(panel(second)).toBeVisible()
})

test('comments are in a tab of their own, and finding looks in both', async () => {
  const { page } = t
  const talked = ledger.add('Talked about', `--description=${filler}`)
  for (let i = 1; i <= 12; i++) ledger.bd('comment', talked, `Remark ${i}.\n\n${filler}`)
  const quiet = ledger.add('Quiet')
  await page.getByRole('button', { name: 'Refresh' }).click()
  const tab = (name: RegExp): Locator => panel().getByRole('tab', { name })
  const box = panel().getByRole('textbox', { name: 'Add a comment' })
  const scroller = panel().locator('.overflow-y-auto')
  const words = panel().getByText('Paragraph 0 of').first()

  await row(quiet).dblclick()
  await expect(tab(/^Overview/)).toHaveAttribute('aria-selected', 'true')
  await expect(tab(/^Comments/)).toHaveAccessibleName('Comments')
  await expect(box).toHaveCount(0)
  await showTab(page, 'Comments')
  await expect(panel(quiet).getByText('No comments yet.')).toBeVisible()

  // Another bead opens on its texts again.
  await row(talked).click()
  await expect(tab(/^Overview/)).toHaveAttribute('aria-selected', 'true')
  await expect(words).toBeVisible()
  await expect(tab(/^Comments/)).toHaveAccessibleName('Comments 12')
  // The tabs stay in reach a long way down, and the other one starts at its top.
  await scroller.evaluate((one) => (one.scrollTop = one.scrollHeight))
  await tab(/^Comments/).click()
  await expect(panel().getByText('Remark 1.', { exact: true })).toBeInViewport()
  await expect(box).toBeInViewport()
  await expect(words).toBeHidden()
  // By keyboard too.
  await page.keyboard.press('ArrowLeft')
  await expect(words).toBeInViewport()
  await expect(box).toHaveCount(0)

  // What is found in the comments is still in sight once finding stops.
  await page.keyboard.press('ControlOrMeta+f')
  await page.keyboard.type('remark 7')
  await expect(count()).toHaveText('1 of 1')
  expect(await inSight()).toBe(true)
  await page.keyboard.press('Escape')
  await expect(tab(/^Comments/)).toHaveAttribute('aria-selected', 'true')
  await expect(panel().getByText('Remark 7.', { exact: true })).toBeInViewport()

  // One just sent is scrolled to.
  await scroller.evaluate((one) => (one.scrollTop = 0))
  await box.fill('The last word.')
  await box.press('ControlOrMeta+Enter')
  await expect(panel().getByRole('article').last()).toContainText('The last word.', {
    timeout: 20_000
  })
  await expect(panel().getByRole('article').getByText('The last word.')).toBeInViewport()
  await expect(box).toHaveValue('')
})

test('finding gives back the place, the tab and what was being written', async () => {
  const { page } = t
  const long = ledger.add('Long', `--description=Harbour.\n\n${filler}\n\nLighthouse.`)
  ledger.bd('comment', long, `First.\n\n${filler}\n\nWindmill.\n\n${filler}`)
  await page.getByRole('button', { name: 'Refresh' }).click()
  await row(long).dblclick()
  const tab = (name: RegExp): Locator => panel(long).getByRole('tab', { name })
  const box = panel(long).getByRole('textbox', { name: 'Add a comment' })
  const scroller = panel(long).locator('.overflow-y-auto')
  const find = async (words: string): Promise<void> => {
    await page.keyboard.press('ControlOrMeta+f')
    await field().fill(words)
    await expect(count()).toHaveText('1 of 1')
  }
  await expect(panel(long).getByText('Harbour.')).toBeVisible()

  // The focus goes back to a tab, which isn't there while finding.
  await tab(/^Comments/).click()
  await page.keyboard.press('ControlOrMeta+f')
  await expect(field()).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(tab(/^Comments/)).toBeFocused()

  // A comment being written stays, wherever the words were.
  await box.fill('Half a tho')
  await find('lighthouse')
  await page.keyboard.press('Escape')
  await expect(box).toBeFocused()
  await page.keyboard.type('ught')
  await expect(box).toHaveValue(/ught/)
  await box.fill('')

  // So does a description.
  await showTab(page, 'Overview')
  await panel(long).getByRole('button', { name: 'Edit description' }).click()
  await find('windmill')
  await page.keyboard.press('Escape')
  const description = panel(long).getByRole('textbox', { name: 'Description' })
  await expect(description).toBeFocused()
  await expect(description).toBeInViewport()
  await panel(long).getByRole('button', { name: 'Cancel' }).click()

  // Read on from what was found, until that is out of sight: still there, and in its place.
  await find('windmill')
  await scroller.evaluate(async (one) => {
    one.scrollTop += one.clientHeight
    await new Promise((done) => requestAnimationFrame(() => setTimeout(done)))
  })
  const reading = await scroller.evaluate((one) => {
    const { left, top, width, height } = one.getBoundingClientRect()
    return document.elementFromPoint(left + width / 2, top + height / 2)!.textContent
  })
  expect(reading).toMatch(/^Paragraph \d+ of no interest\.$/)
  const seen = panel(long).getByRole('article').getByText(reading!, { exact: true }).last()
  const before = (await seen.boundingBox())!.y
  await page.keyboard.press('Escape')
  await expect(tab(/^Comments/)).toHaveAttribute('aria-selected', 'true')
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => setTimeout(done, 100)))
  )
  expect(Math.abs((await seen.boundingBox())!.y - before)).toBeLessThan(2)

  // Not left behind the tabs, which come back over the top.
  await find('windmill')
  await scroller.evaluate(async (one) => {
    const [at] = CSS.highlights.get('found-current')!
    const { top } = at.startContainer.parentElement!.getBoundingClientRect()
    one.scrollTop += top - one.getBoundingClientRect().top + 10
    await new Promise((done) => requestAnimationFrame(() => setTimeout(done)))
  })
  await page.keyboard.press('Escape')
  const words = (await panel(long).getByText('Windmill.').boundingBox())!
  const list = (await panel(long).getByRole('tablist', { name: 'Bead' }).boundingBox())!
  expect(words.y).toBeGreaterThanOrEqual(list.y + list.height)
  await page.keyboard.press('Escape')
})
