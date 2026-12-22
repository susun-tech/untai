import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type { Api, IpcResult } from '@shared/api'

async function invoke<T>(channel: string, ...args: unknown[]): Promise<T> {
  const result: IpcResult<T> = await ipcRenderer.invoke(channel, ...args)
  if (!result.ok) throw new Error(result.message)
  return result.value
}

const api: Api = {
  projects: {
    list: () => invoke('projects:list'),
    choose: () => invoke('projects:choose'),
    open: (path) => invoke('projects:open', path),
    forget: (path) => invoke('projects:forget', path),
    me: (path) => invoke('projects:me', path)
  },
  beads: {
    load: (project) => invoke('beads:load', project),
    show: (project, id) => invoke('beads:show', project, id),
    create: (project, bead) => invoke('beads:create', project, bead),
    change: (project, id, change) => invoke('beads:change', project, id, change),
    comment: (project, id, text) => invoke('beads:comment', project, id, text),
    memories: (project) => invoke('beads:memories', project),
    unsent: (project) => invoke('beads:unsent', project),
    sync: (project, anyway) => invoke('beads:sync', project, anyway)
  },
  onChanged: (listener) => {
    const handler = (_event: IpcRendererEvent, project: string): void => listener(project)
    ipcRenderer.on('beads:changed', handler)
    return () => {
      ipcRenderer.removeListener('beads:changed', handler)
    }
  }
}

contextBridge.exposeInMainWorld('api', api)
