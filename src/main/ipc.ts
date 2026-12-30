import { BrowserWindow, dialog, ipcMain, type IpcMainInvokeEvent } from 'electron'
import type { IpcResult } from '@shared/api'
import type { Change, NewBead, Project, SettingsSection, Theme } from '@shared/types'
import { change, comment, create, load, me, memories, show, sync, unsent } from './bd'
import { mayDropBead, switchProject } from './leaving'
import { forgetProject, knownProject, listProjects, openProject, rememberProject } from './projects'
import { getSettings, setTheme } from './settings'
import {
  allowChecks,
  checkNow,
  dismissUpdate,
  downloadUpdate,
  installUpdate,
  setDownloads,
  setInstalls,
  updateState
} from './updates'
import { setUnsaved } from './unsaved'
import { keepWatching, watchProject } from './watch'
import { openSettingsWindow } from './windows'
import { hasWsl, homeInWsl } from './wsl'

function handle<A extends unknown[], T>(
  channel: string,
  run: (event: IpcMainInvokeEvent, ...args: A) => T | Promise<T>
): void {
  ipcMain.handle(channel, async (event, ...args): Promise<IpcResult<T>> => {
    try {
      return { ok: true, value: await run(event, ...(args as A)) }
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : String(error) }
    }
  })
}

// Null if the user would rather stay in the one that is open.
async function open(event: IpcMainInvokeEvent, folder: string): Promise<Project | null> {
  // Not left before the other is known to open, nor after it is watched in place of this one.
  const project = await switchProject(() => openProject(folder))
  if (!project) return null
  rememberProject(project)
  watchProject(event.sender, project.path)
  return project
}

export function registerIpc(): void {
  handle('projects:list', () => listProjects())
  handle('projects:hasWsl', () => hasWsl())
  handle('projects:choose', async (event, inWsl?: boolean) => {
    const window = BrowserWindow.fromWebContents(event.sender)
    if (!window) return null
    // The dialog doesn't always list WSL, so it starts in there.
    const defaultPath = inWsl ? await homeInWsl() : undefined
    const { filePaths } = await dialog.showOpenDialog(window, {
      message: 'Choose a project that uses beads',
      buttonLabel: 'Open Project',
      properties: ['openDirectory'],
      defaultPath
    })
    return filePaths.length ? open(event, filePaths[0]) : null
  })
  handle('projects:open', (event, path: string) => open(event, knownProject(path)))
  handle('projects:mayLeave', async () => (await switchProject(async () => true)) ?? false)
  handle('projects:forget', (_event, path: string) => forgetProject(path))
  handle('projects:me', (_event, path: string) => me(knownProject(path)))

  handle('beads:load', (event, project: string) => {
    keepWatching(event.sender, knownProject(project))
    return load(project)
  })
  handle('beads:show', (_event, project: string, id: string) => show(knownProject(project), id))
  handle('beads:create', (_event, project: string, bead: NewBead) =>
    create(knownProject(project), bead)
  )
  handle('beads:change', (_event, project: string, changes: Change[]) =>
    change(knownProject(project), changes)
  )
  handle('beads:comment', (_event, project: string, id: string, text: string) =>
    comment(knownProject(project), id, text)
  )
  handle('beads:memories', (_event, project: string) => memories(knownProject(project)))
  handle('beads:unsent', (_event, project: string) => unsent(knownProject(project)))
  handle('beads:sync', (_event, project: string, anyway: boolean) =>
    sync(knownProject(project), anyway === true)
  )

  handle('app:setUnsaved', (_event, texts: string[], sending: string[]) =>
    setUnsaved(texts, sending)
  )
  handle('app:mayDropBead', () => mayDropBead())

  handle('settings:get', () => getSettings())
  handle('settings:setTheme', (_event, theme: Theme) => setTheme(theme))
  handle('settings:open', (_event, section?: SettingsSection) => openSettingsWindow(section))

  handle('updates:state', () => updateState())
  handle('updates:allow', (_event, automatic: boolean, downloads?: boolean) =>
    allowChecks(automatic === true, downloads === undefined ? undefined : downloads === true)
  )
  handle('updates:setDownloads', (_event, on: boolean) => setDownloads(on === true))
  handle('updates:setInstalls', (_event, on: boolean) => setInstalls(on === true))
  handle('updates:check', () => checkNow())
  handle('updates:download', () => downloadUpdate())
  handle('updates:install', () => installUpdate())
  handle('updates:later', () => dismissUpdate())
}
