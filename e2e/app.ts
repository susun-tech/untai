import { execFileSync } from 'node:child_process'
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron, test, type ElectronApplication, type Page } from '@playwright/test'
import type { Bead, BeadDetail } from '@shared/types'

const ROOT = resolve(__dirname, '..')
export const BACKGROUND = join(__dirname, 'background.cjs')
export const SWITCHES = [
  '--use-mock-keychain',
  // A window behind others gets no animation frames, which a drag needs.
  '--disable-backgrounding-occluded-windows',
  '--disable-renderer-backgrounding',
  '--disable-background-timer-throttling'
]

// A beads project of its own in a scratch folder: tests never touch a real one.
export class Ledger {
  readonly path = realpathSync(mkdtempSync(join(tmpdir(), 'untai-e2e-')))

  constructor() {
    execFileSync('git', ['init', '-q'], { cwd: this.path })
    this.bd('init', '--non-interactive', '--prefix=ldg', '--skip-hooks', '--skip-agents')
  }

  bd(...args: string[]): string {
    return execFileSync('bd', args, { cwd: this.path, encoding: 'utf8', stdio: 'pipe' })
  }

  add(title: string, ...args: string[]): string {
    return (JSON.parse(this.bd('create', `--title=${title}`, '--json', ...args)) as Bead).id
  }

  // A read the app had started can still be finishing in there.
  remove(): void {
    rmSync(this.path, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
  }

  get(id: string): BeadDetail {
    return JSON.parse(this.bd('show', id, '--json', '--include-comments', '--readonly'))[0]
  }
}

export interface TestApp {
  app: ElectronApplication
  page: Page
  close: () => Promise<void>
}

// The windows are kept out of sight (background.cjs) unless Playwright was given --headed.
// `files` are put in its userData folder first, by name.
export async function launch(
  env: Record<string, string> = {},
  files: Record<string, string> = {}
): Promise<TestApp> {
  const dir = mkdtempSync(join(tmpdir(), 'untai-user-'))
  for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text)
  const background = test.info().project.use.headless !== false
  const app = await electron.launch({
    args: [...(background ? ['-r', BACKGROUND] : []), ROOT, `--user-data-dir=${dir}`, ...SWITCHES],
    cwd: ROOT,
    env: { ...(process.env as Record<string, string>), ...env }
  })
  const page = await app.firstWindow()
  // Losing OS focus during a run would end a drag and close menus.
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: true })
  return {
    app,
    page,
    // Whatever a test left typed may go.
    close: async () => {
      await answer({ app }, 'Quit Anyway').catch(() => {})
      await app.close()
      rmSync(dir, { recursive: true, force: true })
    }
  }
}

// Presses Open folder… and answers its dialog, which a test can't click.
export async function chooseFolder({ app, page }: TestApp, folder: string): Promise<void> {
  await app.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = (async () => ({
      canceled: false,
      filePaths: [path]
    })) as typeof dialog.showOpenDialog
  }, folder)
  await page.getByRole('button', { name: 'Open folder…' }).click()
}

type Globals = typeof globalThis & { asked: string[] }

// Answers what the app asks from now on by pressing `buttons`, one for each question, and then by
// going back. Notes the questions.
export const answer = ({ app }: Pick<TestApp, 'app'>, ...buttons: string[]): Promise<void> =>
  app.evaluate(({ dialog }, labels) => {
    const globals = globalThis as Globals
    globals.asked = []
    dialog.showMessageBox = (async (...args: unknown[]) => {
      const options = args.at(-1) as Electron.MessageBoxOptions
      globals.asked.push([options.message, options.detail].join(' '))
      const response = options.buttons?.indexOf(labels.shift() ?? '') ?? -1
      return { response: response < 0 ? (options.cancelId ?? 0) : response, checkboxChecked: false }
    }) as typeof dialog.showMessageBox
  }, buttons)

export const asked = ({ app }: TestApp): Promise<string[]> =>
  app.evaluate(() => (globalThis as Globals).asked)

export const pressInMenu = ({ app }: TestApp, label: string): Promise<void> =>
  app.evaluate(({ Menu }, wanted) => {
    const items = Menu.getApplicationMenu()!.items.flatMap((menu) => menu.submenu?.items ?? [])
    items.find((item) => item.label === wanted)!.click()
  }, label)

export async function openSettings(t: TestApp): Promise<Page> {
  const opened = t.app.waitForEvent('window')
  await pressInMenu(t, 'Settings…')
  return opened
}

// The open bead's texts and its comments are in two tabs.
export const showTab = (page: Page, name: 'Overview' | 'Comments'): Promise<void> =>
  page
    .getByRole('complementary')
    .getByRole('tablist', { name: 'Bead' })
    .getByRole('tab', { name: new RegExp(`^${name}`) })
    .click()
