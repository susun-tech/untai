import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { Ledger, chooseFolder, launch } from './app'
import { standIn } from './standIn'

let ledger: Ledger
let bin: string
let bead: string

test.beforeAll(() => {
  ledger = new Ledger()
  bead = ledger.add('Schedule model', '--description=Every plan needs one.')
  ledger.bd('comment', bead, 'Ready for a look.')
  bin = mkdtempSync(join(tmpdir(), 'untai-bd-'))
})

test.afterAll(() => {
  ledger?.remove()
  if (bin) rmSync(bin, { recursive: true, force: true })
})

// A bd that says nothing of a bead until the file `go` is there, then does `then`.
function heldBd(name: string, go: string, then: string): string {
  const wait = `until [ -e "${go}" ]; do sleep 0.1; done; ${then}`
  return standIn(bin, name, `if [ "$1" = show ]; then ${wait}; fi\nexec bd "$@"`)
}

test('an open bead says it is loading until its texts are there', async () => {
  const go = join(bin, 'go')
  const t = await launch({ UNTAI_BD: heldBd('held', go, ':') })
  await chooseFolder(t, ledger.path)
  const panel = t.page.getByRole('complementary', { name: bead })
  await t.page.locator(`[data-bead="${bead}"]`).dblclick()
  await expect(panel.getByText('Loading…')).toBeAttached()
  writeFileSync(go, '')
  await expect(panel.getByText('Every plan needs one.')).toBeVisible({ timeout: 30_000 })
  await expect(panel.getByText('Loading…')).toHaveCount(0)
  await expect(panel.getByText('Ready for a look.')).toBeHidden()
  await panel.getByRole('tab', { name: 'Comments 1' }).click()
  await expect(panel.getByText('Ready for a look.')).toBeVisible()
  await expect(panel.getByText('Every plan needs one.')).toBeHidden()

  // When the comment was made, to the minute and by this computer's clock.
  const { created_at } = ledger.get(bead).comments![0]
  expect(Date.now() - Date.parse(created_at)).toBeLessThan(5 * 60_000)
  const moment = await t.page.evaluate(
    (at) =>
      new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(
        new Date(at)
      ),
    created_at
  )
  await expect(panel.getByRole('article').getByText(moment)).toBeVisible()

  // Reading it again after a change keeps what is there.
  rmSync(go)
  ledger.bd('update', bead, '--priority=0')
  await expect(panel.getByRole('combobox', { name: 'Priority' })).toContainText('P0', {
    timeout: 30_000
  })
  await expect(panel.getByText('Ready for a look.')).toBeVisible()
  await expect(panel.getByText('Loading…')).toHaveCount(0)
  writeFileSync(go, '')
  await t.close()
})

test('a bead that can’t be read says why, and isn’t loading any more', async () => {
  const t = await launch({
    UNTAI_BD: heldBd('failing', bin, 'echo "disk full" >&2; exit 1')
  })
  await chooseFolder(t, ledger.path)
  const panel = t.page.getByRole('complementary', { name: bead })
  await t.page.locator(`[data-bead="${bead}"]`).dblclick()
  await expect(panel.getByRole('alert')).toContainText('disk full', { timeout: 30_000 })
  await expect(panel.getByText('Loading…')).toHaveCount(0)
  await t.close()
})
