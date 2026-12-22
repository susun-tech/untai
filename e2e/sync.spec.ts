import { execFileSync } from 'node:child_process'
import { mkdtempSync, realpathSync, renameSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type Locator } from '@playwright/test'
import type { Bead } from '@shared/types'
import { Ledger, chooseFolder, launch, type TestApp } from './app'

test.describe.configure({ mode: 'serial' })

let t: TestApp
let here: Ledger
let root: string
let remote: string
let there: string
let model: string
let webhook: string

const run = (cwd: string, command: string, ...args: string[]): string =>
  execFileSync(command, args, { cwd, encoding: 'utf8', stdio: 'pipe' })
const elsewhere = (id: string): Bead =>
  JSON.parse(run(there, 'bd', 'show', id, '--json', '--readonly'))[0]

const notices = (): Locator => t.page.getByRole('region', { name: 'Notifications' })
const sync = async (): Promise<void> => {
  await t.page.getByRole('button', { name: 'Sync', exact: true }).click()
  await expect(t.page.getByRole('button', { name: 'Sync', exact: true })).toBeVisible({
    timeout: 30_000
  })
}
const dismiss = async (): Promise<void> => {
  await notices().getByRole('button', { name: 'Dismiss' }).click()
  await expect(notices().getByRole('button', { name: 'Dismiss' })).toHaveCount(0)
}

test.beforeAll(async () => {
  test.setTimeout(90_000)
  root = realpathSync(mkdtempSync(join(tmpdir(), 'untai-sync-')))
  remote = join(root, 'remote.git')
  there = join(root, 'there')
  run(root, 'git', 'init', '-q', '--bare', remote)
  here = new Ledger()
  model = here.add('Schedule model', '--priority=2')
  webhook = here.add('Duplicate webhook')
  // Dolt keeps its data on a ref of its own, but wants a branch to be there.
  run(
    here.path,
    'git',
    '-c',
    'user.name=T',
    '-c',
    'user.email=t@example.com',
    'commit',
    '-q',
    '--allow-empty',
    '-m',
    'x'
  )
  run(here.path, 'git', 'push', '-q', remote, 'HEAD')
  t = await launch()
  await chooseFolder(t, here.path)
})

test.afterAll(async () => {
  await t?.close()
  here?.remove()
  if (root) rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
})

test('says so when there is nowhere to sync to', async () => {
  await sync()
  await expect(notices()).toContainText('Nowhere to sync to')
  await dismiss()
})

test('sends changes, brings in others, and names what a newer change replaced', async () => {
  test.setTimeout(90_000)
  here.bd('dolt', 'remote', 'add', 'origin', `git+file://${remote}`)
  await sync()
  await expect(notices().getByText('Synced', { exact: true })).toBeVisible()
  await dismiss()

  run(root, 'git', 'clone', '-q', remote, there)
  run(there, 'bd', 'bootstrap', '--yes')
  expect(elsewhere(model).title).toBe('Schedule model')

  // bd compares times in whole seconds.
  here.bd('update', model, '--priority=0')
  here.bd('update', webhook, '--priority=1')
  await t.page.waitForTimeout(1500)
  run(there, 'bd', 'update', model, '--priority=4')
  run(there, 'bd', 'update', webhook, '--assignee=Dewi')
  run(there, 'bd', 'dolt', 'push')

  await sync()
  await expect(notices()).toContainText('Synced, and some changes were replaced')
  await expect(notices()).toContainText(`Priority on ${model}`)
  await expect(notices()).not.toContainText(webhook)
  expect(here.get(model)).toMatchObject({ priority: 4 })
  expect(here.get(webhook)).toMatchObject({ priority: 1, assignee: 'Dewi' })
  await expect(t.page.locator(`[data-bead="${webhook}"]`)).toContainText('DE')
  run(there, 'bd', 'dolt', 'pull')
  expect(elsewhere(webhook)).toMatchObject({ priority: 1, assignee: 'Dewi' })
  await dismiss()
})

test('stops for beads that share a title, unless told to go on', async () => {
  const copy = here.add('schedule  model')
  await sync()
  await expect(notices()).toContainText('some beads share a title')
  await expect(notices()).toContainText(/schedule\s+model/i)
  run(there, 'bd', 'dolt', 'pull')
  expect(() => elsewhere(copy)).toThrow()

  await notices().getByRole('button', { name: 'Sync anyway' }).click()
  await expect(notices().getByText('Synced', { exact: true })).toBeVisible({ timeout: 30_000 })
  run(there, 'bd', 'dolt', 'pull')
  expect(elsewhere(copy).title).toBe('schedule  model')
  here.bd('close', copy, '--reason=Duplicate')
})

test('keeps the changes here when they clash or the remote is gone', async () => {
  run(there, 'bd', 'delete', webhook, '--force')
  run(there, 'bd', 'dolt', 'push')
  here.bd('update', webhook, '--priority=3')
  await sync()
  await expect(notices()).toContainText('Not synced: a change clashes')
  expect(here.get(webhook)).toMatchObject({ priority: 3 })
  await dismiss()

  renameSync(remote, `${remote}.gone`)
  await sync()
  await expect(notices()).toContainText('Couldn’t sync')
  await expect(notices()).toContainText('Your changes are safe on this computer.')
})
