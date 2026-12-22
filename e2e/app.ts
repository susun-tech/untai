import { execFileSync } from 'node:child_process'
import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import type { Bead } from '@shared/types'

const ROOT = resolve(__dirname, '..')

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

  get(id: string): Bead & { description?: string; comments?: { text: string }[] } {
    return JSON.parse(this.bd('show', id, '--json', '--include-comments', '--readonly'))[0]
  }
}

export interface TestApp {
  app: ElectronApplication
  page: Page
  close: () => Promise<void>
}

export async function launch(env: Record<string, string> = {}): Promise<TestApp> {
  const dir = mkdtempSync(join(tmpdir(), 'untai-user-'))
  const app = await electron.launch({
    args: [
      ROOT,
      `--user-data-dir=${dir}`,
      '--use-mock-keychain',
      // A window behind others gets no animation frames, which a drag needs.
      '--disable-backgrounding-occluded-windows',
      '--disable-renderer-backgrounding',
      '--disable-background-timer-throttling'
    ],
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
    close: async () => {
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
