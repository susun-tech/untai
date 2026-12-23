import { join } from 'path'
import { electronApp, is, optimizer } from '@electron-toolkit/utils'
import { app, BrowserWindow, dialog, nativeTheme, shell } from 'electron'
import icon from '../../resources/icon.png?asset'
import { isSaving, saved } from './bd'
import { registerIpc } from './ipc'
import { buildMenu } from './menu'
import { cancelInstall, startUpdates, updateState } from './updates'

// Shows wherever the page hasn't painted yet, so it matches --canvas in main.css.
const background = (): string => (nativeTheme.shouldUseDarkColors ? '#1b1c20' : '#f4f4f6')

function createWindow(): void {
  const window = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 860,
    minHeight: 540,
    show: false,
    backgroundColor: background(),
    autoHideMenuBar: true,
    // The page's 44px top band takes the title bar's place, with the traffic lights in it.
    ...(process.platform === 'darwin'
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
    void window.loadURL(process.env['ELECTRON_RENDERER_URL'])
  else void window.loadFile(join(__dirname, '../renderer/index.html'))
}

void app.whenReady().then(() => {
  electronApp.setAppUserModelId('tech.susun.untai')
  if (process.platform === 'darwin' && !app.isPackaged) app.dock?.setIcon(icon)
  app.on('browser-window-created', (_, window) => optimizer.watchWindowShortcuts(window))
  nativeTheme.on('updated', () => {
    for (const window of BrowserWindow.getAllWindows()) window.setBackgroundColor(background())
  })

  const showWindow = (): void => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  }
  // Its tick follows the answer given in the window.
  let ticked: boolean | null | undefined
  const updateMenu = (): void => {
    const { automatic } = updateState()
    if (automatic === ticked) return
    ticked = automatic
    buildMenu(showWindow)
  }

  registerIpc()
  startUpdates(updateMenu)
  updateMenu()
  createWindow()
  app.on('activate', showWindow)
})

// Quitting would take down a bd that is still writing, and the changes waiting behind it. So it
// waits for them, and stays open for the page to say so if one fails. Asked again, it offers a way
// out of a bd that never answers.
let waiting: AbortController | null = null

app.on('before-quit', (event) => {
  if (!isSaving()) return
  event.preventDefault()
  if (waiting) return void offerToQuit(waiting.signal)
  const wait = (waiting = new AbortController())
  void saved().then((worked) => {
    waiting = null
    wait.abort()
    if (worked || BrowserWindow.getAllWindows().length === 0) app.quit()
    else cancelInstall()
  })
})

let offering = false

async function offerToQuit(signal: AbortSignal): Promise<void> {
  if (offering) return
  offering = true
  const { response } = await dialog.showMessageBox({
    type: 'warning',
    message: 'Untai is still saving your changes.',
    detail: 'It quits by itself once they are saved. Quitting now can lose them.',
    buttons: ['Keep Waiting', 'Quit Anyway'],
    defaultId: 0,
    cancelId: 0,
    signal
  })
  offering = false
  if (response === 1) app.exit()
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
