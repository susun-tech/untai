import { join } from 'path'
import { electronApp, is, optimizer } from '@electron-toolkit/utils'
import { app, BrowserWindow, nativeTheme, shell } from 'electron'
import icon from '../../resources/icon.png?asset'
import { registerIpc } from './ipc'

// Shows wherever the page hasn't painted yet, so it matches --canvas in main.css.
const background = (): string => (nativeTheme.shouldUseDarkColors ? '#151b1f' : '#f5f3f0')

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

  registerIpc()
  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
