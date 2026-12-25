import { electronApp, optimizer } from '@electron-toolkit/utils'
import { app, dialog } from 'electron'
import icon from '../../resources/icon.png?asset'
import { isSaving, saved } from './bd'
import { registerIpc } from './ipc'
import { buildMenu } from './menu'
import { applySettings } from './settings'
import { awaitingSystem, cancelInstall, startUpdates } from './updates'
import { followTheme, hasMainWindow, openMainWindow } from './windows'

void app.whenReady().then(() => {
  electronApp.setAppUserModelId('tech.susun.untai')
  if (process.platform === 'darwin' && !app.isPackaged) app.dock?.setIcon(icon)
  app.on('browser-window-created', (_, window) => optimizer.watchWindowShortcuts(window))
  applySettings()
  followTheme()

  registerIpc()
  startUpdates()
  buildMenu()
  openMainWindow()
  app.on('activate', openMainWindow)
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
    if (!worked && hasMainWindow()) cancelInstall()
    // Update now was pressed meanwhile, and quits by itself.
    else if (!awaitingSystem()) app.quit()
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
