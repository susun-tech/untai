import { spawn, type ChildProcess } from 'node:child_process'
import { existsSync, rmSync } from 'node:fs'
import { homedir } from 'node:os'
import { delimiter, join, resolve } from 'node:path'
import { chromium, expect, type Page } from '@playwright/test'
import { BACKGROUND, SWITCHES } from '../e2e/app'

// The built app itself, started as its user would start it, but with its windows out of sight.

const WINDOWS = process.platform === 'win32'
export const ROOT = resolve(__dirname, '..')
// Where the Windows installer puts it.
export const INSTALLED = join(homedir(), 'AppData/Local/Programs/untai')
const APP = WINDOWS
  ? join(INSTALLED, 'Untai.exe')
  : join(ROOT, 'dist/release/mac-arm64/Untai.app/Contents/MacOS/Untai')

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

// The bare PATH an app gets from the Finder. On Windows, one that has bd only the way npm installs it.
function environment(): NodeJS.ProcessEnv {
  const { HOME, USER, TMPDIR, PATH = '' } = process.env
  if (!WINDOWS) return { HOME, USER, TMPDIR, PATH: '/usr/bin:/bin:/usr/sbin:/sbin' }
  const others = Object.entries(process.env).filter(([name]) => name.toUpperCase() !== 'PATH')
  const folders = PATH.split(delimiter).filter((dir) => !existsSync(join(dir, 'bd.exe')))
  return { ...Object.fromEntries(others), PATH: folders.join(delimiter) }
}

export interface Built {
  main: Main
  // The window whose address ends in this.
  pageAt: (hash: string) => Promise<Page>
  // Lets go of the app, which can't quit until then.
  release: () => Promise<void>
}

let child: ChildProcess | undefined
let main: Main | undefined

// Killed before the debugger lets go of it, or one still paused would go on, and show itself. The
// test's own end may never come: Playwright gives up on it at its time limit.
const kill = (): void => void child?.kill('SIGKILL')
process.once('exit', kill)

export async function startBuilt(dir: string): Promise<Built> {
  const args = ['--inspect-brk=0', '--remote-debugging-port=0', `--user-data-dir=${dir}`]
  child = spawn(APP, [...args, ...SWITCHES], {
    cwd: '/',
    env: environment(),
    stdio: ['ignore', 'ignore', 'pipe']
  })
  const pages = addressIn(child, 'DevTools')
  pages.catch(() => undefined)
  main = await Main.connect(await addressIn(child, 'Debugger'))
  await main.hideThenStart()
  const browser = await chromium.connectOverCDP(await pages)
  const context = browser.contexts()[0]
  return {
    main,
    pageAt: async (hash) => {
      const find = (): Page | undefined =>
        context.pages().find((page) => new URL(page.url()).hash === hash)
      await expect.poll(() => find() !== undefined).toBe(true)
      const page = find()!
      const cdp = await context.newCDPSession(page)
      await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: true })
      return page
    },
    release: async () => {
      main?.close()
      await browser.close()
    }
  }
}

export async function stopBuilt(dir: string | undefined): Promise<void> {
  const running = child && child.exitCode === null && child.signalCode === null
  const exited = running && new Promise((done) => child!.on('exit', done))
  kill()
  await exited
  main?.close()
  if (dir) rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
}
