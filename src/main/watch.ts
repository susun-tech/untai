import { watch, type FSWatcher } from 'fs'
import { join } from 'path'
import type { WebContents } from 'electron'

const watchers = new Map<number, FSWatcher>()

// Tells a window when its project changes. bd touches .beads/last-touched on every write and never
// on a read, unlike the database's own files, which a read rewrites too. A `bd dolt pull` doesn't
// touch it: the page also reloads when its window comes to the front.
export function watchProject(contents: WebContents, project: string): void {
  const id = contents.id
  if (!watchers.has(id)) contents.once('destroyed', () => unwatch(id))
  unwatch(id)
  let timer: NodeJS.Timeout | undefined
  try {
    const watcher = watch(join(project, '.beads'), (_event, name) => {
      if (name !== 'last-touched') return
      clearTimeout(timer)
      timer = setTimeout(() => {
        if (!contents.isDestroyed()) contents.send('beads:changed', project)
      }, 300)
    })
    watcher.on('error', () => unwatch(id))
    watchers.set(id, watcher)
  } catch {
    // No watching on this file system: reloading on focus still works.
  }
}

function unwatch(id: number): void {
  watchers.get(id)?.close()
  watchers.delete(id)
}
