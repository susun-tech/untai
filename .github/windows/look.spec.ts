import { execFileSync, spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { expect, test } from '@playwright/test'
import { Ledger, chooseFolder, launch, openSettings, type TestApp, showTab } from '../../e2e/app'

// Untai as it looks and answers on a Windows desktop: pictures of the whole screen, and keys pressed
// through Windows itself, which the end-to-end tests don't do.
const OUT = resolve(__dirname, '../../look')

const powershell = (command: string): string =>
  execFileSync('powershell', ['-NoProfile', '-Command', command], { encoding: 'utf8' })
const shoot = (name: string): string =>
  powershell(`Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$all = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$picture = New-Object System.Drawing.Bitmap $all.Width, $all.Height
[System.Drawing.Graphics]::FromImage($picture).CopyFromScreen(0, 0, 0, 0, $picture.Size)
$picture.Save('${join(OUT, name)}.png')`)
const press = (keys: string): string =>
  powershell(`Add-Type -AssemblyName System.Windows.Forms
[System.Windows.Forms.SendKeys]::SendWait('${keys}')`)

const said: string[] = []
const say = (line: string): void => {
  said.push(line)
  console.log(`LOOK ${line}`)
}

function fill(ledger: Ledger): string {
  const epic = ledger.add('Checkout and payments', '--type=epic', '--priority=0')
  const card = ledger.add(
    'Take card payments',
    `--parent=${epic}`,
    '--priority=0',
    '--labels=payments'
  )
  ledger.add(
    'Show the total before paying',
    `--parent=${epic}`,
    '--assignee=Kumar',
    '--due=2020-01-02'
  )
  ledger.add('Refund part of an order', `--parent=${epic}`, `--deps=${card}`, '--type=bug')
  const busy = ledger.add('Email a receipt', '--priority=3', '--assignee=Aisyah')
  ledger.bd('update', busy, '--status=in_progress')
  ledger.bd(
    'update',
    card,
    '--description=Every order needs one.\n\n- Visa\n- Mastercard\n\n`total()`'
  )
  ledger.bd('comment', card, 'Ready for a look.')
  return card
}

const bounds = (t: TestApp): Promise<string> =>
  t.app.evaluate(({ BrowserWindow, screen }) => {
    const [window] = BrowserWindow.getAllWindows()
    const { size, scaleFactor } = screen.getPrimaryDisplay()
    return JSON.stringify({
      window: window.getBounds(),
      content: window.getContentSize(),
      size,
      scaleFactor
    })
  })

test('look', async () => {
  mkdirSync(OUT, { recursive: true })
  const ledger = new Ledger()
  const bead = fill(ledger)
  const t = await launch({ BD_ACTOR: '', BEADS_ACTOR: '' })
  const { page } = t
  const card = page.locator(`[data-bead="${bead}"]`)
  try {
    say(`size ${await bounds(t)}`)
    say(`fonts ${await page.evaluate(() => getComputedStyle(document.body).fontFamily)}`)
    shoot('1-start')

    const log = join(OUT, 'consoles.txt')
    const watcher = spawn(
      'powershell',
      [
        '-NoProfile',
        '-ExecutionPolicy',
        'Bypass',
        '-File',
        join(__dirname, 'watch.ps1'),
        '-Seconds',
        '25',
        '-File',
        log
      ],
      { stdio: 'inherit' }
    )
    const watched = new Promise((done) => watcher.on('exit', done))
    await page.waitForTimeout(5000)
    await chooseFolder(t, ledger.path)
    await expect(card).toBeVisible()
    shoot('2-board')
    await page.getByRole('button', { name: 'Refresh' }).click()
    await page.waitForTimeout(1500)

    await page.getByRole('button', { name: 'List', exact: true }).click()
    await card.click()
    shoot('3-list')
    await watched
    say(existsSync(log) ? readFileSync(log, 'utf8').trim() : 'the watcher wrote nothing')

    await card.focus()
    const focused = await page.evaluate(() => document.hasFocus())
    press('+{F10}')
    await page.waitForTimeout(800)
    say(`Shift+F10 (window focused: ${focused}): ${await page.getByRole('menu').count()} menus`)
    shoot('4-shift-f10')
    press('{ESC}')
    await page.waitForTimeout(400)
    say(`after Escape: ${await page.getByRole('menu').count()} menus`)
    await page.getByRole('heading', { name: 'Open' }).first().click({ button: 'right' })
    await page.waitForTimeout(400)
    shoot('5-columns')
    await page.keyboard.press('Escape')

    const zoom = (): Promise<number> =>
      t.app.evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows()[0].webContents.getZoomLevel()
      )
    const zooms = [await zoom()]
    for (const keys of ['^-', '^0', '^=', '^+=', '^0']) {
      press(keys)
      await page.waitForTimeout(400)
      zooms.push(await zoom())
    }
    say(`Ctrl with -, 0, =, + and 0: zoom ${zooms.join(', ')}`)
    expect(zooms).toEqual([0, -0.5, 0, 0.5, 1, 0])

    press('^k')
    await page.waitForTimeout(600)
    say(`Ctrl+K: ${await page.getByRole('combobox', { name: 'Find a bead' }).count()} palette`)
    shoot('6-palette')
    await page.keyboard.press('Escape')

    await card.dblclick()
    await expect(page.getByRole('complementary').getByText('Every order needs one.')).toBeVisible()
    shoot('7-open-bead')
    await showTab(page, 'Comments')
    await expect(page.getByRole('complementary').getByText('Ready for a look.')).toBeVisible()
    shoot('7-comments')
    await page.keyboard.press('Escape')

    press('%')
    await page.waitForTimeout(600)
    say(
      `Alt shows the menu bar: ${await t.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isMenuBarVisible())}`
    )
    shoot('8-alt')
    press('%')

    const settings = await openSettings(t)
    await expect(settings.getByRole('heading', { name: 'Appearance' })).toBeVisible()
    await settings.waitForTimeout(500)
    shoot('9-settings')
    await t.app.evaluate(({ nativeTheme }) => (nativeTheme.themeSource = 'dark'))
    await settings.emulateMedia({ colorScheme: null })
    await page.emulateMedia({ colorScheme: null })
    await page.waitForTimeout(500)
    shoot('10-dark')
  } finally {
    writeFileSync(join(OUT, 'said.txt'), said.join('\n'))
    await t.close()
    ledger.remove()
  }
})
