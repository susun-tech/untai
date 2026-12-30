// The projects opened before, in projects.json in the app's userData folder.
import { existsSync, readFileSync, renameSync, writeFileSync } from 'fs'
import path, { join, posix } from 'path'
import { app } from 'electron'
import type { Project } from '@shared/types'
import { checkBd, where } from './bd'
import { folderAt, placeOf } from './wsl'

const file = (): string => join(app.getPath('userData'), 'projects.json')

export function listProjects(): Project[] {
  if (!existsSync(file())) return []
  try {
    const projects = JSON.parse(readFileSync(file(), 'utf8')) as Project[]
    return projects.sort((a, b) => b.openedAt - a.openedAt)
  } catch {
    return []
  }
}

function save(projects: Project[]): void {
  const temporary = `${file()}.tmp`
  writeFileSync(temporary, JSON.stringify(projects, null, 2))
  renameSync(temporary, file())
}

// The folder may be anywhere inside a project: bd finds its .beads, as it does in a terminal.
export async function openProject(folder: string): Promise<Project> {
  const place = placeOf(folder)
  // Asking Windows about one in WSL would hold up the app while that starts. bd says it instead.
  if (!place && !existsSync(folder)) throw new Error(`${folder} is no longer there.`)
  await checkBd(folder)
  const found = await where(folder)
  const paths = place ? posix : path
  const inside = paths.basename(found.path) === '.beads'
  const own = inside ? paths.dirname(found.path) : (place?.path ?? folder)
  return {
    path: place ? folderAt(place, own) : own,
    name: paths.basename(own),
    prefix: found.prefix,
    openedAt: Date.now()
  }
}

export function rememberProject(project: Project): void {
  save([project, ...listProjects().filter((p) => p.path !== project.path)])
}

export function forgetProject(path: string): void {
  save(listProjects().filter((p) => p.path !== path))
}

// The page may only name a project the user has opened.
export function knownProject(path: string): string {
  if (!listProjects().some((p) => p.path === path)) throw new Error('That project is not open.')
  return path
}
