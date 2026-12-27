// The app's updates: electron-updater, which reads this repository's GitHub releases (`publish` in
// electron-builder.yml), behind the state in updater.ts. Only a packaged build updates itself. It
// checks once the user has said it may, or asks: Check for Updates… in the menu, or Check now in
// Settings. A new version is offered and downloads when the user chooses to, or by itself if they
// have turned that on. It installs when the app quits, or only at Update now if they have turned
// that off. The app never quits unasked.
import { existsSync, readFileSync, writeFileSync } from 'fs'
import { join } from 'path'
import {
  app,
  autoUpdater as systemUpdater,
  BrowserWindow,
  dialog,
  type MessageBoxOptions
} from 'electron'
import { autoUpdater } from 'electron-updater'
import type { UpdateState } from '@shared/types'
import { saved } from './bd'
import { keepText, letTextGo } from './unsaved'
import { createUpdates, type Updates } from './updater'
import {
  getMainWindow,
  hasMainWindow,
  keepWindowsClosed,
  openMainWindow,
  showMainWindow,
  visibleMainWindow
} from './windows'

// UNTAI_UPDATES=1 turns it on in an unpackaged app, for the end-to-end tests, which stand in for
// the library's checks.
const SUPPORTED = app.isPackaged || process.env['UNTAI_UPDATES'] === '1'
const CHECK_EVERY_MS = 6 * 60 * 60 * 1000
const MAC = process.platform === 'darwin'

let updates: Updates | null = null
type Choices = Pick<UpdateState, 'automatic' | 'downloads' | 'installs'>
const DEFAULTS: Choices = { automatic: null, downloads: false, installs: true }
let choices = DEFAULTS
// The app is quitting to install the update, at the user's word.
let installing = false
// Update now was pressed, and nothing has come of it yet.
let preparing = false
// The library has been told to install it.
let handedOver = false
// It couldn't, and the app is about to open again.
let restarting = false
let downloaded: string | null = null

const file = (): string => join(app.getPath('userData'), 'updates.json')

function readChoices(): Choices {
  try {
    const { automatic, downloads, installs } = JSON.parse(readFileSync(file(), 'utf8')) as Record<
      string,
      unknown
    >
    return {
      automatic: typeof automatic === 'boolean' ? automatic : null,
      downloads: downloads === true,
      installs: installs !== false
    }
  } catch {
    if (existsSync(file())) console.error(`Couldn’t read ${file()}`)
    return DEFAULTS
  }
}

function choose(changes: Partial<Choices>): void {
  const chosen = { ...choices, ...changes }
  writeFileSync(file(), JSON.stringify(chosen))
  choices = chosen
  updates?.choicesChanged()
  send()
  // Turning downloads on fetches a version already on offer.
  if (choices.downloads) updates?.download()
}

export function updateState(): UpdateState {
  const progress = updates?.state() ?? {
    status: 'idle' as const,
    version: null,
    percent: 0,
    error: null,
    dismissed: false,
    failed: null,
    asked: false,
    checkedAt: null,
    installsOnQuit: false
  }
  return { ...progress, current: app.getVersion(), supported: SUPPORTED, ...choices }
}

function send(): void {
  for (const { webContents } of BrowserWindow.getAllWindows())
    if (!webContents.isDestroyed()) webContents.send('updates:changed', updateState())
}

function checkIfAllowed(): void {
  if (choices.automatic) void updates?.check()
}

// Checks now, if it may, and every six hours.
export function startUpdates(): void {
  if (!SUPPORTED) return
  choices = readChoices()
  // createUpdates starts the downloads, so that the choice is read when a version is found.
  autoUpdater.autoDownload = false
  // On macOS the library would give each download to the system at once, which installs it at the
  // next quit whatever is chosen after. createUpdates does that instead (`handOver`), when it may.
  // Elsewhere the library installs as the app quits, but only if this was on when the update was
  // downloaded, so it stays on until then ('quit').
  autoUpdater.autoInstallOnAppQuit = !MAC
  const started = createUpdates({
    updater: {
      checkForUpdates: () => autoUpdater.checkForUpdates(),
      downloadUpdate: () => autoUpdater.downloadUpdate(),
      on: (event, listener) => autoUpdater.on(event, listener as never)
    },
    autoDownload: () => choices.downloads,
    autoInstall: () => choices.installs,
    // The library has told the system where the update is by the time it says it has downloaded.
    handOver: MAC ? () => systemUpdater.checkForUpdates() : null,
    // The usual way, which waits for the changes still being saved, and installs after that.
    quit: () => {
      installing = true
      app.quit()
    },
    onChange: ({ status, error }) => {
      send()
      const failed = preparing && status === 'error'
      // The page has said what Update now loses, beside the button.
      if (status === 'preparing') letTextGo()
      else if (preparing) keepText()
      preparing = status === 'preparing'
      if (!failed) return
      if (handedOver) void restartWithout()
      // Closed while macOS took the update in. Otherwise the main window says so.
      else if (!installing) {
        const window = getMainWindow()
        const reopen = (): void => {
          openMainWindow()
          void sayNotInstalled(error)
        }
        if (!window) reopen()
        // Its page is gone already, and it follows.
        else if (window.webContents.isDestroyed()) window.once('closed', reopen)
      }
    }
  })
  updates = started
  autoUpdater.on('update-downloaded', ({ downloadedFile }) => (downloaded = downloadedFile))
  // The library listens too, and first, so it knows by now that the system has the update.
  if (MAC) systemUpdater.on('update-downloaded', () => started.taken())
  checkIfAllowed()
  setInterval(checkIfAllowed, CHECK_EVERY_MS)
}

export function allowChecks(automatic: boolean, downloads = choices.downloads): void {
  choose({ automatic, downloads })
  checkIfAllowed()
}

export const setDownloads = (downloads: boolean): void => choose({ downloads })

export const setInstalls = (installs: boolean): void => choose({ installs })

function messageBox(options: MessageBoxOptions): Promise<unknown> {
  // Not on Settings, which the main window may be about to cover.
  const window = visibleMainWindow()
  return window ? dialog.showMessageBox(window, options) : dialog.showMessageBox(options)
}

// Check for Updates… in the menu, whatever the user has said about checking by itself. It says how
// that went, unless there is an update, which the window offers.
export async function checkFromMenu(): Promise<void> {
  if (!updates) {
    await messageBox({
      type: 'info',
      message: 'This copy of Untai can’t update itself',
      detail: 'Updates work in an installed copy, not one run from the source code.'
    })
    return
  }
  updates.reveal()
  const { status, error } = await updates.check(true)
  if (status === 'idle')
    await messageBox({
      type: 'info',
      message: 'Untai is up to date',
      detail: `Version ${app.getVersion()} is the latest.`
    })
  else if (status === 'error')
    await messageBox({
      type: 'error',
      message: 'Untai couldn’t check for updates',
      // The library's messages can go on into a stack trace.
      detail: error?.split('\n')[0] ?? ''
    })
}

// Check now in the Settings window, which shows how it goes. For an update that is ready it is Show
// update, since the main window has what to do about it.
export function checkNow(): void {
  updates?.reveal()
  if (updates?.state().status === 'ready') return showMainWindow()
  void updates?.check(true)
}

export const downloadUpdate = (): void => updates?.download()

export const dismissUpdate = (): void => updates?.dismiss()

export function installUpdate(): void {
  updates?.install()
  // A change that fails to save stops it, also while macOS is still taking the update in.
  void saved().then((worked) => {
    if (!worked && hasMainWindow()) cancelInstall()
  })
}

// Update now waits for macOS, and quits the app after that.
export const awaitingSystem = (): boolean => preparing && !installing

// The app stays open instead.
export function cancelInstall(): void {
  installing = false
  updates?.stay()
}

// Before the library's own listener, which installs then.
app.on('quit', () => {
  if (updates && !MAC) autoUpdater.autoInstallOnAppQuit = choices.installs
})

app.on('will-quit', (event) => {
  // Off macOS the library quits the app whether or not the installer started.
  if (restarting) return event.preventDefault()
  if (!installing) return
  installing = false
  // The library quits the app itself once the installer is under way, and starts the new version.
  event.preventDefault()
  // Whatever was typed in one before the app goes would be lost.
  keepWindowsClosed()
  // It can fail while the app waits for changes to be saved, and the library doesn't say so if the
  // file has gone, as when an antivirus takes it.
  const gone = !MAC && downloaded && !existsSync(downloaded)
  if (updates?.state().status !== 'preparing' || gone) return void restartWithout()
  handedOver = true
  autoUpdater.quitAndInstall()
})

// The update failed after the windows had closed to install it: a deb's password prompt was
// dismissed, say. The user asked for a restart, so they get one, of this version.
async function restartWithout(): Promise<void> {
  handedOver = false
  restarting = true
  await sayNotInstalled(
    `${updates?.state().error ?? 'The downloaded file has gone.'}\n\nUntai will open again as it was.`
  )
  app.relaunch()
  app.exit()
}

const sayNotInstalled = (detail: string | null): Promise<unknown> =>
  messageBox({
    type: 'error',
    message: 'Untai couldn’t install the update',
    detail: detail ?? ''
  })
