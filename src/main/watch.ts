import { readdirSync, statSync, watch } from 'fs'
import { join } from 'path'
import { createInterface } from 'readline'
import type { WebContents } from 'electron'
import { lookAgain, placeOf, watchInWsl, type Place } from './wsl'

interface Watcher {
  close: () => void
}

const watchers = new Map<number, Watcher>()
const followed = new WeakSet<WebContents>()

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
  if (!followed.has(contents)) contents.once('destroyed', () => unwatch(id))
  followed.add(contents)
  unwatch(id)
  const tell = (): void => {
    if (!contents.isDestroyed()) contents.send('beads:changed', project)
  }
  const place = placeOf(project)
  const watcher = place ? watchLines(place, tell) : watchFiles(join(project, '.beads'), tell)
  if (watcher) watchers.set(id, watcher)
}

// Starts again if WSL has been shut down since, which ends whatever runs in it. For when the page
// reads its project back, as it does whenever the window is come back to: that starts WSL anyway.
export function keepWatching(contents: WebContents, project: string): void {
  const place = placeOf(project)
  if (!place || watchers.has(contents.id)) return
  lookAgain(place)
  watchProject(contents, project)
}

function watchFiles(beads: string, tell: () => void): Watcher | null {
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
    tell()
  }
  try {
    const watcher = watch(beads, { recursive: true }, (_event, name) => {
      touched ||= name === 'last-touched'
      // No longer than that either, if the clock was put back.
      const wait = Math.min(APART, Math.max(300, told + APART - Date.now()))
      timer ??= setTimeout(check, wait)
    })
    watcher.on('error', () => watcher.close())
    watcher.on('close', () => clearTimeout(timer))
    return watcher
  } catch {
    // No watching on this file system: reloading on focus still works.
    return null
  }
}

// What a line of watchInWsl says about the data, without what doesn't matter there. `cksum` of
// nothing has a size of 0.
export function dataIn(line: string): string {
  const [sum, size, ...touched] = line.split(' ')
  return size === '0' ? touched.join(' ') : `${sum} ${size}`
}

function watchLines(place: Place, tell: () => void): Watcher {
  const child = watchInWsl(place)
  let last: string | undefined
  let told = 0
  const lines = createInterface({ input: child.stdout! })
  lines.on('line', (line) => {
    const now = dataIn(line)
    last ??= now
    // Too soon after the one before, it is seen again in the next line.
    if (now === last || Math.abs(Date.now() - told) < APART) return
    last = now
    told = Date.now()
    tell()
  })
  const watcher = {
    close: () => {
      lines.close()
      child.stdin?.end()
      child.kill()
    }
  }
  const over = (): void => {
    for (const [id, other] of watchers) if (other === watcher) watchers.delete(id)
  }
  child.stdin?.on('error', () => {})
  child.on('error', over)
  child.on('exit', over)
  return watcher
}

function unwatch(id: number): void {
  watchers.get(id)?.close()
  watchers.delete(id)
}
