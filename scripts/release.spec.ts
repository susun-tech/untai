import { spawn, type ChildProcess } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { chromium, expect, test, type Page } from '@playwright/test'
import { BACKGROUND, Ledger, SWITCHES } from '../e2e/app'

// Tries the signed app itself, as the Finder would start it, but with its windows out of sight.

const ROOT = resolve(__dirname, '..')
const APP = join(ROOT, 'dist/release/mac-arm64/Untai.app/Contents/MacOS/Untai')

interface Message {
  id?: number
  method?: string
  params?: { callFrames: { callFrameId: string }[] }
  result?: {
    result: { value?: unknown }
    exceptionDetails?: { exception?: { description?: string }; text: string }
  }
  error?: { message: string }
}

// The main process, over Node's own debugger.
class Main {
  private last = 0
  private readonly waiting = new Map<number, (message: Message) => void>()
  private onPaused: (frame: string) => void = () => undefined
  private readonly paused = new Promise<string>((done) => (this.onPaused = done))

  private constructor(private readonly socket: WebSocket) {
    socket.onmessage = ({ data }) => {
      const message = JSON.parse(String(data)) as Message
      if (message.id) this.waiting.get(message.id)?.(message)
      else if (message.method === 'Debugger.paused')
        this.onPaused(message.params!.callFrames[0].callFrameId)
    }
  }

  static async connect(url: string): Promise<Main> {
    const socket = new WebSocket(url)
    await new Promise((done, failed) => {
      socket.onopen = done
      socket.onerror = failed
    })
    return new Main(socket)
  }

  private async send(method: string, params: object = {}): Promise<unknown> {
    const id = ++this.last
    const { result, error } = await new Promise<Message>((done) => {
      this.waiting.set(id, done)
      this.socket.send(JSON.stringify({ id, method, params }))
    })
    if (error) throw new Error(error.message)
    const thrown = result?.exceptionDetails
    if (thrown) throw new Error(thrown.exception?.description ?? thrown.text)
    return result?.result?.value
  }

  // A finished app takes no `-r`, which is how the other tests load background.cjs. So this one is
  // started paused, before its first line, and goes on only once that file has loaded.
  async hideThenStart(): Promise<void> {
    await this.send('Runtime.enable')
    await this.send('Debugger.enable')
    await this.send('Runtime.runIfWaitingForDebugger')
    const callFrameId = await this.paused
    const expression = `require(${JSON.stringify(BACKGROUND)}); true`
    const loaded = { callFrameId, expression, returnByValue: true }
    if ((await this.send('Debugger.evaluateOnCallFrame', loaded)) !== true)
      throw new Error('Couldn’t hide the app, so it was not started.')
    await this.send('Debugger.resume')
  }

  evaluate(body: string): Promise<unknown> {
    const expression = `(({ app, BrowserWindow, Menu }) => { ${body} })(process.mainModule.require('electron'))`
    return this.send('Runtime.evaluate', { expression, returnByValue: true })
  }

  // The app can't quit while this is connected.
  close(): void {
    this.socket.close()
  }
}

// What the app prints as it starts: where its debugger and its pages can be reached.
function addressIn(child: ChildProcess, label: string): Promise<string> {
  return new Promise((done, failed) => {
    let printed = ''
    child.stderr!.on('data', (data) => {
      printed += String(data)
      const found = new RegExp(`${label} listening on (ws://\\S+)`).exec(printed)
      if (found) done(found[1])
    })
    child.on('exit', () => failed(new Error(`The app quit before it started.\n${printed}`)))
    child.on('error', failed)
  })
}

let ledger: Ledger | undefined
let dir: string | undefined
let child: ChildProcess | undefined
let main: Main | undefined

// Killed before the debugger lets go of it, or one still paused would go on, and show itself. The
// test's own end may never come: Playwright gives up on it at its time limit.
const kill = (): void => void child?.kill('SIGKILL')
process.once('exit', kill)

test.afterEach(async () => {
  const running = child && child.exitCode === null && child.signalCode === null
  const exited = running && new Promise((done) => child!.on('exit', done))
  kill()
  await exited
  main?.close()
  if (dir) rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
  ledger?.remove()
})

test('the built app opens a project, saves a change, and has Settings that work', async () => {
  ledger = new Ledger()
  const bead = ledger.add('Schedule model')
  dir = mkdtempSync(join(tmpdir(), 'untai-release-'))
  const project = { path: ledger.path, name: 'try', prefix: 'ldg', openedAt: 1 }
  writeFileSync(join(dir, 'projects.json'), JSON.stringify([project]))

  const { HOME, USER, TMPDIR } = process.env
  child = spawn(
    APP,
    ['--inspect-brk=0', '--remote-debugging-port=0', `--user-data-dir=${dir}`, ...SWITCHES],
    // The bare PATH an app gets from the Finder.
    {
      cwd: '/',
      env: { HOME, USER, TMPDIR, PATH: '/usr/bin:/bin:/usr/sbin:/sbin' },
      stdio: ['ignore', 'ignore', 'pipe']
    }
  )
  const pages = addressIn(child, 'DevTools')
  pages.catch(() => undefined)
  main = await Main.connect(await addressIn(child, 'Debugger'))
  await main.hideThenStart()
  const browser = await chromium.connectOverCDP(await pages)
  const context = browser.contexts()[0]
  const pageAt = async (hash: string): Promise<Page> => {
    const find = (): Page | undefined =>
      context.pages().find((page) => new URL(page.url()).hash === hash)
    await expect.poll(() => find() !== undefined).toBe(true)
    const page = find()!
    const cdp = await context.newCDPSession(page)
    await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: true })
    return page
  }

  const page = await pageAt('')
  await page.getByRole('list', { name: 'Recent projects' }).getByRole('button').first().click()
  await page.locator(`[data-bead="${bead}"]`).focus()
  await page.keyboard.press('Shift+ArrowRight')
  await expect.poll(() => ledger!.get(bead).status).toBe('in_progress')

  await main.evaluate(`
      const items = Menu.getApplicationMenu().items.flatMap((menu) => menu.submenu?.items ?? [])
      items.find((item) => item.label === 'Settings…').click()
    `)
  const settings = await pageAt('#settings')
  await settings.emulateMedia({ colorScheme: null })
  // Both, since the Mac is already in one of them.
  for (const [name, dark] of [
    ['Dark', true],
    ['Light', false]
  ] as const) {
    await settings.getByRole('combobox', { name: 'Theme' }).click()
    await settings.getByRole('option', { name }).click()
    await expect
      .poll(() => settings.evaluate(() => matchMedia('(prefers-color-scheme: dark)').matches))
      .toBe(dark)
  }

  // The version it was built as, and a real answer from GitHub.
  const { version } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'))
  await settings.getByRole('tab', { name: 'Updates' }).click()
  await expect(settings.getByRole('tabpanel')).toContainText(`Untai ${version}`)
  // More than once if need be: failing here would cost the whole build.
  await expect(async () => {
    await settings.getByRole('button', { name: 'Check now' }).click()
    await expect(settings.getByRole('status')).toHaveText(/^Up to date\.|is available\.$/, {
      timeout: 10_000
    })
  }).toPass({ timeout: 45_000 })

  expect(
    await main.evaluate(`
        const windows = BrowserWindow.getAllWindows()
        return { seen: windows.filter((w) => w.getOpacity() > 0).length, dock: app.dock.isVisible() }
      `)
  ).toEqual({ seen: 0, dock: false })
})
