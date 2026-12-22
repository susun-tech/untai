import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { delimiter, join } from 'node:path'
import { expect, test, type Locator } from '@playwright/test'
import { Ledger, chooseFolder, launch, type TestApp } from './app'

let t: TestApp
let ledger: Ledger
let own: string
let other: string
let late: string
let far: string

test.beforeAll(async () => {
  ledger = new Ledger()
  execFileSync('git', ['config', 'user.name', 'Dewi'], { cwd: ledger.path })
  // A project's own files are never run, even with its folder in the PATH.
  writeFileSync(join(ledger.path, 'git'), '#!/bin/sh\necho Decoy\n', { mode: 0o755 })
  own = ledger.add('Schedule model', '--assignee=Dewi', '--due=+3d')
  other = ledger.add('Duplicate webhook', '--assignee=dewi-dev')
  late = ledger.add('Totals are wrong', '--due=2020-01-02')
  far = ledger.add('Yearly report', '--due=+30d')
  // The names a shell could have set, which come before git's.
  t = await launch({
    BEADS_ACTOR: '',
    BD_ACTOR: '',
    PATH: ['.', process.env.PATH].join(delimiter)
  })
  await chooseFolder(t, ledger.path)
})

test.afterAll(async () => {
  await t?.close()
  ledger?.remove()
})

const cards = (): Locator => t.page.getByRole('main').locator('[data-bead]')
const card = (id: string): Locator => t.page.locator(`[data-bead="${id}"]`)
const view = (name: RegExp): Locator =>
  t.page.getByRole('navigation', { name: 'Project' }).getByRole('button', { name })

test('Mine goes by the name bd uses, and another can be picked, which is kept', async () => {
  const { page } = t
  const who = page.getByRole('button', { name: /^Your name here:/ })
  await expect(view(/^Mine/)).toHaveText('Mine1')
  await view(/^Mine/).click()
  await expect(who).toHaveAccessibleName('Your name here: Dewi')
  await expect(cards()).toHaveCount(1)
  await expect(card(own)).toBeVisible()

  await who.click()
  await page.getByRole('option', { name: 'dewi-dev' }).click()
  await expect(who).toBeFocused()
  await expect(cards()).toHaveCount(1)
  await expect(card(other)).toBeVisible()

  await page.reload()
  await chooseFolder(t, ledger.path)
  await view(/^Mine/).click()
  await expect(who).toHaveAccessibleName('Your name here: dewi-dev')
  await expect(card(other)).toBeVisible()

  ledger.bd('update', far, '--assignee=dewi-dev')
  await expect(view(/^Mine/)).toHaveText('Mine2')
  await expect(card(far)).toBeVisible()
})

test('Due soon has what is late or due within a week', async () => {
  await expect(view(/^Due soon/)).toHaveText('Due soon2')
  await view(/^Due soon/).click()
  await expect(cards()).toHaveCount(2)
  await expect(card(own)).toBeVisible()
  await expect(card(late)).toBeVisible()
  await expect(t.page.getByRole('main').getByText(/1 overdue/)).toBeVisible()
  ledger.bd('close', late)
  await expect(cards()).toHaveCount(1)
  await expect(view(/^Due soon/)).toHaveText('Due soon1')
})
