import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type Locator } from '@playwright/test'
import { Ledger, answer, asked, chooseFolder, launch, type TestApp, showTab } from './app'
import { standIn } from './standIn'

const LOSES = 'Quitting loses what you typed.'

let ledger: Ledger
let bin: string
let bead: string
// What it asks about a comment that isn't sent.
let UNSAVED: string

test.beforeAll(() => {
  ledger = new Ledger()
  bead = ledger.add('Schedule model', '--description=Every plan needs one.')
  UNSAVED = `Quit without saving? You haven’t saved a comment on ${bead}. ${LOSES}`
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

const closeWindow = ({ app }: TestApp): Promise<void> =>
  app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close())
const quit = ({ app }: TestApp): Promise<void> => app.evaluate(({ app }) => app.quit())

// Starts on a new bead.
async function write({ page }: TestApp, title: string): Promise<void> {
  await page.getByRole('button', { name: 'New bead' }).first().click()
  await page.getByRole('textbox', { name: 'Title' }).fill(title)
}

// Leaves the app's next question up until `reply`.
const holdQuestion = ({ app }: TestApp): Promise<void> =>
  app.evaluate(({ dialog }) => {
    const globals = globalThis as Globals
    globals.asked = []
    dialog.showMessageBox = ((...args: unknown[]) => {
      const { message, detail, buttons } = args.at(-1) as Electron.MessageBoxOptions
      globals.asked.push([message, detail].join(' '))
      return new Promise((resolve) => {
        globals.reply = (button) => resolve({ response: buttons!.indexOf(button) })
      })
    }) as typeof dialog.showMessageBox
  })
const reply = ({ app }: TestApp, button: string): Promise<void> =>
  app.evaluate((_electron, label) => (globalThis as Globals).reply(label), button)
type Globals = typeof globalThis & { asked: string[]; reply: (button: string) => void }

const FAILS = 'echo "disk full" >&2; exit 1'

interface Held {
  bd: string
  letGo: () => void
  // Once bd has finished. Asking bd itself again and again would hold it up: it lets one at a time in.
  done: () => Promise<void>
}

// A bd that keeps `command` waiting until it is let go, then does `then`.
function heldBd(name: string, command: string, then = ':'): Held {
  const go = join(bin, `${name}-go`).replaceAll('\\', '/')
  const over = join(bin, `${name}-over`).replaceAll('\\', '/')
  const wait = `until [ -e '${go}' ]; do sleep 0.1; done`
  const real = `bd "$@"; code=$?; : > '${over}'; exit $code`
  const script = `if [ "$1" = ${command} ]; then ${wait}; ${then}; ${real}; fi\nexec bd "$@"`
  return {
    bd: standIn(bin, name, script),
    letGo: () => writeFileSync(go, ''),
    done: () => expect.poll(() => existsSync(over), { timeout: 30_000 }).toBe(true)
  }
}

// A bead of its own is on its way to In progress.
async function whileSaving(
  name: string,
  then: string,
  run: (t: TestApp, bead: string, letGo: () => void, done: Held['done']) => Promise<void>
): Promise<void> {
  const bead = ledger.add(name)
  const { bd, letGo, done } = heldBd(name, 'update', then)
  const t = await launch({ UNTAI_BD: bd })
  try {
    await chooseFolder(t, ledger.path)
    await t.page.locator(`[data-bead="${bead}"]`).focus()
    await t.page.keyboard.press('Shift+ArrowRight')
    const moved = t.page.getByRole('region', { name: 'In progress' })
    await expect(moved.locator(`[data-bead="${bead}"]`)).toBeVisible()
    await run(t, bead, letGo, done)
  } finally {
    letGo()
    await t.close()
  }
}

test.describe('off macOS, where closing the window quits', () => {
  test.skip(process.platform === 'darwin')

  test('it stays until the changes are saved, and asks if it is closed again', async () => {
    await whileSaving('closing', ':', async (t, bead, letGo) => {
      await answer(t)
      await closeWindow(t)
      await closeWindow(t)
      await expect.poll(async () => (await asked(t))[0]).toMatch(/^Untai is still saving/)
      const gone = t.app.waitForEvent('close')
      letGo()
      await gone
      expect(ledger.get(bead).status).toBe('in_progress')
    })
  })

  test('a change that fails as it closes keeps it open to say so', async () => {
    await whileSaving('failing-close', FAILS, async (t, _, letGo) => {
      await closeWindow(t)
      letGo()
      await expect(t.page.getByText('disk full').first()).toBeVisible()
    })
  })
})

test.describe('on a Mac, where closing the window waits too', () => {
  test.skip(process.platform !== 'darwin')
  const windows = (t: TestApp): Promise<number> =>
    t.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)
  test('a change that fails keeps it open to say so', () =>
    whileSaving('mac-fails', FAILS, async (t, _, letGo) => {
      await closeWindow(t)
      letGo()
      await expect(t.page.getByText('disk full').first()).toBeVisible()
    }))
  test('it closes once they are saved', () =>
    whileSaving('mac-works', ':', async (t, bead, letGo) => {
      await answer(t)
      await closeWindow(t)
      await closeWindow(t)
      await expect.poll(async () => (await asked(t))[0]).toMatch(/^Untai is still saving/)
      letGo()
      await expect.poll(() => windows(t)).toBe(0)
      expect(ledger.get(bead).status).toBe('in_progress')
    }))
  test('closed anyway and opened again, nobody is closing it any more', () =>
    whileSaving('mac-anyway', ':', async (t, bead, letGo, done) => {
      await answer(t, 'Close Anyway')
      await closeWindow(t)
      await closeWindow(t)
      await expect.poll(() => windows(t)).toBe(0)

      const opened = t.app.waitForEvent('window')
      await t.app.evaluate(({ app }) => {
        app.emit('activate')
      })
      const again = { ...t, page: await opened }
      const other = new Ledger()
      try {
        await chooseFolder(again, other.path)
        await write(again, 'Half a thought')
        await answer(t)
        letGo()
        await done()
        expect(ledger.get(bead).status).toBe('in_progress')
        await again.page.waitForTimeout(1000)
        expect(await asked(t)).toEqual([])
      } finally {
        await t.close()
        other.remove()
      }
    }))
})

test('a change that has failed already keeps the app open without a question', async () => {
  await whileSaving('failed-first', FAILS, async (t, _, letGo) => {
    await answer(t)
    await quit(t)
    await write(t, 'Half a thought')
    letGo()
    await expect(t.page.getByText('disk full').first()).toBeVisible()
    await t.page.waitForTimeout(1000)
    expect(await asked(t)).toEqual([])
    await quit(t)
    await expect.poll(() => asked(t)).toHaveLength(1)
  })
})

test('the way out of a slow save asks about a text too', async () => {
  await whileSaving('way-out', ':', async (t) => {
    await holdQuestion(t)
    await quit(t)
    await quit(t)
    await expect.poll(async () => (await asked(t))[0]).toMatch(/^Untai is still saving/)
    await write(t, 'Half a thought')
    await reply(t, 'Quit Anyway')
    await expect.poll(async () => (await asked(t))[1]).toMatch(/^Quit without saving/)
    await reply(t, 'Go Back')
    await expect(t.page.getByRole('textbox', { name: 'Title' })).toHaveValue('Half a thought')
  })
})

test('going back calls off a quit that was waiting as well', async () => {
  await whileSaving('called-back', ':', async (t, bead, letGo, done) => {
    await quit(t)
    await write(t, 'Half a thought')
    const dialog = t.page.getByRole('dialog', { name: 'New bead' })
    await holdQuestion(t)
    // However often it is pressed, it is one question.
    for (let presses = 0; presses < 3; presses++) await quit(t)
    await expect.poll(() => asked(t)).toHaveLength(1)
    await reply(t, 'Go Back')
    letGo()
    await done()
    expect(ledger.get(bead).status).toBe('in_progress')
    await dialog.getByRole('button', { name: 'Create bead' }).click()
    await expect(t.page.getByText('Half a thought').first()).toBeVisible()
    await expect.poll(() => maySignOut(t)).toBe('answered 1')
    expect(await asked(t)).toHaveLength(1)
  })
})

test.describe('as Windows shuts down', () => {
  test('it waits for the changes still being saved', async () => {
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
  })

  test('it stays open if the shutdown is called off meanwhile', async () => {
    test.skip(process.platform !== 'win32')
    await whileSaving('called-off', ':', async (t, bead, letGo, done) => {
      expect(await maySignOut(t)).toBe('answered 0')
      await send(t, WM_ENDSESSION)
      letGo()
      await done()
      expect(ledger.get(bead).status).toBe('in_progress')
      // Nothing is being saved any more, and it is still there to say so.
      await expect.poll(() => maySignOut(t), { timeout: 20_000 }).toBe('answered 1')
      await expect(t.page.locator(`[data-bead="${bead}"]`)).toBeVisible()
    })
  })

  test('called off, it leaves a quit that comes after it alone', async () => {
    test.skip(process.platform !== 'win32')
    await whileSaving('called-off-quit', ':', async (t, _, letGo) => {
      expect(await maySignOut(t)).toBe('answered 0')
      await send(t, WM_ENDSESSION)
      // An open bead has no comment box until it is read, which waits for the change.
      await write(t, 'Half a thought')
      // A second question would be answered with Go Back, and the app would stay.
      await answer(t, 'Quit Anyway')
      const gone = t.app.waitForEvent('close')
      await quit(t)
      await expect.poll(() => asked(t)).toHaveLength(1)
      letGo()
      await gone
    })
  })

  test('it asks before it loses what is typed, and only then', async () => {
    await withBead(async (t, comment) => {
      const running = t.app.process()
      await answer(t)
      expect(await maySignOut(t)).toBe('answered 1')
      await comment.fill('Half a thought')
      for (const times of [1, 2]) {
        expect(await maySignOut(t)).toBe('answered 0')
        await expect.poll(() => asked(t)).toEqual(Array(times).fill(UNSAVED))
      }
      await expect(comment).toHaveValue('Half a thought')
      await answer(t, 'Quit Anyway')
      const gone = t.app.waitForEvent('close')
      expect(await maySignOut(t)).toBe('answered 0')
      await gone
      await expect.poll(() => running.exitCode).toBe(1)
    })
  })
})

test.describe('with something typed and not saved', () => {
  test('quitting asks once, and only if it would be lost', async () => {
    await withBead(async (t, comment) => {
      await answer(t)
      await comment.fill('Half a thought')
      await quit(t)
      await expect.poll(() => asked(t)).toEqual([UNSAVED])
      await expect(comment).toHaveValue('Half a thought')

      // Neither spaces nor a text open and as it was are anything to lose.
      await comment.fill('  ')
      await showTab(t.page, 'Overview')
      await t.page.getByRole('button', { name: 'Edit description' }).click()
      const description = t.page.getByRole('textbox', { name: 'Description' })
      await expect(description).toHaveValue('Every plan needs one.')
      await expect.poll(() => maySignOut(t)).toBe('answered 1')

      await description.fill('Every plan needs two.')
      await showTab(t.page, 'Comments')
      await comment.fill('Half a thought')
      await t.page.getByRole('button', { name: 'Edit title' }).click()
      await t.page.getByRole('textbox', { name: 'Title' }).fill('Schedule models')
      await answer(t)
      await quit(t)
      const three = `a comment on ${bead}, the description of ${bead} and the title of ${bead}`
      await expect
        .poll(() => asked(t))
        .toEqual([`Quit without saving? You haven’t saved ${three}. ${LOSES}`])

      // A second question would be answered with Go Back, and the app would stay.
      await answer(t, 'Quit Anyway')
      const gone = t.app.waitForEvent('close')
      await quit(t)
      await gone
      expect(ledger.get(bead)).toMatchObject({
        title: 'Schedule model',
        description: 'Every plan needs one.'
      })
    })
  })

  test('a bead being written counts until it is created or let go', async () => {
    await withBead(async (t) => {
      await t.page.getByRole('button', { name: 'New bead' }).first().click()
      const dialog = t.page.getByRole('dialog', { name: 'New bead' })
      await dialog.getByRole('textbox', { name: 'Description' }).fill('Half a thought')
      await answer(t)
      await quit(t)
      await expect
        .poll(() => asked(t))
        .toEqual([`Quit without saving? You haven’t saved a new bead. ${LOSES}`])
      await answer(t, 'Discard')
      await dialog.getByRole('button', { name: 'Cancel' }).click()
      await expect(dialog).toHaveCount(0)
      await expect.poll(() => maySignOut(t)).toBe('answered 1')
    })
  })

  test('closing the window asks too', async () => {
    const mac = process.platform === 'darwin'
    await withBead(async (t, comment) => {
      await answer(t)
      await comment.fill('Half a thought')
      await closeWindow(t)
      const closing = `Close without saving? You haven’t saved a comment on ${bead}. Closing the window loses what you typed.`
      await expect.poll(() => asked(t)).toEqual([mac ? closing : UNSAVED])
      await expect(comment).toHaveValue('Half a thought')
      await answer(t, mac ? 'Close Anyway' : 'Quit Anyway')
      if (!mac) {
        const gone = t.app.waitForEvent('close')
        await closeWindow(t)
        await gone
        return
      }
      const windows = (): Promise<number> =>
        t.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)
      await closeWindow(t)
      await expect.poll(windows).toBe(0)
      // The app is still running, and has nothing more to lose.
      await answer(t)
      const opened = t.app.waitForEvent('window')
      await t.app.evaluate(({ app }) => {
        app.emit('activate')
      })
      await opened
      await closeWindow(t)
      await expect.poll(windows).toBe(0)
      expect(await asked(t)).toEqual([])
    })
  })

  test('a page that has crashed has nothing left to ask about', async () => {
    await withBead(async (t, comment) => {
      await comment.fill('Half a thought')
      await expect.poll(() => maySignOut(t)).toBe('answered 0')
      await answer(t)
      await t.app.evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows()[0].webContents.forcefullyCrashRenderer()
      )
      await expect.poll(() => maySignOut(t)).toBe('answered 1')
      const gone = t.app.waitForEvent('close')
      await quit(t)
      await gone
    })
  })

  test('a comment on its way is waited for, and asked about as soon as it fails', async () => {
    const { bd, letGo } = heldBd('comment', 'comments', FAILS)
    // Reading everything back takes its time.
    const slow = standIn(
      bin,
      'slow-list',
      `if [ "$1" = list ]; then sleep 3; fi\nexec "${bd}" "$@"`
    )
    await withBead(
      async (t, comment) => {
        await answer(t)
        await comment.fill('A whole thought')
        await t.page.getByRole('button', { name: 'Comment', exact: true }).click()
        await expect(t.page.getByRole('button', { name: 'Adding…' })).toBeVisible()
        await expect(comment).not.toBeEditable()
        await quit(t)
        letGo()
        await expect(t.page.getByText('disk full').first()).toBeVisible()
        expect(await asked(t)).toEqual([])
        await quit(t)
        await expect.poll(() => asked(t)).toEqual([UNSAVED])
        await expect(comment).toHaveValue('A whole thought')
      },
      { UNTAI_BD: slow }
    )
  })

  test('a comment that fails while the question is up keeps the app open', async () => {
    const { bd, letGo } = heldBd('meanwhile', 'comments', FAILS)
    await withBead(
      async (t, comment) => {
        await comment.fill('A whole thought')
        await t.page.getByRole('button', { name: 'Comment', exact: true }).click()
        await expect(t.page.getByRole('button', { name: 'Adding…' })).toBeVisible()
        await showTab(t.page, 'Overview')
        await t.page.getByRole('button', { name: 'Edit description' }).click()
        await t.page.getByRole('textbox', { name: 'Description' }).fill('Every plan needs two.')
        await holdQuestion(t)
        await quit(t)
        const only = `Quit without saving? You haven’t saved the description of ${bead}. ${LOSES}`
        await expect.poll(() => asked(t)).toEqual([only])
        letGo()
        await expect(t.page.getByText('disk full').first()).toBeVisible()
        await reply(t, 'Quit Anyway')
        // Still there, with both to lose.
        await answer(t)
        await quit(t)
        await expect.poll(async () => (await asked(t))[0]).toContain(`a comment on ${bead} and`)
        await showTab(t.page, 'Comments')
        await expect(comment).toHaveValue('A whole thought')
      },
      { UNTAI_BD: bd }
    )
  })

  test('a comment sent as the app quits is saved first', async () => {
    const { bd, letGo } = heldBd('sent', 'comments')
    await withBead(
      async (t, comment) => {
        await answer(t)
        await comment.fill('A whole thought')
        await t.page.getByRole('button', { name: 'Comment', exact: true }).click()
        await expect(t.page.getByRole('button', { name: 'Adding…' })).toBeVisible()
        const gone = t.app.waitForEvent('close')
        await quit(t)
        letGo()
        await gone
        expect(ledger.get(bead).comments?.map(({ text }) => text)).toEqual(['A whole thought'])
      },
      { UNTAI_BD: bd }
    )
  })
})

// The app with the bead open, and its comment box.
async function withBead(
  run: (t: TestApp, comment: Locator) => Promise<void>,
  env: Record<string, string> = {}
): Promise<void> {
  const t = await launch(env)
  try {
    await chooseFolder(t, ledger.path)
    await t.page.locator(`[data-bead="${bead}"]`).dblclick()
    await showTab(t.page, 'Comments')
    const comment = t.page.getByRole('textbox', { name: 'Add a comment' })
    await expect(comment).toBeVisible()
    await run(t, comment)
  } finally {
    await t.close()
  }
}

const WM_QUERYENDSESSION = 0x11
const WM_ENDSESSION = 0x16

// What Windows asks each window before it goes. 0 is no. Elsewhere Electron's event for it stands in.
const maySignOut = (t: TestApp): Promise<string> =>
  process.platform === 'win32'
    ? send(t, WM_QUERYENDSESSION)
    : t.app.evaluate(({ BrowserWindow }) => {
        let may = 1
        const event = { preventDefault: () => void (may = 0) }
        BrowserWindow.getAllWindows()[0].emit('query-session-end', event)
        return `answered ${may}`
      })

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
