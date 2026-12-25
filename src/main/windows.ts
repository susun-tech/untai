// The app's windows: the main one, and Settings. Both load the same page; the Settings window's URL
// ends in #settings, or #settings/ and the section it opens on.
import { join } from 'path'
import { is } from '@electron-toolkit/utils'
import {
  app,
  BrowserWindow,
  nativeTheme,
  shell,
  type BrowserWindowConstructorOptions,
  type Event
} from 'electron'
import icon from '../../resources/icon.png?asset'
import type { SettingsSection } from '@shared/types'
import { isSaving } from './bd'

const MAC = process.platform === 'darwin'

let mainWindow: BrowserWindow | null = null
let settingsWindow: BrowserWindow | null = null
let keptClosed = false

// Shows wherever the page hasn't painted yet, so it matches --canvas in main.css.
const background = (): string => (nativeTheme.shouldUseDarkColors ? '#1b1c20' : '#f4f4f6')

export function followTheme(): void {
  nativeTheme.on('updated', () => {
    for (const window of BrowserWindow.getAllWindows()) window.setBackgroundColor(background())
  })
}

function open(options: BrowserWindowConstructorOptions, hash = ''): BrowserWindow {
  const window = new BrowserWindow({
    ...options,
    show: false,
    backgroundColor: background(),
    autoHideMenuBar: true,
    // The page's 44px top band takes the title bar's place, with the traffic lights in it.
    ...(MAC
      ? { titleBarStyle: 'hidden' as const, trafficLightPosition: { x: 16, y: 15 } }
      : { icon }),
    webPreferences: { preload: join(__dirname, '../preload/index.js'), sandbox: true }
  })
  window.on('ready-to-show', () => window.show())

  // Links in a bead's text open in the browser; nothing takes the window off the app's own page.
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  window.webContents.on('will-navigate', (event) => event.preventDefault())

  if (is.dev && process.env['ELECTRON_RENDERER_URL'])
    void window.loadURL(`${process.env['ELECTRON_RENDERER_URL']}#${hash}`)
  else void window.loadFile(join(__dirname, '../renderer/index.html'), { hash })
  return window
}

// From here on none opens, not from the Dock or the menu either: the app is about to restart.
export function keepWindowsClosed(): void {
  keptClosed = true
}

export const hasMainWindow = (): boolean => mainWindow !== null

export const visibleMainWindow = (): BrowserWindow | null =>
  mainWindow?.isVisible() ? mainWindow : null

// Quits the app in place of what would end it at once while changes are being saved. Quitting waits
// for them, with the window still there to say so if one fails (index.ts).
function quitIfSaving(event: Event): void {
  if (!isSaving()) return
  event.preventDefault()
  app.quit()
}

export function openMainWindow(): void {
  if (mainWindow || keptClosed) return
  mainWindow = open({ width: 1280, height: 820, minWidth: 860, minHeight: 540 })
  if (!MAC) {
    mainWindow.on('close', quitIfSaving)
    // Windows is shutting down, restarting or signing out, which no quit event is sent for. It names
    // the apps that hold it up, and goes on once they have quit.
    mainWindow.on('query-session-end', quitIfSaving)
  }
  mainWindow.on('closed', () => {
    mainWindow = null
    // Off macOS the app quits with its last window, which is never to be this one.
    if (!MAC) settingsWindow?.close()
  })
}

// In front of Settings too.
export function showMainWindow(): void {
  if (!mainWindow) return openMainWindow()
  if (mainWindow.isMinimized()) mainWindow.restore()
  mainWindow.show()
}

// On `section`, or the one it is on already.
export function openSettingsWindow(section?: SettingsSection): void {
  if (keptClosed) return
  if (settingsWindow) {
    if (section) settingsWindow.webContents.send('settings:section', section)
    return settingsWindow.show()
  }
  settingsWindow = open(
    {
      width: 640,
      height: 460,
      resizable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      title: 'Settings'
    },
    section ? `settings/${section}` : 'settings'
  )
  settingsWindow.on('closed', () => {
    settingsWindow = null
  })
}
