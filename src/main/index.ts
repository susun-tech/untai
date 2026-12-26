import { electronApp, optimizer } from '@electron-toolkit/utils'
import { app } from 'electron'
import icon from '../../resources/icon.png?asset'
import { registerIpc } from './ipc'
import { startLeaving } from './leaving'
import { buildMenu } from './menu'
import { applySettings } from './settings'
import { startUpdates } from './updates'
import { followTheme, openMainWindow, showMainWindow } from './windows'

// macOS keeps an app to one copy by itself. A second would run bd in the same project at once, and
// couldn't keep what is chosen in it: the first has that storage open.
if (process.platform === 'darwin' || app.requestSingleInstanceLock())
  void app.whenReady().then(start)
else app.quit()

function start(): void {
  electronApp.setAppUserModelId('tech.susun.untai')
  if (process.platform === 'darwin' && !app.isPackaged) app.dock?.setIcon(icon)
  // Blocks reloading and the developer tools in a finished app. It would block zooming too.
  app.on('browser-window-created', (_, window) =>
    optimizer.watchWindowShortcuts(window, { zoom: true })
  )
  applySettings()
  followTheme()

  registerIpc()
  startUpdates()
  startLeaving()
  buildMenu()
  openMainWindow()
  app.on('activate', openMainWindow)
  app.on('second-instance', showMainWindow)
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
