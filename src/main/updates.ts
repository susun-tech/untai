// The app's updates: electron-updater, which reads this repository's GitHub releases (`publish` in
// electron-builder.yml), behind the state in updater.ts. Only a packaged build updates itself. It
// checks once the user has said it may, or asks: Check for Updates… in the menu, or Check now in Settings. A new version is offered,
// downloads when the user chooses to, and installs when the app quits.
import { existsSync, readFileSync, writeFileSync } from 'fs'
import { join } from 'path'
import { app, BrowserWindow, dialog, type MessageBoxOptions } from 'electron'
import { autoUpdater } from 'electron-updater'
import type { UpdateState } from '@shared/types'
import { createUpdates, type Updates } from './updater'
import { visibleMainWindow } from './windows'

// UNTAI_UPDATES=1 turns it on in an unpackaged app, for the end-to-end tests, which stand in for
// the library's checks.
const SUPPORTED = app.isPackaged || process.env['UNTAI_UPDATES'] === '1'
const CHECK_EVERY_MS = 6 * 60 * 60 * 1000

let updates: Updates | null = null
let automatic: boolean | null = null
// The app is quitting to install the update, at the user's word.
let installing = false

const file = (): string => join(app.getPath('userData'), 'updates.json')

function readAnswer(): boolean | null {
  try {
    const { automatic } = JSON.parse(readFileSync(file(), 'utf8')) as { automatic?: unknown }
    return typeof automatic === 'boolean' ? automatic : null
  } catch {
    if (existsSync(file())) console.error(`Couldn’t read ${file()}`)
    return null
  }
}

export function updateState(): UpdateState {
  const progress = updates?.state() ?? {
    status: 'idle' as const,
    version: null,
    percent: 0,
    error: null,
    dismissed: false,
    failed: null,
    checkedAt: null
  }
  return { ...progress, current: app.getVersion(), supported: SUPPORTED, automatic }
}

function send(): void {
  for (const window of BrowserWindow.getAllWindows())
    window.webContents.send('updates:changed', updateState())
}

function checkIfAllowed(): void {
  if (automatic) void updates?.check()
}

// Checks now, if it may, and every six hours.
export function startUpdates(): void {
  if (!SUPPORTED) return
  automatic = readAnswer()
  autoUpdater.autoDownload = false
  autoUpdater.autoInstallOnAppQuit = true
  updates = createUpdates({
    updater: {
      checkForUpdates: () => autoUpdater.checkForUpdates(),
      downloadUpdate: () => autoUpdater.downloadUpdate(),
      on: (event, listener) => autoUpdater.on(event, listener as never)
    },
    onChange: send
  })
  checkIfAllowed()
  setInterval(checkIfAllowed, CHECK_EVERY_MS)
}

export function allowChecks(allowed: boolean): void {
  writeFileSync(file(), JSON.stringify({ automatic: allowed }))
  automatic = allowed
  send()
  checkIfAllowed()
}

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
  const { status, error } = await updates.check()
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
      detail: error ?? ''
    })
}

// Check now in the Settings window, which shows how it goes.
export function checkNow(): void {
  updates?.reveal()
  void updates?.check()
}

export const downloadUpdate = (): void => updates?.download()

export const dismissUpdate = (): void => updates?.dismiss()

// Quits the usual way, which waits for the changes still being saved, and installs after that.
export function installUpdate(): void {
  if (updates?.state().status !== 'ready') return
  installing = true
  app.quit()
}

// The app stayed open instead.
export function cancelInstall(): void {
  installing = false
}

app.on('will-quit', (event) => {
  if (!installing) return
  installing = false
  // The library quits the app itself once the installer is under way, and starts the new version.
  event.preventDefault()
  autoUpdater.quitAndInstall()
})
