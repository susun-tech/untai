import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { Ledger, chooseFolder, launch } from './app'

let ledger: Ledger
let bin: string
let bead: string

test.beforeAll(() => {
  ledger = new Ledger()
  bead = ledger.add('Schedule model')
  bin = mkdtempSync(join(tmpdir(), 'untai-bd-'))
})

test.afterAll(() => {
  ledger?.remove()
  if (bin) rmSync(bin, { recursive: true, force: true })
})

// A bd that takes a second over each update, then does `then`.
function slowBd(name: string, then: string): string {
  const file = join(bin, name)
  writeFileSync(
    file,
    `#!/bin/sh\nif [ "$1" = update ]; then sleep 1; ${then}; fi\nexec bd "$@"\n`,
    {
      mode: 0o755
    }
  )
  return file
}

test('quitting waits for the changes still being saved', async () => {
  const t = await launch({ UNTAI_BD: slowBd('slow', ':') })
  await chooseFolder(t, ledger.path)
  const card = t.page.locator(`[data-bead="${bead}"]`)
  await card.focus()
  // The second waits its turn behind the first.
  await t.page.keyboard.press('Shift+ArrowRight')
  await expect(t.page.getByRole('region', { name: 'In progress' }).locator(card)).toBeFocused()
  await t.page.keyboard.press('Shift+ArrowRight')
  await expect(t.page.getByRole('region', { name: 'Blocked' }).locator(card)).toBeVisible()
  await t.close()
  expect(ledger.get(bead).status).toBe('blocked')
})

test('a change that fails while quitting keeps the app open to say so', async () => {
  const t = await launch({ UNTAI_BD: slowBd('failing', 'echo "disk full" >&2; exit 1') })
  await chooseFolder(t, ledger.path)
  await t.page.locator(`[data-bead="${bead}"]`).focus()
  await t.page.keyboard.press('Shift+ArrowLeft')
  await t.app.evaluate(({ app }) => app.quit())
  await expect(t.page.getByText('disk full').first()).toBeVisible()
  await t.close()
})
