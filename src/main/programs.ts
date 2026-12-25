// Finds the commands Untai runs, which are the user's own.
import { accessSync, constants, statSync } from 'fs'
import { homedir } from 'os'
import { posix, win32 } from 'path'

export interface Machine {
  platform: NodeJS.Platform
  env: Record<string, string | undefined>
  home: string
}

const here: Machine = { platform: process.platform, env: process.env, home: homedir() }

const pathsOn = ({ platform }: Machine): typeof posix => (platform === 'win32' ? win32 : posix)

const WINGET = 'GasTownHall.Beads_Microsoft.Winget.Source_8wekyb3d8bbwe'

// PATH, then the places bd is usually installed. An app started from the Finder has a bare PATH, and
// on Windows neither beads' own installer nor winget is sure to add its folder to it. Only full
// paths: a relative one would look inside the project, whose files aren't to be run.
export function foldersOn(machine: Machine): string[] {
  const { platform, env, home } = machine
  const path = pathsOn(machine)
  const windows = platform === 'win32'
  const local = env.LOCALAPPDATA || path.join(home, 'AppData', 'Local')
  const roaming = env.APPDATA || path.join(home, 'AppData', 'Roaming')
  return [
    ...(env.PATH ?? '').split(path.delimiter).filter((dir) => path.isAbsolute(dir)),
    path.join(home, '.local', 'bin'),
    path.join(home, 'go', 'bin'),
    ...(windows
      ? [
          path.join(local, 'Programs', 'bd'),
          path.join(local, 'Microsoft', 'WinGet', 'Links'),
          // Where winget leaves it if it may not make a link, as on most computers.
          path.join(local, 'Microsoft', 'WinGet', 'Packages', WINGET),
          path.join(roaming, 'npm')
        ]
      : ['/opt/homebrew/bin', '/usr/local/bin'])
  ]
}

// Every file the command could be, the first choice first. On Windows npm puts only a script in its
// folder, which takes a shell to run; the program is inside the package, at `inNpm`.
export function filesFor(command: string, machine: Machine, inNpm?: string): string[] {
  const path = pathsOn(machine)
  const folders = foldersOn(machine)
  if (machine.platform !== 'win32') return folders.map((dir) => path.join(dir, command))
  const name = `${command}.exe`
  return folders.flatMap((dir) => [
    path.join(dir, name),
    ...(inNpm ? [path.join(dir, 'node_modules', inNpm, name)] : [])
  ])
}

export const SEARCH_PATH = foldersOn(here).join(pathsOn(here).delimiter)

export function find(command: string, inNpm?: string): string | undefined {
  return filesFor(command, here, inNpm).find((file) => {
    try {
      accessSync(file, constants.X_OK)
      return statSync(file).isFile()
    } catch {
      return false
    }
  })
}
