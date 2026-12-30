// Projects kept inside WSL, the Linux in Windows. Windows shows their folders as
// \\wsl.localhost\Ubuntu\home\…, but bd can't lock its database from that side, so everything about
// them runs inside, with the bd and git that are there.
import { spawn, type ChildProcess } from 'child_process'
import { homedir, release } from 'os'
import { posix, win32 } from 'path'
import { foldersOn } from './programs'
import { runProgram, type Output } from './run'

// A folder in WSL: which Linux, what Windows puts before a path in it, and the path there.
export interface Place {
  distro: string
  root: string
  path: string
}

// Null for a folder anywhere else.
export function placeOf(folder: string): Place | null {
  const found = /^([\\/]{2}wsl(?:\.localhost|\$)[\\/]([\w.-]+))((?:[\\/].*)?)$/i.exec(folder)
  if (!found) return null
  const [, root, distro, rest] = found
  // wsl.exe would take it for an option.
  if (distro.startsWith('-')) return null
  return { distro, root, path: posix.join('/', rest.replaceAll('\\', '/')).replace(/(.)\/$/, '$1') }
}

export const folderAt = ({ root }: Place, path: string): string => root + path.replaceAll('/', '\\')

const wslExe = (): string =>
  process.env.UNTAI_WSL ||
  win32.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'wsl.exe')

// Straight to a program, with no shell to read the arguments again. It starts in a folder that is
// always there: the app's own may not be reachable from inside.
const intoWsl = (distro: string | null, program: string[]): string[] => {
  const inside = ['--cd', '/', '--exec', ...program]
  return distro ? ['-d', distro, ...inside] : inside
}

// WSLENV names the variables that go along; no others do. Without WSL_UTF8 its own errors come as
// UTF-16.
function environmentFor(sent: Record<string, string>): NodeJS.ProcessEnv {
  const names = Object.keys(sent).map((name) => `${name}/u`)
  const WSLENV = [process.env.WSLENV, ...names].filter(Boolean).join(':')
  return { ...process.env, ...sent, WSLENV, WSL_UTF8: '1' }
}

async function runIn(
  distro: string | null,
  program: string[],
  options: { sent?: Record<string, string>; timeout: number; late?: string; input?: string }
): Promise<Output> {
  const { sent = {}, timeout, late = 'WSL took too long to answer.', input } = options
  const output = await runProgram(wslExe(), intoWsl(distro, program), {
    cwd: homedir(),
    env: environmentFor(sent),
    timeout,
    late,
    input
  })
  return { ...output, stderr: withoutWarnings(output.stderr) }
}

// WSL adds its own to what the program says, such as one about a proxy, whenever it starts.
export const withoutWarnings = (stderr: string): string => stderr.replace(/^wsl: .*(\r?\n|$)/gm, '')

interface Linux {
  // Of the user's shell there.
  env: Record<string, string>
  path: string
  bd?: string
}

// Also has to start WSL, if nothing else is using it.
const STARTING = 90_000

const MARK = '--untai--'

// What the user's shell sets in its own files, where nvm, Homebrew and most installers put their
// folders in PATH. Some do that only for a shell somebody types in, so it is started as one, away
// from the terminal WSL gives it: it would wait for that for ever. Then what is set without it, in
// case it never gets there.
const SHELL_ENV = `say='echo; echo ${MARK}; env; echo ${MARK}'
setsid timeout -k 2 20 "\${SHELL:-/bin/sh}" -lic "$say" </dev/null 2>/dev/null
eval "$say"`

export function shellEnv(stdout: string): Record<string, string> {
  const [, ...blocks] = stdout.split(`${MARK}\n`)
  const block = blocks.find((part) => /^PATH=/m.test(part)) ?? ''
  return Object.fromEntries(
    [...block.matchAll(/^(\w+)=(.*)$/gm)].map(([, name, value]) => [name, value])
  )
}

const FIND = 'for file; do [ -f "$file" ] && [ -x "$file" ] && echo "$file" && exit; done; exit 1'

// WSL adds Windows' own PATH, where npm leaves a script that would run the bd of Windows.
const WINDOWS_FOLDER = /^\/mnt\/[a-z](\/|$)/

async function lookAt(distro: string): Promise<Linux> {
  const shell = await runIn(distro, ['/bin/sh', '-c', SHELL_ENV], { timeout: STARTING })
  const env = shellEnv(shell.stdout)
  if (!env.PATH) throw new Error(wslFailure(distro, shell))
  const folders = foldersOn({ platform: 'linux', env, home: env.HOME || '/' })
  const files = folders
    .filter((folder) => !WINDOWS_FOLDER.test(folder))
    .map((folder) => posix.join(folder, 'bd'))
  const found = await runIn(distro, ['/bin/sh', '-c', FIND, 'sh', ...files], { timeout: STARTING })
  return { env, path: folders.join(':'), bd: found.stdout.trim() || undefined }
}

function wslFailure(distro: string, { stdout, stderr }: Output): string {
  // An old wsl.exe answers in UTF-16 all the same.
  const said = (stderr.trim() || stdout.trim()).replaceAll('\0', '')
  return `Untai couldn’t start ${distro} in WSL.${said ? ` ${said}` : ''}`
}

const looked = new Map<string, Promise<Linux>>()

// Kept, since starting that shell can take a second or more. Not without bd, which may be installed
// next.
function linux(distro: string): Promise<Linux> {
  const known = looked.get(distro)
  if (known) return known
  const looking = lookAt(distro)
  looked.set(distro, looking)
  const forget = (): void => void looked.delete(distro)
  looking.then(({ bd }) => bd || forget(), forget)
  return looking
}

// For when WSL has been shut down, and with it whatever that shell had started, like an SSH agent.
export const lookAgain = ({ distro }: Place): void => void looked.delete(distro)

export const envIn = async ({ distro }: Place): Promise<Record<string, string>> =>
  (await linux(distro)).env

export async function bdIn({ distro }: Place): Promise<string> {
  const { bd } = await linux(distro)
  if (!bd)
    throw new Error(
      `This project is in WSL, so Untai needs the bd command there, and could not find it in ${distro}. Install beads in ${distro} first.`
    )
  return bd
}

// What bd and git go by, and no more: these would otherwise be Windows' variables too.
const SENT = /^(SSH_AUTH_SOCK|https?_proxy|no_proxy|(BEADS|BD|DOLT|GIT)_\w+)$/i

const GONE = 97
// Without the terminal WSL gives it, where ssh could ask for something and nobody would see. Not by
// `exec`: `setsid` wouldn't wait for it then.
const IN_FOLDER = `cd "$1" 2>/dev/null || exit ${GONE}
shift
export PATH="$UNTAI_PATH"
unset UNTAI_PATH
setsid "$@"`

// Runs a program in the folder. `timeout` ends it inside too: ending wsl.exe may leave it running.
export async function runInWsl(
  place: Place,
  program: string[],
  options: { env?: Record<string, string>; timeout: number; late: string; input?: string }
): Promise<Output> {
  const { env, path } = await linux(place.distro)
  const { timeout, late, input } = options
  const sent = Object.fromEntries(
    Object.entries(env).filter(([name, value]) => SENT.test(name) && value !== '')
  )
  const limit = timeout > 0 ? ['timeout', '-k', '5', String(Math.ceil(timeout / 1000))] : []
  const output = await runIn(
    place.distro,
    ['/bin/sh', '-c', IN_FOLDER, 'sh', place.path, ...limit, ...program],
    {
      sent: { ...sent, ...options.env, UNTAI_PATH: path },
      // Longer, for that one to have its chance.
      timeout: timeout > 0 ? timeout + 15_000 : 0,
      late,
      input
    }
  )
  if (limit.length > 0 && (output.code === 124 || output.code === 137)) throw new Error(late)
  if (output.code === GONE) throw new Error(`${folderAt(place, place.path)} is no longer there.`)
  // It has moved, as when another Node is chosen in nvm.
  if (output.code === 126 || output.code === 127) lookAgain(place)
  return output
}

// Says how the project's data stands every two seconds, a line at a time: Windows doesn't tell of
// changes in there. The names and sizes of the files that hold it, and when bd last noted a write,
// as watch.ts has it. It ends with the app, which closes its input.
const WATCH = `cd "$1" || exit
exec 3<&0
(cat <&3 >/dev/null; kill "$$") 2>/dev/null &
while :; do
  data=$(find embeddeddolt/ -type f -exec ls -ln {} + 2>/dev/null |
    awk '{ print $5, $NF }' | grep -E '/[0-9a-v]{32}[^/]*$' | sort | cksum)
  echo "$data $(stat -c %y last-touched 2>/dev/null)"
  sleep 2
done`

export function watchInWsl({ distro, path }: Place): ChildProcess {
  const program = ['/bin/sh', '-c', WATCH, 'sh', posix.join(path, '.beads')]
  return spawn(wslExe(), intoWsl(distro, program), {
    cwd: homedir(),
    env: environmentFor({}),
    stdio: ['pipe', 'pipe', 'ignore'],
    windowsHide: true
  })
}

let installed: Promise<boolean> | undefined

// Whether there is a Linux in WSL. It asks the registry: wsl.exe is part of Windows even without one,
// and offers to install it.
export const hasWsl = (): Promise<boolean> => (installed ??= isInstalled())

async function isInstalled(): Promise<boolean> {
  if (process.env.UNTAI_WSL) return true
  if (process.platform !== 'win32') return false
  const reg = win32.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'reg.exe')
  const key = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Lxss'
  const query = ['query', key, '/v', 'DefaultDistribution']
  return runProgram(reg, query, { timeout: 10_000, late: '' }).then(
    ({ code }) => code === 0,
    () => false
  )
}

// Windows 11's name for it. Windows 10 may know only the older one.
const HOST =
  process.platform === 'win32' && Number(release().split('.')[2]) < 22000 ? 'wsl$' : 'wsl.localhost'

// The user's own folder in their usual Linux, to choose a project from.
export async function homeInWsl(): Promise<string> {
  const say = 'echo "$WSL_DISTRO_NAME"; echo "$HOME"'
  const output = await runIn(null, ['/bin/sh', '-c', say], { timeout: STARTING })
  const [distro, home] = output.stdout.split('\n')
  if (output.code !== 0 || !distro || !home) throw new Error(wslFailure('Linux', output))
  return folderAt({ distro, root: `\\\\${HOST}\\${distro}`, path: home }, home)
}
