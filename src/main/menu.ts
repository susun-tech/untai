import { app, Menu, shell, type MenuItemConstructorOptions } from 'electron'
import { allowChecks, checkFromMenu, updateState } from './updates'

const separator: MenuItemConstructorOptions = { type: 'separator' }

// Electron's own menu, with the updater's two items: in the app's menu on a Mac, else in Help.
export function buildMenu(showWindow: () => void): void {
  const { supported, automatic } = updateState()
  const updates: MenuItemConstructorOptions[] = [
    {
      label: 'Check for Updates…',
      click: () => {
        showWindow()
        void checkFromMenu()
      }
    },
    {
      label: 'Check for Updates Automatically',
      type: 'checkbox',
      enabled: supported,
      checked: automatic === true,
      click: ({ checked }) => allowChecks(checked)
    }
  ]
  const mac = process.platform === 'darwin'
  const appMenu: MenuItemConstructorOptions = {
    label: app.name,
    submenu: [
      { role: 'about' },
      ...updates,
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
      { role: 'fileMenu' },
      { role: 'editMenu' },
      { role: 'viewMenu' },
      { role: 'windowMenu' },
      {
        role: 'help',
        submenu: [
          ...(mac ? [] : [...updates, separator]),
          {
            label: 'Untai on GitHub',
            click: () => void shell.openExternal('https://github.com/susun-tech/untai')
          }
        ]
      }
    ])
  )
}
