import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { expect, test, type Locator } from '@playwright/test'
import type { Api } from '@shared/api'
import type { Bead, BeadDetail, Change } from '@shared/types'
import { launch, type TestApp } from './app'

declare global {
  interface Window {
    api: Api
  }
}

// Needs a Linux in WSL that .github/windows/wsl.sh has set up, by name. UNTAI_WSL can put something
// else in the place of wsl.exe, for trying this elsewhere.
const DISTRO = process.env.UNTAI_TEST_WSL ?? ''
const WSL = process.env.UNTAI_WSL || 'wsl.exe'
const HOME = '/home/aisyah'
const FOLDER = `${HOME}/kedai "satu"/app`
const inWindows = (path: string): string =>
  `\\\\wsl.localhost\\${DISTRO}${path.replaceAll('/', '\\')}`

test.skip(!DISTRO, 'Needs WSL')
test.describe.configure({ mode: 'serial' })

const inLinux = (...program: string[]): string =>
  execFileSync(WSL, ['-d', DISTRO, '--cd', '/', '--exec', ...program], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe']
  })
const sh = (script: string, ...args: string[]): string =>
  inLinux('/bin/sh', '-c', `set -e; ${script}`, 'sh', ...args)
const bd = (...args: string[]): string =>
  sh('cd "$1"; shift; exec ~/.tools/bin/bd "$@"', FOLDER, ...args)
const add = (title: string): string =>
  (JSON.parse(bd('create', `--title=${title}`, '--json')) as Bead).id
const get = (id: string): BeadDetail =>
  (JSON.parse(bd('show', id, '--json', '--include-comments', '--readonly')) as BeadDetail[])[0]
// Whether what watches the project for the app is running.
const watching = (): boolean =>
  sh('ps -eo args | grep "[e]mbeddeddolt/ -type f" || true').trim() !== ''

let t: TestApp
let model: string

const card = (id: string): Locator => t.page.locator(`[data-bead="${id}"]`)

// Presses the button, and answers its dialog.
async function chooseInWsl(folder: string): Promise<void> {
  await t.app.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = (async (...args: unknown[]) => {
      Object.assign(globalThis, { options: args.at(-1) })
      return { canceled: false, filePaths: [path] }
    }) as typeof dialog.showOpenDialog
  }, inWindows(folder))
  await t.page.getByRole('button', { name: 'Open folder in WSL…' }).click()
}

// Where the dialog would have started.
const startedAt = (): Promise<string | undefined> =>
  t.app.evaluate(
    () => (globalThis as unknown as { options: Electron.OpenDialogOptions }).options.defaultPath
  )

test.beforeAll(async () => {
  test.setTimeout(180_000)
  sh('rm -rf "$1"; mkdir -p "$1/src"; cd "$1"; git init -q', FOLDER)
  bd('init', '--non-interactive', '--prefix=ked', '--skip-hooks', '--skip-agents')
  model = add('Schedule model')
  t = await launch()
})

test.afterAll(async () => {
  await t?.close()
})

test('says so when bd isn’t in there, and finds it once it is', async () => {
  const alert = t.page.getByRole('main').getByRole('alert')
  sh('mv ~/.tools/bin/bd ~/bd.away')
  try {
    await chooseInWsl(FOLDER)
    // WSL can take a while to start.
    await expect(alert).toContainText(`could not find it in ${DISTRO}`, { timeout: 40_000 })
  } finally {
    sh('mv ~/bd.away ~/.tools/bin/bd')
  }
  await chooseInWsl(`${HOME}/nowhere`)
  await expect(alert).toHaveText(`${inWindows(`${HOME}/nowhere`)} is no longer there.`)
})

test('opens from a folder inside the project, starting from the user’s own', async () => {
  await chooseInWsl(`${FOLDER}/src`)
  await expect(card(model)).toBeVisible()
  const start = await startedAt()
  expect(start).toBe(inWindows(HOME))
  if (process.platform === 'win32') expect(existsSync(start!)).toBe(true)
  const [project] = await t.page.evaluate(() => window.api.projects.list())
  expect(project).toMatchObject({ path: inWindows(FOLDER), name: 'app', prefix: 'ked' })
  expect(await t.page.evaluate((path) => window.api.projects.me(path), project.path)).toBe(
    'Aisyah binti Omar'
  )
})

test('text gets to bd as it was written', async () => {
  const path = inWindows(FOLDER)
  const title = String.raw`--It's "50%" of $HOME \"now\" & C:\new\ *.tsx — ñ 日本 \ `.trim()
  const text = `- a list\n\n\`\`\`sh\necho "$PATH" \\\n  %PATH% 'x'\n\`\`\`\n日本 \\\\`
  const id = await t.page.evaluate(
    ([project, title, description]) =>
      window.api.beads.create(project, {
        title,
        type: 'bug',
        priority: 1,
        description,
        parent: null
      }),
    [path, title, text]
  )
  const change = (to: Change['to']): Promise<unknown> =>
    t.page.evaluate(({ project, changes }) => window.api.beads.change(project, changes), {
      project: path,
      changes: [{ ids: [id], to }]
    })
  await change({ field: 'acceptance_criteria', value: text, from: '' })
  await change({ field: 'label', value: 'say "hi", you', on: true })
  await t.page.evaluate(
    ([project, bead, comment]) => window.api.beads.comment(project, bead, comment),
    [path, id, text]
  )
  const bead = get(id)
  expect(bead).toMatchObject({
    title,
    description: text,
    acceptance_criteria: text,
    labels: ['say "hi", you'],
    created_by: 'Aisyah binti Omar'
  })
  expect(bead.comments?.map((comment) => comment.text)).toEqual([text])
  await expect(card(id)).toContainText(title)
})

test('what bd refuses comes back in its own words', async () => {
  const blocked = add('Blocked')
  bd('dep', 'add', blocked, model)
  const refused = await t.page.evaluate(
    ([project, id]) =>
      window.api.beads.change(project, [{ ids: [id], to: { field: 'status', value: 'closed' } }]),
    [inWindows(FOLDER), blocked]
  )
  expect(refused).toHaveLength(1)
  expect(refused[0]).toMatchObject({ id: blocked, reason: expect.stringContaining(model) })
})

test('changes made in a terminal there show by themselves, and reading sets nothing off', async () => {
  const { page } = t
  await page.evaluate(() => {
    const seen = Object.assign(window, { told: 0 })
    window.api.onChanged(() => seen.told++)
  })
  const told = (): Promise<number> =>
    page.evaluate(() => (window as unknown as { told: number }).told)
  bd('label', 'add', model, 'backend')
  await expect(card(model)).toContainText('backend')
  await page.waitForTimeout(6000)
  const before = await told()
  bd('list')
  bd('show', model)
  await page.evaluate((path) => window.api.beads.load(path), inWindows(FOLDER))
  await page.waitForTimeout(6000)
  expect(await told()).toBe(before)
})

test('goes on showing them after WSL was shut down', async () => {
  expect(watching()).toBe(true)
  if (process.platform === 'win32') execFileSync(WSL, ['--terminate', DISTRO])
  else sh('pkill -f "[e]mbeddeddolt/ -type f"')
  await expect.poll(watching).toBe(false)
  await t.page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await expect.poll(watching, { timeout: 60_000 }).toBe(true)
  await t.page.waitForTimeout(3000)
  bd('label', 'add', model, 'again')
  await expect(card(model)).toContainText('again')
})

test('syncs with the git in there', async () => {
  sh(
    'rm -rf ~/remote.git; git init -q --bare ~/remote.git; cd "$1"; git commit -q --allow-empty -m Start; git push -q ~/remote.git HEAD:main',
    FOLDER
  )
  bd('dolt', 'remote', 'add', 'origin', `git+file://${HOME}/remote.git`)
  const result = await t.page.evaluate(
    (path) => window.api.beads.sync(path, false),
    inWindows(FOLDER)
  )
  expect(result.status).toBe('synced')
  expect(sh('git -C ~/remote.git for-each-ref')).toContain('refs/dolt/data')
})

test('leaves nothing running in there', async () => {
  expect(watching()).toBe(true)
  await t.close()
  await expect.poll(watching).toBe(false)
})
