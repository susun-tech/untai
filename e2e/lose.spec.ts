// What is typed outlives a bd that fails, and isn't dropped without asking.
import { cpSync, existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { setTimeout as pause } from 'node:timers/promises'
import { expect, test, type Locator } from '@playwright/test'
import type { Api } from '@shared/api'
import type { Bead } from '@shared/types'
import { Ledger, answer, asked, chooseFolder, launch, type TestApp, showTab } from './app'
import { standIn } from './standIn'

const DISCARD = 'Discard this bead? It hasn’t been created. Discarding it loses what you typed.'

let ledger: Ledger
let other: Ledger
let bead: string
let bin: string

test.beforeAll(() => {
  ledger = new Ledger()
  bead = ledger.add('Schedule model')
  other = new Ledger()
  other.add('Elsewhere')
  bin = mkdtempSync(join(tmpdir(), 'untai-bd-'))
})

test.afterAll(() => {
  ledger?.remove()
  other?.remove()
  if (bin) rmSync(bin, { recursive: true, force: true })
})

// A bd whose `command` waits until it is let go, then fails until it is mended.
function brokenBd(
  name: string,
  command: string
): { env: Record<string, string>; letGo: () => void; mend: () => void } {
  const file = (what: string): string => join(bin, `${name}-${what}`).replaceAll('\\', '/')
  const go = file('go')
  const mended = file('mended')
  const wait = `until [ -e '${go}' ]; do sleep 0.1; done`
  const fail = `[ -e '${mended}' ] || { echo "disk full" >&2; exit 1; }`
  const script = `if [ "$1" = ${command} ]; then ${wait}; ${fail}; fi\nexec bd "$@"`
  return {
    env: { UNTAI_BD: standIn(bin, name, script) },
    letGo: () => writeFileSync(go, ''),
    mend: () => writeFileSync(mended, '')
  }
}

const card = ({ page }: TestApp, id = bead): Locator => page.locator(`[data-bead="${id}"]`)
const panel = ({ page }: TestApp): Locator => page.getByRole('complementary', { name: bead })
const dialogOf = ({ page }: TestApp): Locator => page.getByRole('dialog', { name: 'New bead' })
const titled = (title: string): Bead[] =>
  (JSON.parse(ledger.bd('list', '--all', '--json', '--readonly')) as Bead[]).filter(
    (one) => one.title === title
  )

async function inProject(
  { env, letGo }: { env: Record<string, string>; letGo?: () => void },
  run: (t: TestApp) => Promise<void>
): Promise<void> {
  const t = await launch(env)
  try {
    await chooseFolder(t, ledger.path)
    await expect(card(t)).toBeVisible()
    await answer(t)
    await run(t)
  } finally {
    // Or it would wait to quit, if the test failed before it did this.
    letGo?.()
    await t.close()
  }
}

async function write(t: TestApp, title: string, description = ''): Promise<Locator> {
  await t.page.getByRole('button', { name: 'New bead' }).first().click()
  const dialog = dialogOf(t)
  await dialog.getByRole('textbox', { name: 'Title' }).fill(title)
  await dialog.getByRole('textbox', { name: 'Description' }).fill(description)
  return dialog
}

test('a bead that can’t be created stays in the dialog, which says why', async () => {
  const bd = brokenBd('create', 'create')
  const { letGo, mend } = bd
  letGo()
  await inProject(bd, async (t) => {
    const dialog = await write(t, 'Written with care', 'At length')
    await dialog.getByRole('button', { name: 'Create bead' }).click()
    await expect(dialog.getByRole('alert')).toContainText('disk full')
    const title = dialog.getByRole('textbox', { name: 'Title' })
    await expect(title).toHaveValue('Written with care')
    await expect(title).toBeFocused()
    await expect(dialog.getByRole('textbox', { name: 'Description' })).toHaveValue('At length')
    mend()
    await dialog.getByRole('button', { name: 'Create bead' }).click()
    await expect(dialog).toHaveCount(0)
    await expect(t.page.getByText('Written with care').first()).toBeVisible()
    expect(await asked(t)).toEqual([])
  })
  expect(titled('Written with care')).toHaveLength(1)
})

test('closed before bd answers, the dialog is free, and gets back what wasn’t created', async () => {
  const bd = brokenBd('create-later', 'create')
  const { letGo } = bd
  await inProject(bd, async (t) => {
    const dialog = await write(t, 'The first')
    await dialog.getByRole('button', { name: 'Create bead' }).click()
    await expect(dialog.getByRole('button', { name: 'Creating…' })).toBeVisible()
    await t.page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)

    await write(t, 'The second')
    letGo()
    await expect(t.page.getByText('What you typed is under New bead.').first()).toBeVisible()
    await expect(dialog.getByRole('textbox', { name: 'Title' })).toHaveValue('The second')
    // Both count.
    await t.app.evaluate(({ app }) => app.quit())
    await expect.poll(async () => (await asked(t))[0]).toMatch(/a new bead/)
    expect((await asked(t))[0]).toContain('a bead that wasn’t created')
    await answer(t, 'Discard')
    await dialog.getByRole('button', { name: 'Cancel' }).click()
    await expect(dialog).toHaveCount(0)
    await t.page.getByRole('button', { name: 'New bead' }).first().click()
    await expect(dialog.getByRole('textbox', { name: 'Title' })).toHaveValue('The first')
  })
})

test('Escape and Cancel ask before they drop a bead, unless nothing is written', async () => {
  await inProject({ env: {} }, async (t) => {
    const dialog = await write(t, '  ')
    await t.page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    expect(await asked(t)).toEqual([])

    await write(t, 'Half a thought')
    // Search would take its place.
    await t.page.keyboard.press('ControlOrMeta+k')
    await expect(dialog.getByRole('textbox', { name: 'Title' })).toHaveValue('Half a thought')
    await t.page.keyboard.press('Escape')
    await expect.poll(() => asked(t)).toEqual([DISCARD])
    await dialog.getByRole('button', { name: 'Cancel' }).click()
    await expect.poll(() => asked(t)).toEqual([DISCARD, DISCARD])
    await expect(dialog.getByRole('textbox', { name: 'Title' })).toHaveValue('Half a thought')

    await answer(t, 'Discard')
    await t.page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    await t.page.getByRole('button', { name: 'New bead' }).first().click()
    await expect(dialog.getByRole('textbox', { name: 'Title' })).toHaveValue('')
  })
})

test('a title that can’t be saved comes back to be tried again', async () => {
  const bd = brokenBd('title', 'update')
  const { letGo, mend } = bd
  await inProject(bd, async (t) => {
    await card(t).dblclick()
    const field = panel(t).getByRole('textbox', { name: 'Title' })
    await panel(t).getByRole('button', { name: 'Edit title' }).click()
    await field.fill('Model of schedules')
    await t.page.keyboard.press('Enter')
    await expect(panel(t).getByRole('heading', { level: 1 })).toHaveText('Model of schedules')
    letGo()
    await expect(t.page.getByText('disk full').first()).toBeVisible()
    await expect(field).toHaveValue('Model of schedules')
    await expect(field).toBeFocused()
    await expect(card(t)).toContainText('Schedule model')

    // It is kept with the panel closed too, and counts as unsaved.
    await panel(t).getByRole('button', { name: 'Close' }).click()
    // Leaving the field tried once more. A quit before that fails only stays.
    await expect
      .poll(async () => {
        await t.app.evaluate(({ app }) => app.quit())
        return (await asked(t)).join()
      })
      .toContain(`the title of ${bead}`)
    await card(t).dblclick()
    await expect(field).toHaveValue('Model of schedules')
    mend()
    await field.press('Enter')
    await expect.poll(() => titled('Model of schedules').length, { timeout: 30_000 }).toBe(1)
    await expect(card(t)).toContainText('Model of schedules')
    await expect(field).toHaveCount(0)
  })
  ledger.bd('update', bead, '--title=Schedule model')
})

test('a title changed elsewhere while it is edited is only replaced by Enter', async () => {
  const id = ledger.add('First come')
  await inProject({ env: {} }, async (t) => {
    const aside = t.page.getByRole('complementary', { name: id })
    const field = aside.getByRole('textbox', { name: 'Title' })
    await card(t, id).dblclick()
    await aside.getByRole('button', { name: 'Edit title' }).click()
    await field.fill('Mine')
    ledger.bd('update', id, '--title=Theirs')
    await expect(aside.getByRole('alert')).toContainText('“Theirs”', { timeout: 20_000 })
    await showTab(t.page, 'Comments')
    await aside.getByRole('textbox', { name: 'Add a comment' }).click()
    await expect(field).toHaveValue('Mine')
    expect(ledger.get(id).title).toBe('Theirs')
    await field.press('Enter')
    await expect.poll(() => ledger.get(id).title, { timeout: 30_000 }).toBe('Mine')
  })
})

test('a title taken back before bd refuses it doesn’t return', async () => {
  const bd = brokenBd('undone', 'update')
  const { letGo } = bd
  await inProject(bd, async (t) => {
    await card(t).dblclick()
    const edit = panel(t).getByRole('button', { name: 'Edit title' })
    await edit.click()
    await panel(t).getByRole('textbox', { name: 'Title' }).fill('A mistake')
    await t.page.keyboard.press('Enter')
    await expect(edit).toBeDisabled()
    await expect(edit).toBeFocused()
    await t.page.keyboard.press('ControlOrMeta+z')
    await expect(panel(t).getByRole('heading', { level: 1 })).toHaveText('Schedule model')
    letGo()
    await expect(t.page.getByText('disk full').first()).toBeVisible()
    await expect(edit).toBeEnabled()
    await expect(panel(t).getByRole('textbox', { name: 'Title' })).toHaveCount(0)
    // Undoing it fails too, and a quit before that stays. This is saved after it.
    await showTab(t.page, 'Comments')
    const comment = panel(t).getByRole('textbox', { name: 'Add a comment' })
    await comment.fill('That was a mistake')
    await comment.press('ControlOrMeta+Enter')
    await expect(comment).toHaveValue('', { timeout: 20_000 })
  })
})

// The menu's Open folder…, which a test can't answer by clicking.
async function switchTo(t: TestApp, folder: string): Promise<void> {
  await t.app.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = (async () => ({
      canceled: false,
      filePaths: [path]
    })) as typeof dialog.showOpenDialog
  }, folder)
  await t.page.getByRole('button', { name: /^Project: / }).click()
  await t.page.getByRole('menuitem', { name: 'Open folder…' }).click()
}

async function showAll(t: TestApp): Promise<void> {
  await t.page.getByRole('button', { name: /^Project: / }).click()
  await t.page.getByRole('menuitem', { name: 'All projects' }).click()
}

const LEAVE = (): string =>
  `Leave this project without saving? You haven’t saved a comment on ${bead}. Leaving loses what you typed.`

test('leaving a project asks about what is typed, and going back changes nothing', async () => {
  await inProject({ env: {} }, async (t) => {
    await card(t).dblclick()
    await showTab(t.page, 'Comments')
    const comment = panel(t).getByRole('textbox', { name: 'Add a comment' })
    await comment.fill('Half a thought')
    await switchTo(t, other.path)
    await expect.poll(() => asked(t), { timeout: 20_000 }).toEqual([LEAVE()])
    await showAll(t)
    await expect.poll(() => asked(t)).toEqual([LEAVE(), LEAVE()])
    await expect(comment).toHaveValue('Half a thought')
    // One that wasn't opened isn't among the recent ones. Windows can write the folder above it two ways.
    const recent = await t.page.evaluate(() =>
      (window as unknown as { api: Api }).api.projects.list()
    )
    expect(recent.map(({ path }) => basename(path))).toEqual([basename(ledger.path)])
    // A folder that has no beads is refused before it gets to ask.
    await switchTo(t, bin)
    await expect(t.page.getByText('Couldn’t open that project').first()).toBeVisible()
    expect(await asked(t)).toHaveLength(2)

    // It still hears of what changes here.
    const id = ledger.add('Made in a terminal')
    await expect(card(t, id)).toBeVisible({ timeout: 20_000 })

    await answer(t, 'Leave Anyway')
    await switchTo(t, other.path)
    await expect(t.page.getByText('Elsewhere').first()).toBeVisible({ timeout: 20_000 })
    expect(await asked(t)).toEqual([LEAVE()])
    await showAll(t)
    await expect(t.page.getByRole('heading', { name: 'Choose a project' })).toBeVisible()
    expect(await asked(t)).toHaveLength(1)
  })
})

test('what was left behind on its way isn’t asked about again', async () => {
  const bd = brokenBd('left', 'comments')
  const { letGo, mend } = bd
  mend()
  await inProject(bd, async (t) => {
    await card(t).dblclick()
    await showTab(t.page, 'Comments')
    const comment = panel(t).getByRole('textbox', { name: 'Add a comment' })
    await comment.fill('Left behind')
    await comment.press('ControlOrMeta+Enter')
    await expect(comment).not.toBeEditable()
    await answer(t, 'Leave Anyway')
    // Both wait, and only the last of them opens.
    await switchTo(t, other.path)
    await showAll(t)
    await expect(t.page.getByRole('heading', { name: 'Choose a project' })).toBeVisible({
      timeout: 20_000
    })
    expect(await asked(t)).toHaveLength(1)
    await t.page.getByRole('button', { name: 'Open folder…' }).click()
    await expect(t.page.getByText('Elsewhere').first()).toBeVisible({ timeout: 20_000 })
    expect(await asked(t)).toHaveLength(1)
    letGo()
  })
  expect(ledger.get(bead).comments?.map(({ text }) => text)).toContain('Left behind')
})

test('a comment saved late doesn’t clear one being written in a copy of the project', async () => {
  const bd = brokenBd('copy', 'comments')
  bd.mend()
  const copy = join(mkdtempSync(join(tmpdir(), 'untai-copy-')), 'copy')
  cpSync(ledger.path, copy, { recursive: true })
  try {
    await inProject(bd, async (t) => {
      await card(t).dblclick()
      await showTab(t.page, 'Comments')
      const comment = panel(t).getByRole('textbox', { name: 'Add a comment' })
      await comment.fill('In the first')
      await comment.press('ControlOrMeta+Enter')
      await expect(comment).not.toBeEditable()
      await answer(t, 'Leave Anyway')
      await switchTo(t, copy)
      await expect(t.page.getByRole('button', { name: 'Project: copy' })).toBeVisible({
        timeout: 20_000
      })
      await card(t).dblclick()
      await showTab(t.page, 'Comments')
      await comment.fill('In the copy')
      bd.letGo()
      const said = (): string[] | undefined => ledger.get(bead).comments?.map(({ text }) => text)
      await expect.poll(said, { timeout: 20_000 }).toContain('In the first')
      await t.page.waitForTimeout(1500)
      await expect(comment).toHaveValue('In the copy')
    })
  } finally {
    rmSync(dirname(copy), { recursive: true, force: true })
  }
})

test('leaving waits a moment for a comment on its way, then asks', async () => {
  const over = join(bin, 'comment-over').replaceAll('\\', '/')
  const go = join(bin, 'comment-go').replaceAll('\\', '/')
  const wait = `until [ -e '${go}' ]; do sleep 0.1; done; : > '${over}'`
  const slow = standIn(bin, 'comment', `if [ "$1" = comments ]; then ${wait}; fi\nexec bd "$@"`)
  await inProject({ env: { UNTAI_BD: slow }, letGo: () => writeFileSync(go, '') }, async (t) => {
    await card(t).dblclick()
    await showTab(t.page, 'Comments')
    const comment = panel(t).getByRole('textbox', { name: 'Add a comment' })
    await comment.fill('Said in time')
    await comment.press('ControlOrMeta+Enter')
    await showAll(t)
    await expect
      .poll(() => asked(t), { timeout: 20_000 })
      .toEqual([
        `Leave this project without saving? Untai is still saving a comment on ${bead}. If that fails, what you typed is lost.`
      ])
    await expect(comment).toHaveValue('Said in time')
    await showAll(t)
    writeFileSync(go, '')
    await expect(t.page.getByRole('heading', { name: 'Choose a project' })).toBeVisible({
      timeout: 20_000
    })
    expect(existsSync(over)).toBe(true)
    expect(await asked(t)).toHaveLength(1)
  })
  expect(ledger.get(bead).comments?.map(({ text }) => text)).toContain('Said in time')
})

test('a quit waits for the answer about a bead, and asks nothing more once it may go', async () => {
  await inProject({ env: {} }, async (t) => {
    await write(t, 'Half a thought')
    // The question stays up until it is answered.
    await t.app.evaluate(({ dialog }) => {
      const globals = globalThis as unknown as { questions: string[]; press: () => void }
      globals.questions = []
      dialog.showMessageBox = ((_window: unknown, { message }: Electron.MessageBoxOptions) => {
        globals.questions.push(message)
        return new Promise((resolve) => {
          globals.press = () => resolve({ response: 1, checkboxChecked: false })
        })
      }) as unknown as typeof dialog.showMessageBox
    })
    const questions = (): Promise<string[]> =>
      t.app.evaluate(() => (globalThis as unknown as { questions: string[] }).questions)
    await t.page.keyboard.press('Escape')
    await expect.poll(questions).toEqual(['Discard this bead?'])
    await t.app.evaluate(({ app }) => app.quit())
    await t.page.waitForTimeout(500)
    expect(await questions()).toEqual(['Discard this bead?'])
    const gone = t.app.waitForEvent('close')
    await t.app.evaluate(() => (globalThis as unknown as { press: () => void }).press())
    await gone
  })
})

test('a quit just after a save fails waits for the page to say what came back', async () => {
  const bd = brokenBd('gap', 'update')
  await inProject(bd, async (t) => {
    await card(t).dblclick()
    await panel(t).getByRole('button', { name: 'Edit title' }).click()
    await panel(t).getByRole('textbox', { name: 'Title' }).fill('Model of schedules')
    await t.page.keyboard.press('Enter')
    await expect(panel(t).getByRole('button', { name: 'Edit title' })).toBeDisabled()
    // The page is too busy to hear that bd has failed.
    await t.page.evaluate(() => {
      setTimeout(() => {
        const until = Date.now() + 3000
        while (Date.now() < until);
      })
    })
    bd.letGo()
    await pause(1500)
    await t.app.evaluate(({ app }) => app.quit())
    await expect.poll(async () => (await asked(t))[0]).toContain(`the title of ${bead}`)
    await expect(panel(t).getByRole('textbox', { name: 'Title' })).toHaveValue('Model of schedules')
  })
})
