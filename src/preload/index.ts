import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type { Api, IpcResult } from '@shared/api'

async function invoke<T>(channel: string, ...args: unknown[]): Promise<T> {
  const result: IpcResult<T> = await ipcRenderer.invoke(channel, ...args)
  if (!result.ok) throw new Error(result.message)
  return result.value
}

function listen<T>(channel: string, listener: (value: T) => void): () => void {
  const handler = (_event: IpcRendererEvent, value: T): void => listener(value)
  ipcRenderer.on(channel, handler)
  return () => {
    ipcRenderer.removeListener(channel, handler)
  }
}

const api: Api = {
  projects: {
    list: () => invoke('projects:list'),
    hasWsl: () => invoke('projects:hasWsl'),
    choose: (inWsl) => invoke('projects:choose', inWsl),
    open: (path) => invoke('projects:open', path),
    mayLeave: () => invoke('projects:mayLeave'),
    forget: (path) => invoke('projects:forget', path),
    me: (path) => invoke('projects:me', path)
  },
  beads: {
    load: (project) => invoke('beads:load', project),
    show: (project, id) => invoke('beads:show', project, id),
    create: (project, bead) => invoke('beads:create', project, bead),
    change: (project, changes) => invoke('beads:change', project, changes),
    comment: (project, id, text) => invoke('beads:comment', project, id, text),
    memories: (project) => invoke('beads:memories', project),
    unsent: (project) => invoke('beads:unsent', project),
    sync: (project, anyway) => invoke('beads:sync', project, anyway)
  },
  settings: {
    get: () => invoke('settings:get'),
    setTheme: (theme) => invoke('settings:setTheme', theme),
    open: (section) => invoke('settings:open', section),
    onSection: (listener) => listen('settings:section', listener)
  },
  updates: {
    state: () => invoke('updates:state'),
    allow: (automatic, downloads) => invoke('updates:allow', automatic, downloads),
    setDownloads: (on) => invoke('updates:setDownloads', on),
    setInstalls: (on) => invoke('updates:setInstalls', on),
    check: () => invoke('updates:check'),
    download: () => invoke('updates:download'),
    install: () => invoke('updates:install'),
    later: () => invoke('updates:later'),
    onChanged: (listener) => listen('updates:changed', listener)
  },
  setUnsaved: (texts, sending) => invoke('app:setUnsaved', texts, sending),
  mayDropBead: () => invoke('app:mayDropBead'),
  onChanged: (listener) => listen('beads:changed', listener)
}

contextBridge.exposeInMainWorld('api', api)
