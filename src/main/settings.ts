// What the user chose in the Settings window, in settings.json in the app's userData folder. Whether
// to check for updates is kept apart, by updates.ts.
import { existsSync, readFileSync, renameSync, writeFileSync } from 'fs'
import { join } from 'path'
import { app, nativeTheme } from 'electron'
import { THEMES, type Settings } from '@shared/types'

const DEFAULTS: Settings = { theme: 'system' }

const file = (): string => join(app.getPath('userData'), 'settings.json')

export function getSettings(): Settings {
  if (!existsSync(file())) return DEFAULTS
  try {
    const { theme } = JSON.parse(readFileSync(file(), 'utf8')) as Partial<Settings>
    return { theme: THEMES.find((one) => one === theme) ?? DEFAULTS.theme }
  } catch {
    console.error(`Couldn’t read ${file()}`)
    return DEFAULTS
  }
}

export function setTheme(theme: Settings['theme']): void {
  if (!THEMES.includes(theme)) throw new Error(`There is no ${theme} theme.`)
  const temporary = `${file()}.tmp`
  writeFileSync(temporary, JSON.stringify({ theme } satisfies Settings))
  renameSync(temporary, file())
  applySettings()
}

// Every window's page, and the system's own menus and dialogs, follow it.
export function applySettings(): void {
  nativeTheme.themeSource = getSettings().theme
}
