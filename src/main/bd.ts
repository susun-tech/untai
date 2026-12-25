// Everything Untai knows about a project comes from running the user's own `bd`. It never opens
// the Dolt database itself: the schema is bd's, and changes between releases.
import { execFile } from 'child_process'
import { accessSync, constants, statSync } from 'fs'
import { homedir } from 'os'
import { delimiter, isAbsolute, join } from 'path'
import type {
  BeadDetail,
  Memory,
  Bead,
  Change,
  NewBead,
  ProjectData,
  Refused,
  SyncReport,
  SyncResult,
  Unsent
} from '@shared/types'
import {
  MIN_BD,
  changeFlags,
  changedBeads,
  changedMemories,
  checkedId,
  diffRows,
  failureMessage,
  fieldChanges,
  inputOf,
  isAtLeast,
  isText,
  parseVersion,
  refusedIn,
  replacedIn,
  sentOf,
  sharedTitles,
  syncResult,
  type FullBead,
  type TextChange
} from './bdOutput'
import { inTurn, sharing } from './turns'

// An app started from the Finder gets a bare PATH, without the places bd is usually installed.
// Only full paths: a relative one would look inside the project, whose files aren't to be run.
const PATHS = [
  ...(process.env.PATH ?? '').split(delimiter).filter(isAbsolute),
  join(homedir(), '.local/bin'),
  join(homedir(), 'go/bin'),
  '/opt/homebrew/bin',
  '/usr/local/bin'
]

function findBd(): string {
  const file = process.env.UNTAI_BD || find('bd')
  if (!file)
    throw new Error('Untai needs the bd command, and could not find it. Install beads first.')
  return file
}

function find(command: string): string | undefined {
  const name = process.platform === 'win32' ? `${command}.exe` : command
  for (const dir of PATHS) {
    const file = join(dir, name)
    try {
      accessSync(file, constants.X_OK)
      if (statSync(file).isFile()) return file
    } catch {
      // Not in this folder.
    }
  }
  return undefined
}

interface Output {
  code: number
  stdout: string
  stderr: string
}

function run(cwd: string, args: string[], timeout: number, input = ''): Promise<Output> {
  return new Promise((resolve, reject) => {
    const child = execFile(
      findBd(),
      args,
      {
        cwd,
        // Nobody can answer a prompt from git here.
        env: {
          ...process.env,
          PATH: PATHS.join(delimiter),
          NO_COLOR: '1',
          GIT_TERMINAL_PROMPT: '0'
        },
        maxBuffer: 256 * 1024 * 1024,
        timeout
      },
      (error, stdout, stderr) => {
        if (!error) resolve({ code: 0, stdout, stderr })
        else if (error.killed) reject(new Error('bd took too long to answer.'))
        else resolve({ code: typeof error.code === 'number' ? error.code : 1, stdout, stderr })
      }
    )
    // bd may exit without reading it, which would otherwise be an uncaught EPIPE.
    child.stdin?.on('error', () => {})
    child.stdin?.end(input)
  })
}

async function exec(cwd: string, args: string[], timeout: number, input?: string): Promise<string> {
  const { code, stdout, stderr } = await run(cwd, args, timeout, input)
  if (code !== 0) throw new Error(failureMessage(stdout, stderr))
  return stdout
}

// Doesn't wait its turn: for work that already has it.
async function readNow<T>(project: string, args: string[]): Promise<T> {
  return JSON.parse(await exec(project, [...args, '--json', '--readonly'], 60_000)) as T
}

const read = <T>(project: string, args: string[]): Promise<T> =>
  inTurn(project, 'read', () => readNow<T>(project, args))

const writes = new Set<Promise<unknown>>()

export const isSaving = (): boolean => writes.size > 0

let settling: Promise<boolean> | null = null

// Once every write has finished: whether they all worked. Those who ask while it waits share the
// answer, so a quit that comes after a failed write still learns of it.
export const saved = (): Promise<boolean> =>
  (settling ??= settle().finally(() => {
    settling = null
  }))

async function settle(): Promise<boolean> {
  let worked = true
  while (writes.size > 0)
    for (const { status } of await Promise.allSettled(writes)) worked &&= status === 'fulfilled'
  return worked
}

// Quitting waits for these.
function written<T>(project: string, make: () => Promise<T>): Promise<T> {
  const made = inTurn(project, 'write', make)
  const done = (): boolean => writes.delete(made)
  writes.add(made)
  made.then(done, done)
  return made
}

// No time limit: a write that is slow must not be killed half way. Long text goes in on stdin
// (`input`), where a leading hyphen can't be read as a flag.
function write(project: string, args: string[], input?: string): Promise<string> {
  return written(project, () => exec(project, [...args, '--json'], 0, input))
}

export async function checkBd(): Promise<void> {
  const output = await exec(homedir(), ['version'], 10_000)
  const version = parseVersion(output)
  if (!version || !isAtLeast(version, MIN_BD))
    throw new Error(`Untai needs bd ${MIN_BD} or newer. This one is ${version ?? output.trim()}.`)
}

export function where(folder: string): Promise<{ path: string; prefix: string }> {
  return read(folder, ['where'])
}

// The name bd gives whoever writes from here, found the way bd does: it has no command that says.
export async function me(project: string): Promise<string> {
  const { BEADS_ACTOR, BD_ACTOR, USER = '' } = process.env
  const set = async (): Promise<string> =>
    (await read<{ value: string }>(project, ['config', 'get', 'actor'])).value
  return BEADS_ACTOR || BD_ACTOR || (await set()) || (await gitName(project)) || USER
}

async function gitName(cwd: string): Promise<string> {
  const git = find('git')
  if (!git) return ''
  return new Promise((resolve) => {
    execFile(git, ['config', 'user.name'], { cwd, timeout: 10_000 }, (error, stdout) =>
      resolve(error ? '' : stdout.trim())
    )
  })
}

// Asked for after every write and whenever bd reports one, so a burst of changes would pile up.
export const load = sharing(async (project): Promise<ProjectData> => {
  const beads = await read<Bead[] | null>(project, ['list', '--all', '--brief', '--limit=0'])
  const ready = await read<Bead[] | null>(project, ['ready', '--brief', '--limit=0'])
  return { beads: beads ?? [], ready: (ready ?? []).map((bead) => bead.id) }
})

export async function show(project: string, id: string): Promise<BeadDetail> {
  const [bead] = await read<BeadDetail[]>(project, ['show', checkedId(id), '--include-comments'])
  return bead
}

// Keys to texts, beside a schema_version number of bd's own.
async function memoriesNow(project: string): Promise<Memory[]> {
  const all = await readNow<Record<string, unknown>>(project, ['memories'])
  return Object.entries(all)
    .flatMap(([key, text]) => (typeof text === 'string' ? [{ key, text }] : []))
    .sort((a, b) => a.key.localeCompare(b.key))
}

export const memories = (project: string): Promise<Memory[]> =>
  inTurn(project, 'read', () => memoriesNow(project))

export async function create(project: string, bead: NewBead): Promise<string> {
  const out = await write(
    project,
    [
      'create',
      `--title=${bead.title}`,
      `--type=${bead.type}`,
      `--priority=${bead.priority}`,
      ...(bead.description ? ['--body-file=-'] : []),
      ...(bead.parent ? [`--parent=${checkedId(bead.parent)}`] : [])
    ],
    bead.description
  )
  return (JSON.parse(out) as Bead).id
}

class RefusedError extends Error {
  constructor(readonly refused: Refused[]) {
    super(refused[0].reason)
  }
}

// Says which beads bd refused. The others are changed.
export async function change(project: string, changes: Change[]): Promise<Refused[]> {
  const [first] = changes
  if (!first || changes.some(({ ids }) => ids.length === 0)) throw new Error('No beads to change.')
  if (changes.some(({ to }) => isText(to))) {
    if (changes.length > 1 || first.ids.length > 1)
      throw new Error('Text is changed one bead at a time.')
    await rewrite(project, first.ids[0], first.to as TextChange)
    return []
  }
  const commands = changes.map(commandFor)
  try {
    // One turn, so nothing else is saved in between. One refused is a write that failed, for a quit
    // that waits on them (`saved`).
    await written(project, async () => {
      const refused = await sendAll(project, commands)
      if (refused.length > 0) throw new RefusedError(refused)
    })
    return []
  } catch (error) {
    if (error instanceof RefusedError) return error.refused
    throw error
  }
}

interface Command {
  ids: string[]
  flags: string[]
  // Closing has its own command, which refuses while something still blocks the bead.
  closes: boolean
  input?: string
}

function commandFor({ ids, to }: Change): Command {
  ids.forEach(checkedId)
  if (to.field !== 'status' || to.value !== 'closed')
    return { ids, flags: changeFlags(to), closes: false }
  return { ids, flags: to.reason ? ['--reason-file=-'] : [], closes: true, input: to.reason }
}

async function sendAll(project: string, commands: Command[]): Promise<Refused[]> {
  const refused: Refused[] = []
  for (const command of commands) refused.push(...(await send(project, command)))
  // Some may close now that another of them, which blocked them or was inside them, has.
  const names = new Set(refused.map(({ id }) => id))
  const closing = commands.filter(({ closes }) => closes)
  const again = closing
    .map((command) => ({ ...command, ids: command.ids.filter((id) => names.has(id)) }))
    .filter(({ ids }) => ids.length > 0)
  const left = new Set(again.flatMap(({ ids }) => ids))
  if (left.size === 0 || left.size === closing.flatMap(({ ids }) => ids).length) return refused
  return [...refused.filter(({ id }) => !left.has(id)), ...(await sendAll(project, again))]
}

// A command that fails as a whole refuses every bead in it, and the next one still runs.
async function send(project: string, command: Command): Promise<Refused[]> {
  const { ids, flags, closes, input } = command
  const args = [closes ? 'close' : 'update', ...ids, ...flags, '--json']
  const { code, stdout, stderr } = await run(project, args, 0, input)
  if (code === 0) return []
  const refused = refusedIn(stderr)
  if (refused.length > 0) return refused
  // Closing gives up on all of them for one it can't find.
  if (closes && ids.length > 1) {
    const each: Refused[] = []
    for (const id of ids) each.push(...(await send(project, { ...command, ids: [id] })))
    return each
  }
  const reason = failureMessage(stdout, stderr)
  return ids.map((id) => ({ id, reason }))
}

// Reads the text first, and the revision has bd refuse if the bead changes between the two.
async function rewrite(project: string, id: string, to: TextChange): Promise<void> {
  const args = ['update', checkedId(id), ...changeFlags(to), '--json']
  await written(project, async () => {
    const [now] = await readNow<BeadDetail[]>(project, ['show', checkedId(id)])
    if ((now[to.field] ?? '') !== to.from) throw new Error('The text has changed since.')
    const guard = now.revision ? [`--if-revision=${now.revision}`] : []
    await exec(project, [...args, ...guard], 0, inputOf(to))
  })
}

export async function comment(project: string, id: string, text: string): Promise<void> {
  await write(project, ['comments', 'add', checkedId(id), '--file=-'], text)
}

// `bd diff` says which beads differ from the last sync but little about how, so each changed bead
// is read as it was then and as it is now. It misses labels, comments and parents.
async function unsentNow(project: string): Promise<Unsent> {
  const remotes = await readNow<{ name: string }[] | null>(project, ['dolt', 'remote', 'list'])
  const remote = remotes?.find(({ name }) => name === 'origin') ?? remotes?.[0]
  if (!remote) return { status: 'no-remote' }
  const { branch } = await readNow<{ branch: string }>(project, ['vc', 'status'])
  const synced = `${checkedId(remote.name)}/${checkedId(branch)}`
  const { code, stdout, stderr } = await run(
    project,
    ['diff', synced, 'HEAD', '--json', '--readonly'],
    60_000
  )
  if (code !== 0) {
    const message = failureMessage(stdout, stderr)
    if (message.includes('branch not found')) return { status: 'never' }
    throw new Error(message)
  }
  const rows = diffRows(stdout)
  const changed = rows.filter((row) => row.DiffType === 'modified').map((r) => checkedId(r.IssueID))
  const at = async (...when: string[]): Promise<Map<string, BeadDetail>> => {
    if (changed.length === 0) return new Map()
    const beads = await readNow<BeadDetail[]>(project, ['show', ...changed, ...when])
    return new Map(beads.map((bead) => [bead.id, bead]))
  }
  const before = await at(`--as-of=${synced}`)
  const now = await at()
  return {
    status: 'compared',
    beads: rows.map(({ IssueID: id, DiffType: kind, OldValue, NewValue }) => {
      const [was, is] = [before.get(id), now.get(id)]
      return {
        id,
        kind,
        title: (NewValue ?? OldValue)?.title ?? id,
        changes: was && is ? fieldChanges(was, is) : []
      }
    })
  }
}

export const unsent = (project: string): Promise<Unsent> =>
  inTurn(project, 'read', () => unsentNow(project))

interface Snapshot {
  beads: FullBead[]
  memories: Memory[]
}

async function snapshot(project: string): Promise<Snapshot> {
  const beads = await readNow<FullBead[] | null>(project, ['list', '--all', '--limit=0'])
  return { beads: beads ?? [], memories: await memoriesNow(project) }
}

// Never forces, and never sets up a remote: `bd sync` would adopt git's origin by itself. It has a
// time limit, since a network that hangs would hold up every change waiting behind it.
export function sync(project: string, anyway: boolean): Promise<SyncResult> {
  return written(project, async () => {
    const before = await snapshot(project)
    if (!anyway) {
      const titles = sharedTitles(before.beads)
      if (titles.length > 0) return { status: 'duplicates', titles }
    }
    // Without it a sync still works, and only its report says less.
    const waiting = await unsentNow(project).catch(() => null)
    const { code, stdout, stderr } = await run(project, ['sync', '--no-adopt', '--json'], 300_000)
    const status = syncResult(code, stdout)
    if (!status) {
      const message = failureMessage(stdout, stderr)
      // The first sync of all: `bd sync` pulls first, and can't from a remote with nothing in it.
      if (!message.includes('no branches found in remote')) throw new Error(message)
      await exec(project, ['dolt', 'push', '--no-adopt'], 300_000)
    } else if (status !== 'synced') return { status }
    const now = await snapshot(project).catch(() => null)
    return {
      status: 'synced',
      report: now && reportOf(before, now, waiting, replacedIn(stderr))
    }
  })
}

function reportOf(
  before: Snapshot,
  now: Snapshot,
  waiting: Unsent | null,
  replaced: SyncReport['replaced']
): SyncReport {
  const received = changedBeads(before.beads, now.beads)
  const unsent =
    waiting?.status === 'compared'
      ? waiting.beads
      : waiting?.status === 'never'
        ? changedBeads([], before.beads)
        : null
  return {
    received,
    receivedMemories: changedMemories(before.memories, now.memories),
    sent: unsent && sentOf(unsent, received),
    replaced
  }
}
