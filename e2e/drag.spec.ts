import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type Locator } from '@playwright/test'
import { Ledger, chooseFolder, launch, type TestApp } from './app'

let t: TestApp
let ledger: Ledger
let epic: string
let model: string
let picker: string
let webhook: string

test.describe.configure({ mode: 'serial' })

test.beforeAll(async () => {
  ledger = new Ledger()
  epic = ledger.add('Recurring invoices', '--type=epic', '--priority=1')
  model = ledger.add('Schedule model', `--parent=${epic}`, '--priority=1', '--labels=backend')
  picker = ledger.add('Schedule picker', `--parent=${epic}`, `--deps=${model}`)
  webhook = ledger.add('Duplicate webhook', '--type=bug', '--priority=0', '--assignee=Dewi')
  t = await launch()
})

test.afterAll(async () => {
  await t?.close()
  ledger?.remove()
})

const column = (name: string): Locator => t.page.getByRole('region', { name, exact: true })
const card = (id: string): Locator => t.page.locator(`[data-bead="${id}"]:not([data-lifted])`)

async function dragTo(id: string, target: Locator): Promise<void> {
  const { mouse } = t.page
  const from = (await card(id).boundingBox())!
  const to = (await target.boundingBox())!
  await mouse.move(from.x + 40, from.y + 20)
  await mouse.down()
  await mouse.move(from.x + 60, from.y + 30, { steps: 3 })
  await mouse.move(to.x + to.width / 2, to.y + 200, { steps: 8 })
}

interface Landing {
  hidden: boolean
  // How far the copy has to go, and how far from the card its animation ends.
  from: number
  off: number
}

// Notes how the lifted copy lands, from its first frame of doing so.
async function watchLanding(id: string): Promise<() => Promise<Landing>> {
  await t.page.evaluate((bead) => {
    const look = (): void => {
      const lifted = document.querySelector('[data-lifted]')
      const [landing] = lifted?.getAnimations() ?? []
      const real = document.querySelector<HTMLElement>(`[data-bead="${bead}"]:not([data-lifted])`)
      if (!lifted || !landing || !real) return void requestAnimationFrame(look)
      const at = real.getBoundingClientRect()
      const now = lifted.getBoundingClientRect()
      const end = (landing.effect as KeyframeEffect).getKeyframes().at(-1)?.transform
      const to = new DOMMatrix(typeof end === 'string' ? end : 'none')
      const landed: Landing = {
        hidden: real.style.opacity === '0',
        from: Math.hypot(now.left - at.left, now.top - at.top),
        off: Math.hypot(to.e - at.left, to.f - at.top)
      }
      Object.assign(window, { landed })
    }
    look()
  }, id)
  return async () => {
    await expect(t.page.locator('[data-lifted]')).toHaveCount(0)
    return t.page.evaluate(() => (window as unknown as { landed: Landing }).landed)
  }
}

function expectGlide({ hidden, from, off }: Landing): void {
  expect(hidden).toBe(true)
  expect(from).toBeGreaterThan(10)
  expect(off).toBeLessThan(1)
}

// bd takes one process at a time, so these reads and the app's write can hold each other up.
const expectStatus = (id: string, status: string): Promise<void> =>
  expect
    .poll(() => ledger.get(id).status, { timeout: 30_000, intervals: [500, 1000, 2000] })
    .toBe(status)

test('a folder without beads is refused, and one with them opens', async () => {
  const empty = mkdtempSync(join(tmpdir(), 'untai-empty-'))
  await chooseFolder(t, empty)
  await expect(t.page.getByRole('main').getByRole('alert')).toContainText(
    'No active beads workspace'
  )
  rmSync(empty, { recursive: true, force: true })

  await chooseFolder(t, ledger.path)
  await expect(column('Open').locator('[data-bead]')).toHaveCount(3)
  await expect(card(epic)).toHaveCount(0)
  await expect(card(webhook).getByText('P0', { exact: true })).toBeVisible()
})

test('dragging a card to a column changes its status', async () => {
  await dragTo(webhook, column('In progress'))
  await expect(t.page.locator('[data-lifted]')).toBeVisible()
  const landed = await watchLanding(webhook)
  await t.page.mouse.up()
  expectGlide(await landed())
  await expect(card(webhook)).toHaveCSS('opacity', '1')
  await expect(column('In progress').locator(`[data-bead="${webhook}"]`)).toBeVisible()
  await expectStatus(webhook, 'in_progress')
  // Letting go must not also count as a click, which opens the bead.
  await expect(t.page.getByRole('complementary')).toHaveCount(0)
})

test('Escape puts a dragged card back', async () => {
  await dragTo(webhook, column('Blocked'))
  const landed = await watchLanding(webhook)
  await t.page.keyboard.press('Escape')
  await t.page.mouse.up()
  expectGlide(await landed())
  await expect(card(webhook)).toHaveCSS('opacity', '1')
  await expect(column('In progress').locator(`[data-bead="${webhook}"]`)).toBeVisible()
  expect(ledger.get(webhook).status).toBe('in_progress')
})

test('Shift and an arrow key moves a card, which keeps the focus', async () => {
  await card(webhook).focus()
  await t.page.keyboard.press('Shift+ArrowLeft')
  await expect(column('Open').locator(`[data-bead="${webhook}"]`)).toBeFocused()
  await expectStatus(webhook, 'open')
})

test('a card moved by keyboard doesn’t take the focus back from another', async () => {
  // Before the next frame, when the moved card is given the focus.
  const focused = await card(webhook).evaluate(async (one, next) => {
    one.focus()
    const init = { key: 'ArrowRight', shiftKey: true, bubbles: true }
    one.dispatchEvent(new KeyboardEvent('keydown', init))
    await Promise.resolve()
    document.querySelector<HTMLElement>(`[data-bead="${next}"]`)!.focus()
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
    return (document.activeElement as HTMLElement).dataset.bead
  }, model)
  await expect(column('In progress').locator(`[data-bead="${webhook}"]`)).toBeVisible()
  expect(focused).toBe(model)
  await card(webhook).focus()
  await t.page.keyboard.press('Shift+ArrowLeft')
  await expect(column('Open').locator(`[data-bead="${webhook}"]`)).toBeFocused()
  await expectStatus(webhook, 'open')
})

test('a move bd refuses goes back, and says why', async () => {
  await dragTo(picker, column('Closed'))
  await t.page.mouse.up()
  await expect(t.page.getByText(`Couldn’t change ${picker}`).first()).toBeVisible()
  await expect(column('Open').locator(`[data-bead="${picker}"]`)).toBeVisible()
  expect(ledger.get(picker).status).toBe('open')
})

test('with reduced motion a dropped card fades instead of gliding', async () => {
  await t.page.emulateMedia({ reducedMotion: 'reduce' })
  await dragTo(webhook, column('Blocked'))
  const landed = await watchLanding(webhook)
  await t.page.mouse.up()
  expect((await landed()).hidden).toBe(false)
  await expect(column('Blocked').locator(`[data-bead="${webhook}"]`)).toBeVisible()
  await t.page.emulateMedia({ reducedMotion: null })
})

test('the sidebar resizes by mouse and keyboard, and keeps its width', async () => {
  const { page } = t
  const edge = page.getByRole('separator', { name: 'Resize the sidebar' })
  const width = async (): Promise<number> =>
    (await page.getByRole('navigation', { name: 'Project' }).boundingBox())!.width
  const drag = async (by: number): Promise<void> => {
    const from = (await edge.boundingBox())!
    await page.mouse.move(from.x + 3, 400)
    await page.mouse.down()
    await page.mouse.move(from.x + 3 + by, 400, { steps: 5 })
    await page.mouse.up()
  }

  await card(model).dblclick()
  await drag(80)
  expect(await width()).toBe(320)
  // Letting go is not a click outside the open bead.
  await expect(page.getByRole('complementary')).toBeVisible()
  await drag(-400)
  expect(await width()).toBe(180)
  await drag(600)
  expect(await width()).toBe(420)

  await edge.focus()
  await page.keyboard.press('ArrowLeft')
  expect(await width()).toBe(404)

  await page.reload()
  await chooseFolder(t, ledger.path)
  await expect(page.getByRole('navigation', { name: 'Project' })).toHaveCSS('width', '404px')

  // A smaller window takes the room back from the sidebar before the board.
  const resize = (size: number): Promise<void> =>
    t.app.evaluate(
      ({ BrowserWindow }, to) => BrowserWindow.getAllWindows()[0].setSize(to, 820),
      size
    )
  await resize(860)
  await expect.poll(width).toBe(240)
  await resize(1280)
  await expect.poll(width).toBe(404)

  await edge.dblclick()
  expect(await width()).toBe(240)
})

test('the open bead resizes from its left edge, and keeps its width', async () => {
  const { page } = t
  // In a column that a narrow board has to scroll to.
  ledger.bd('update', model, '--status=blocked')
  await expect(column('Blocked').locator(`[data-bead="${model}"]`)).toBeVisible()
  await card(model).dblclick()
  const panel = page.getByRole('complementary', { name: model })
  const edge = panel.getByRole('separator', { name: 'Resize the open bead' })
  const width = async (): Promise<number> => (await panel.boundingBox())!.width
  const drag = async (by: number): Promise<void> => {
    const from = (await edge.boundingBox())!
    await page.mouse.move(from.x + 3, 400)
    await page.mouse.down()
    await page.mouse.move(from.x + 3 + by, 400, { steps: 5 })
    await page.mouse.up()
  }
  expect(await width()).toBe(440)
  await drag(-100)
  expect(await width()).toBe(540)
  await drag(500)
  expect(await width()).toBe(320)
  // The board keeps room for a column.
  await drag(-900)
  expect(await width()).toBe(740)
  // Its own card stays in sight.
  await expect
    .poll(async () => {
      const own = (await card(model).boundingBox())!
      return own.x >= 240 && own.x + own.width <= (await panel.boundingBox())!.x
    })
    .toBe(true)
  await edge.focus()
  await page.keyboard.press('ArrowRight')
  expect(await width()).toBe(724)

  // At full size there is no edge, and shrinking it goes back to the same width.
  await panel.getByRole('button', { name: 'Expand' }).click()
  await expect(edge).toHaveCount(0)
  await page.keyboard.press('Escape')
  expect(await width()).toBe(724)
  await page.keyboard.press('Escape')
  await card(picker).dblclick()
  await expect(page.getByRole('complementary', { name: picker })).toHaveCSS('width', '724px')
})
