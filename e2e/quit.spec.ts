import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { Ledger, chooseFolder, launch, type TestApp } from './app'
import { standIn } from './standIn'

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
  return standIn(bin, name, `if [ "$1" = update ]; then sleep 1; ${then}; fi\nexec bd "$@"`)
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

test.describe('off macOS, where closing the window quits', () => {
  test.skip(process.platform === 'darwin')

  const closeWindow = ({ app }: TestApp): Promise<void> =>
    app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close())

  // Its updates wait until they are let go.
  async function whileSaving(
    name: string,
    then: string,
    run: (t: TestApp, bead: string, letGo: () => void) => Promise<void>
  ): Promise<void> {
    const bead = ledger.add(name)
    const go = join(bin, `${name}-go`).replaceAll('\\', '/')
    const script = `if [ "$1" = update ]; then until [ -e '${go}' ]; do sleep 0.1; done; ${then}; fi`
    const t = await launch({ UNTAI_BD: standIn(bin, name, `${script}\nexec bd "$@"`) })
    try {
      await chooseFolder(t, ledger.path)
      await t.page.locator(`[data-bead="${bead}"]`).focus()
      await t.page.keyboard.press('Shift+ArrowRight')
      const moved = t.page.getByRole('region', { name: 'In progress' })
      await expect(moved.locator(`[data-bead="${bead}"]`)).toBeVisible()
      await run(t, bead, () => writeFileSync(go, ''))
    } finally {
      writeFileSync(go, '')
      await t.close()
    }
  }

  test('it stays until the changes are saved, and asks if it is closed again', async () => {
    await whileSaving('closing', ':', async (t, bead, letGo) => {
      await t.app.evaluate(({ dialog }) => {
        const globals = globalThis as { asked?: string }
        dialog.showMessageBox = (async ({ message }: Electron.MessageBoxOptions) => {
          globals.asked = message
          return { response: 0, checkboxChecked: false }
        }) as typeof dialog.showMessageBox
      })
      await closeWindow(t)
      await closeWindow(t)
      const asked = (): Promise<string | undefined> =>
        t.app.evaluate(() => (globalThis as { asked?: string }).asked)
      await expect.poll(asked).toBe('Untai is still saving your changes.')
      const gone = t.app.waitForEvent('close')
      letGo()
      await gone
      expect(ledger.get(bead).status).toBe('in_progress')
    })
  })

  test('a change that fails as it closes keeps it open to say so', async () => {
    await whileSaving('failing-close', 'echo "disk full" >&2; exit 1', async (t, _, letGo) => {
      await closeWindow(t)
      letGo()
      await expect(t.page.getByText('disk full').first()).toBeVisible()
    })
  })

  test('Windows waits for them before it shuts down', async () => {
    test.skip(process.platform !== 'win32')
    await whileSaving('shutdown', ':', async (t, bead, letGo) => {
      const running = t.app.process()
      expect(await maySignOut(t)).toBe('answered 0')
      const gone = t.app.waitForEvent('close')
      letGo()
      await gone
      expect(ledger.get(bead).status).toBe('in_progress')
      // Anything but 0 keeps a downloaded update from being installed as Windows goes.
      await expect.poll(() => running.exitCode).toBe(1)
    })
    const idle = await launch()
    expect(await maySignOut(idle)).toBe('answered 1')
    await idle.close()
  })

  test('it stays open if the shutdown is called off meanwhile', async () => {
    test.skip(process.platform !== 'win32')
    await whileSaving('called-off', ':', async (t, bead, letGo) => {
      expect(await maySignOut(t)).toBe('answered 0')
      await send(t, WM_ENDSESSION)
      letGo()
      await expect.poll(() => ledger.get(bead).status).toBe('in_progress')
      // Nothing is being saved any more, and it is still there to say so.
      await expect.poll(() => maySignOut(t), { timeout: 20_000 }).toBe('answered 1')
      await expect(t.page.locator(`[data-bead="${bead}"]`)).toBeVisible()
    })
  })
})

const WM_QUERYENDSESSION = 0x11
const WM_ENDSESSION = 0x16

// What Windows asks each window before it goes. 0 is no.
const maySignOut = (t: TestApp): Promise<string> => send(t, WM_QUERYENDSESSION)

// Sends the window a message as Windows does, with nothing in it: for WM_ENDSESSION, that it stays.
async function send({ app }: TestApp, message: number): Promise<string> {
  const handle = await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].getNativeWindowHandle().readBigUInt64LE().toString()
  )
  const script = `$ProgressPreference = 'SilentlyContinue'
Add-Type -Namespace Untai -Name Windows -MemberDefinition @'
[DllImport("user32.dll")] public static extern IntPtr SendMessageTimeoutW(
  IntPtr window, uint message, IntPtr w, IntPtr l, uint flags, uint timeout, out IntPtr answer);
'@
$answer = [IntPtr]::Zero
$sent = [Untai.Windows]::SendMessageTimeoutW([IntPtr]${handle}, ${message}, [IntPtr]::Zero, [IntPtr]::Zero, 0, 10000, [ref]$answer)
if ($sent -eq [IntPtr]::Zero) { 'no answer' } else { "answered $answer" }`
  const encoded = Buffer.from(script, 'utf16le').toString('base64')
  const args = ['-NoProfile', '-EncodedCommand', encoded]
  return execFileSync('powershell', args, { encoding: 'utf8' }).trim()
}
