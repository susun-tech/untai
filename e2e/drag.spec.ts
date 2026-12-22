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

interface Frame {
  x: number
  y: number
  hidden: boolean
}

// Where the lifted copy is in each frame from now until it goes, against the card it stands for.
async function watchLanding(id: string): Promise<() => Promise<Frame[]>> {
  await t.page.evaluate((bead) => {
    const frames: Frame[] = []
    Object.assign(window, { frames })
    const look = (): void => {
      const lifted = document.querySelector('[data-lifted]')?.getBoundingClientRect()
      const real = document.querySelector<HTMLElement>(`[data-bead="${bead}"]:not([data-lifted])`)
      if (!lifted || !real) return
      const { left, top } = real.getBoundingClientRect()
      frames.push({
        x: lifted.left - left,
        y: lifted.top - top,
        hidden: real.style.opacity === '0'
      })
      requestAnimationFrame(look)
    }
    look()
  }, id)
  return async () => {
    await expect(t.page.locator('[data-lifted]')).toHaveCount(0)
    return t.page.evaluate(() => (window as unknown as { frames: Frame[] }).frames)
  }
}

function expectGlide(frames: Frame[]): void {
  const glide = frames.filter((frame) => frame.hidden).map(({ x, y }) => Math.hypot(x, y))
  expect(glide.length).toBeGreaterThan(4)
  expect(glide[0]).toBeGreaterThan(40)
  expect(glide.at(-1)).toBeLessThan(4)
}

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
  await expect.poll(() => ledger.get(webhook).status).toBe('in_progress')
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
  await expect.poll(() => ledger.get(webhook).status).toBe('open')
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
  expect((await landed()).some((frame) => frame.hidden)).toBe(false)
  await expect(column('Blocked').locator(`[data-bead="${webhook}"]`)).toBeVisible()
  await t.page.emulateMedia({ reducedMotion: null })
})
