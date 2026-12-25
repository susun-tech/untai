import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Bead } from '@shared/types'
import { chooseFolder, launch, type TestApp } from '../e2e/app'

// Retakes the README's screenshots (`pnpm screenshots`) from a made-up shop's beads.

const IMAGES = resolve(__dirname, 'images')
const root = realpathSync(mkdtempSync(join(tmpdir(), 'untai-shots-')))
const project = join(root, 'kedai')
const elsewhere = join(root, 'elsewhere', 'kedai')

let t: TestApp

function run(cwd: string, command: string, ...args: string[]): string {
  const name = cwd === project ? 'Aisyah' : 'Kumar'
  const env = {
    ...process.env,
    BD_ACTOR: name,
    GIT_AUTHOR_NAME: name,
    GIT_AUTHOR_EMAIL: 'shop@example.com',
    GIT_COMMITTER_NAME: name,
    GIT_COMMITTER_EMAIL: 'shop@example.com'
  }
  return execFileSync(command, args, { cwd, encoding: 'utf8', stdio: 'pipe', env })
}

const bd = (...args: string[]): string => run(project, 'bd', ...args)

function add(title: string, options: Record<string, string | number> = {}): string {
  const flags = Object.entries(options).map(([flag, value]) => `--${flag}=${value}`)
  return (JSON.parse(bd('create', `--title=${title}`, '--json', ...flags)) as Bead).id
}

let couriers: string
let webhook: string
let packing: string

function fill(): void {
  mkdirSync(project)
  run(project, 'git', 'init', '-q', '-b', 'main')
  bd('init', '--non-interactive', '--prefix=kedai', '--skip-hooks', '--skip-agents')

  const checkout = add('Checkout and payments', { type: 'epic', priority: 0 })
  const delivery = add('Delivery', { type: 'epic', priority: 1 })
  const catalogue = add('Product catalogue', { type: 'epic', priority: 1 })
  const accounts = add('Customer accounts', { type: 'epic', priority: 2 })
  const stories: [string, string, Record<string, string | number>, string?][] = [
    [
      checkout,
      'Take card payments',
      { type: 'feature', priority: 0, labels: 'payments', assignee: 'Aisyah' },
      'closed'
    ],
    [
      checkout,
      'Add FPX bank transfer',
      { type: 'feature', priority: 1, labels: 'payments', assignee: 'Kumar' },
      'in_progress'
    ],
    [checkout, 'Show the total with delivery before paying', { priority: 1, labels: 'web' }],
    [checkout, 'Email a receipt', { priority: 2, labels: 'email', assignee: 'Mei Ling' }, 'closed'],
    [
      checkout,
      'Refund part of an order',
      { type: 'feature', priority: 2, labels: 'payments' },
      'blocked'
    ],
    [
      delivery,
      'Rates for Sabah and Sarawak',
      { type: 'feature', priority: 1, labels: 'rates', assignee: 'Mei Ling' },
      'in_progress'
    ],
    [delivery, 'Print packing slips', { priority: 2, labels: 'admin' }],
    [delivery, 'Collect at the shop', { type: 'feature', priority: 3 }],
    [
      delivery,
      'Track a parcel from the order page',
      { type: 'feature', priority: 2, labels: 'web' },
      'blocked'
    ],
    [
      catalogue,
      'Batik sizes and colours',
      { type: 'feature', priority: 1, labels: 'web', assignee: 'Aisyah' },
      'closed'
    ],
    [
      catalogue,
      'Search by ingredient',
      { type: 'feature', priority: 2, labels: 'search', assignee: 'Kumar' },
      'closed'
    ],
    [
      catalogue,
      'Photos load slowly on the kuih page',
      { type: 'bug', priority: 1, labels: 'speed', assignee: 'Aisyah' },
      'in_progress'
    ],
    [
      catalogue,
      'Mark an item sold out',
      { priority: 2, labels: 'admin', assignee: 'Mei Ling' },
      'closed'
    ],
    [accounts, 'Sign in with a phone number', { type: 'feature', priority: 2, labels: 'web' }],
    [accounts, 'Save more than one address', { priority: 3 }]
  ]
  const done: string[] = []
  for (const [parent, title, options, status] of stories) {
    const id = add(title, { parent, ...options })
    if (title === 'Print packing slips') packing = id
    if (status === 'closed') done.push(id)
    else if (status) bd('update', id, `--status=${status}`)
  }
  webhook = add('Orders are paid twice when the bank retries', {
    parent: checkout,
    type: 'bug',
    priority: 0,
    labels: 'payments,api',
    assignee: 'Aisyah',
    description:
      'The bank sends the same callback again when we take longer than **5 seconds** to answer, and each one marks the order paid.\n\n- Keep the callback’s reference with the order\n- Answer `200` to one we have already handled\n- Refund the two orders it happened to'
  })
  bd('update', webhook, '--status=in_progress')
  couriers = add('Compare couriers', { parent: delivery, priority: 1, assignee: 'Kumar' })
  for (const [title, status] of [
    ['Ask three couriers for their rates', 'closed'],
    ['Weigh and measure the usual parcels', 'closed'],
    ['Send ten test parcels', 'in_progress'],
    ['Choose one, and write down why', '']
  ]) {
    const id = add(title, { parent: couriers, priority: 2 })
    if (status === 'closed') done.push(id)
    else if (status) bd('update', id, `--status=${status}`)
  }
  add('Update the opening hours for Raya', { type: 'chore', priority: 2, due: '+3d' })
  add('Typo on the about page', { type: 'bug', priority: 4 })
  bd('close', ...done)
  bd(
    'comments',
    'add',
    webhook,
    'Both orders came in while the server was restarting, so it was slow to answer.'
  )

  bd(
    'remember',
    'Prices are kept in sen, as whole numbers. Divide by 100 only to show them.',
    '--key=money-is-in-sen'
  )
  bd(
    'remember',
    'The bank’s test server is down every day from 1 to 2 in the morning. Tests that fail then are not our bug.',
    '--key=bank-test-server-is-down-at-night'
  )
  bd(
    'remember',
    'East Malaysia postcodes start with 87 to 98. The courier’s own list leaves Labuan out.',
    '--key=east-malaysia-postcodes'
  )
  bd(
    'remember',
    'Run the photo script again after changing a product’s name: file names come from it.',
    '--key=rename-a-product-then-rerun-photos'
  )

  const remote = join(root, 'remote.git')
  run(root, 'git', 'init', '-q', '--bare', '-b', 'main', remote)
  run(project, 'git', 'commit', '-q', '--allow-empty', '-m', 'Start')
  run(project, 'git', 'push', '-q', remote, 'HEAD')
  bd('dolt', 'remote', 'add', 'origin', `git+file://${remote}`)
  bd('dolt', 'push', '--no-adopt')
  mkdirSync(join(root, 'elsewhere'))
  run(root, 'git', 'clone', '-q', remote, elsewhere)
}

async function shoot(name: string, height = 800): Promise<void> {
  await t.page.mouse.move(700, 795)
  for (const theme of ['light', 'dark'] as const) {
    await t.page.emulateMedia({ colorScheme: theme })
    await t.page.waitForTimeout(400)
    await t.page.screenshot({
      path: join(IMAGES, `${name}-${theme}.png`),
      scale: 'css',
      clip: { x: 0, y: 0, width: 1280, height }
    })
  }
}

test.afterAll(async () => {
  await t?.close()
  rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
})

test('the README’s screenshots', async () => {
  test.setTimeout(240_000)
  fill()
  t = await launch({ BEADS_ACTOR: 'Aisyah' })
  await t.app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].setContentSize(1280, 800)
  )
  await chooseFolder(t, project)
  const { page } = t
  const nav = page.getByRole('navigation', { name: 'Project' })
  await expect(page.locator(`[data-bead="${webhook}"]`)).toBeVisible()
  await shoot('board')

  await page.locator(`[data-bead="${webhook}"]`).dblclick()
  await expect(page.getByRole('complementary')).toContainText('server was restarting')
  await shoot('bead')
  await page.keyboard.press('Escape')

  await page.getByRole('button', { name: 'Hierarchy' }).click()
  await shoot('hierarchy')
  await nav.getByRole('button', { name: /^All epics/ }).click()
  await shoot('epics', 460)
  await nav.getByRole('button', { name: 'Memories' }).click()
  await shoot('memories', 460)

  // Kumar changes some beads on another machine, and Aisyah others here.
  run(elsewhere, 'bd', 'bootstrap', '--yes')
  run(elsewhere, 'bd', 'update', couriers, '--priority=0')
  run(elsewhere, 'bd', 'comments', 'add', webhook, 'Refunded both orders this morning.')
  run(elsewhere, 'bd', 'create', '--title=Ask for a photo at the door', '--type=feature')
  run(elsewhere, 'bd', 'remember', 'Couriers don’t collect on Sundays.', '--key=no-sunday-pickup')
  run(elsewhere, 'bd', 'dolt', 'push')
  bd('update', webhook, '--status=closed')
  bd('update', packing, '--assignee=Aisyah', '--priority=1')
  await page.getByRole('button', { name: 'Sync', exact: true }).click()
  const notices = page.getByRole('region', { name: 'Notifications' })
  await notices.getByRole('button', { name: 'See what changed' }).click({ timeout: 60_000 })
  await expect(notices.getByRole('button', { name: 'Dismiss' })).toHaveCount(0)
  await shoot('sync', 580)
})
