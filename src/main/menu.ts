import { app, Menu, shell, type MenuItemConstructorOptions } from 'electron'
import { checkFromMenu } from './updates'
import { openSettingsWindow, showMainWindow } from './windows'

const separator: MenuItemConstructorOptions = { type: 'separator' }

// Electron's own menu, with Settings and the updater: in the app's menu on a Mac, else in File and
// Help.
export function buildMenu(): void {
  const settings: MenuItemConstructorOptions = {
    label: 'Settings…',
    accelerator: 'CmdOrCtrl+,',
    click: () => openSettingsWindow()
  }
  const updates: MenuItemConstructorOptions = {
    label: 'Check for Updates…',
    click: () => {
      showMainWindow()
      void checkFromMenu()
    }
  }
  const mac = process.platform === 'darwin'
  const appMenu: MenuItemConstructorOptions = {
    label: app.name,
    submenu: [
      { role: 'about' },
      updates,
      separator,
      settings,
      separator,
      { role: 'services' },
      separator,
      { role: 'hide' },
      { role: 'hideOthers' },
      { role: 'unhide' },
      separator,
      { role: 'quit' }
    ]
  }
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      ...(mac ? [appMenu] : []),
      mac
        ? { role: 'fileMenu' }
        : { label: 'File', submenu: [settings, separator, { role: 'quit' }] },
      { role: 'editMenu' },
      {
        label: 'View',
        submenu: [
          { role: 'reload' },
          { role: 'forceReload' },
          { role: 'toggleDevTools' },
          separator,
          { role: 'resetZoom' },
          { role: 'zoomIn' },
          // Its own key is Plus, which takes Shift on most keyboards.
          { role: 'zoomIn', accelerator: 'CmdOrCtrl+=', visible: false },
          { role: 'zoomOut' },
          separator,
          { role: 'togglefullscreen' }
        ]
      },
      // Electron's own has a Zoom off macOS too, where it does nothing.
      mac
        ? { role: 'windowMenu' }
        : { label: 'Window', submenu: [{ role: 'minimize' }, { role: 'close' }] },
      {
        role: 'help',
        submenu: [
          ...(mac ? [] : [updates, separator]),
          {
            label: 'Untai on GitHub',
            click: () => void shell.openExternal('https://github.com/susun-tech/untai')
          }
        ]
      }
    ])
  )
}
