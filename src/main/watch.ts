import { readdirSync, statSync, watch, type FSWatcher } from 'fs'
import { join } from 'path'
import type { WebContents } from 'electron'

const watchers = new Map<number, FSWatcher>()

// The page reads everything back when told, which holds up whoever is changing things. So one change
// is told at once, and of a run of them no more than this often, in milliseconds.
const APART = 3000

// Dolt names the files that hold data by 32 of these.
const DATA = /^[0-9a-v]{32}/

// The names and sizes of the files that hold the project's data; nothing in them is read. Every
// write adds to them, a sync or an import too. No read does, though it rewrites the files beside
// them. Empty when the database isn't in the project, as when a server has it.
function sizes(beads: string): string {
  try {
    return readdirSync(join(beads, 'embeddeddolt'), { recursive: true, withFileTypes: true })
      .filter((file) => file.isFile() && DATA.test(file.name))
      .map(({ parentPath, name }) => {
        const file = join(parentPath, name)
        return `${file} ${statSync(file, { throwIfNoEntry: false })?.size}`
      })
      .sort()
      .join('\n')
  } catch {
    return ''
  }
}

// Tells a window when its project changes, whoever changed it.
export function watchProject(contents: WebContents, project: string): void {
  const id = contents.id
  if (!watchers.has(id)) contents.once('destroyed', () => unwatch(id))
  unwatch(id)
  const beads = join(project, '.beads')
  let last = sizes(beads)
  // bd's own record of a write, for a database that isn't in there. It leaves out many (a label, a
  // reopening), and a plain `bd show` touches it too.
  let touched = false
  let told = 0
  let timer: NodeJS.Timeout | undefined
  const check = (): void => {
    timer = undefined
    const now = sizes(beads)
    const changed = now === '' ? touched : now !== last
    touched = false
    if (!changed) return
    last = now
    told = Date.now()
    if (!contents.isDestroyed()) contents.send('beads:changed', project)
  }
  try {
    const watcher = watch(beads, { recursive: true }, (_event, name) => {
      touched ||= name === 'last-touched'
      // No longer than that either, if the clock was put back.
      const wait = Math.min(APART, Math.max(300, told + APART - Date.now()))
      timer ??= setTimeout(check, wait)
    })
    watcher.on('error', () => unwatch(id))
    watcher.on('close', () => clearTimeout(timer))
    watchers.set(id, watcher)
  } catch {
    // No watching on this file system: reloading on focus still works.
  }
}

function unwatch(id: number): void {
  watchers.get(id)?.close()
  watchers.delete(id)
}
