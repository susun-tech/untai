import type {
  Bead,
  BeadChange,
  BeadDetail,
  ChangedBead,
  FieldChange,
  LongText,
  Memory,
  Refused,
  Replaced,
  SyncReport,
  SyncResult,
  TextField
} from '@shared/types'

export const MIN_BD = '1.4.0'

export function parseVersion(output: string): string | null {
  return /\b(\d+\.\d+\.\d+)\b/.exec(output)?.[1] ?? null
}

export function isAtLeast(version: string, min: string): boolean {
  const a = version.split('.').map(Number)
  const b = min.split('.').map(Number)
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i]
  return true
}

// The beads bd wouldn't change, which it names in a line of JSON at the end of stderr. The others it
// was given are changed all the same.
export function refusedIn(stderr: string): Refused[] {
  try {
    const { failed } = JSON.parse(stderr.trim().split('\n').at(-1)!) as {
      failed?: { id: string; error: string }[]
    }
    return (failed ?? []).map(({ id, error }) => ({ id, reason: error }))
  } catch {
    return []
  }
}

// With --json, bd reports most failures as an object on stdout and prints the rest to stderr.
export function failureMessage(stdout: string, stderr: string): string {
  try {
    const parsed = JSON.parse(stdout) as { message?: unknown; error?: unknown }
    if (typeof parsed.message === 'string') return parsed.message
    if (typeof parsed.error === 'string') return parsed.error
  } catch {
    // Not JSON: stderr has it.
  }
  return stderr.trim().replace(/^Error:\s*/, '') || stdout.trim() || 'bd failed without saying why.'
}

// bd stamps these itself, so they are never what somebody changed.
const STAMPS = ['updated_at', 'closed_at', 'closed_by_session']

// On a pull, bd prints a line for each bead it merged:
// Notice: auto-merged issue app-1; priority, updated_at settled last-write-wins (…)
export function replacedIn(stderr: string): Replaced[] {
  return [...stderr.matchAll(/auto-merged issue (\S+); (.+?) settled last-write-wins/g)]
    .map(([, id, fields]) => ({
      id,
      fields: fields.split(', ').filter((field) => !STAMPS.includes(field))
    }))
    .filter(({ fields }) => fields.length > 0)
}

// What `bd sync --json` came to, or null when it failed outright.
export function syncResult(
  code: number,
  stdout: string
): Exclude<SyncResult['status'], 'duplicates'> | null {
  if (code === 2) return 'conflict'
  if (code === 3) return 'busy'
  if (code === 4) return 'stuck'
  if (code !== 0) return null
  const { status } = JSON.parse(stdout) as { status?: string }
  if (status === 'no-remote') return status
  return status === 'ok' ? 'synced' : null
}

interface DiffRow {
  IssueID: string
  DiffType: 'added' | 'removed' | 'modified'
  OldValue: { title: string } | null
  NewValue: { title: string } | null
}

// `bd diff --json` answers in words, not JSON, when nothing differs.
export function diffRows(stdout: string): DiffRow[] {
  return stdout.trimStart().startsWith('No changes') ? [] : (JSON.parse(stdout) as DiffRow[])
}

const COMPARED = ['title', 'status', 'priority', 'assignee', 'issue_type', 'due_at'] as const

const TEXTS: readonly LongText[] = ['description', 'design', 'acceptance_criteria', 'notes']

type Fields = Pick<BeadDetail, (typeof COMPARED)[number] | LongText>

export function fieldChanges(before: Fields, now: Fields): FieldChange[] {
  const differs = (field: keyof Fields): boolean => (before[field] ?? '') !== (now[field] ?? '')
  return [
    ...COMPARED.filter(differs).map((field) => ({ field, from: before[field], to: now[field] })),
    ...TEXTS.filter(differs).map((field) => ({ field }))
  ]
}

// A row of `bd list --json`, which has the long text too.
export type FullBead = Bead & Fields

const labelsOf = (bead: Bead): string => [...(bead.labels ?? [])].sort().join(', ')

const linksOf = (bead: Bead): string =>
  (bead.dependencies ?? [])
    .filter(({ type }) => type !== 'parent-child')
    .map((link) => `${link.type} ${link.depends_on_id}`)
    .sort()
    .join()

function rowChanges(before: FullBead, now: FullBead): FieldChange[] {
  const more = [
    { field: 'parent', from: before.parent ?? '', to: now.parent ?? '' },
    { field: 'labels', from: labelsOf(before), to: labelsOf(now) },
    { field: 'comment_count', from: before.comment_count ?? 0, to: now.comment_count ?? 0 }
  ].filter(({ from, to }) => from !== to)
  return [
    ...fieldChanges(before, now),
    ...more,
    ...(linksOf(before) === linksOf(now) ? [] : [{ field: 'dependencies' }])
  ]
}

export function changedBeads(before: FullBead[], now: FullBead[]): ChangedBead[] {
  const was = new Map(before.map((bead) => [bead.id, bead]))
  const left = new Set(now.map((bead) => bead.id))
  return [
    ...now.flatMap((bead): ChangedBead[] => {
      const { id, title } = bead
      const old = was.get(id)
      if (!old) return [{ id, title, kind: 'added', changes: [] }]
      const changes = rowChanges(old, bead)
      return changes.length > 0 || old.updated_at !== bead.updated_at
        ? [{ id, title, kind: 'modified', changes }]
        : []
    }),
    ...before
      .filter(({ id }) => !left.has(id))
      .map(({ id, title }): ChangedBead => ({ id, title, kind: 'removed', changes: [] }))
  ]
}

export function changedMemories(before: Memory[], now: Memory[]): SyncReport['receivedMemories'] {
  const was = new Map(before.map(({ key, text }) => [key, text]))
  const left = new Set(now.map(({ key }) => key))
  return [
    ...now
      .filter(({ key, text }) => was.get(key) !== text)
      .map(({ key }) => ({ key, kind: was.has(key) ? ('modified' as const) : ('added' as const) })),
    ...before
      .filter(({ key }) => !left.has(key))
      .map(({ key }) => ({ key, kind: 'removed' as const }))
  ]
}

// What was unsent before a sync, without the changes that lost to a newer one: those came back
// with another value.
export function sentOf(unsent: ChangedBead[], received: ChangedBead[]): ChangedBead[] {
  const lost = new Set(
    received.flatMap(({ id, changes }) => changes.map(({ field }) => `${id} ${field}`))
  )
  return unsent.flatMap((bead) => {
    const changes = bead.changes.filter(({ field }) => !lost.has(`${bead.id} ${field}`))
    return bead.changes.length > 0 && changes.length === 0 ? [] : [{ ...bead, changes }]
  })
}

const plain = (title: string): string =>
  title
    .normalize('NFKC')
    .replace(/[\p{Pi}\p{Pf}'"`]/gu, '')
    .replace(/\p{Pd}/gu, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()

// Titles more than one bead has, give or take case, quotes and spaces. A bead closed as a
// duplicate has been dealt with.
export function sharedTitles(beads: Bead[]): string[] {
  const settled = /\b(duplicate|supersed(ed|es|ing))\b/i
  const seen = new Map<string, Bead[]>()
  for (const bead of beads) {
    if (bead.status === 'closed' && settled.test(bead.close_reason ?? '')) continue
    const key = plain(bead.title)
    seen.set(key, [...(seen.get(key) ?? []), bead])
  }
  return [...seen.values()].filter((same) => same.length > 1).map(([first]) => first.title)
}

const ID = /^[A-Za-z0-9][\w.-]*$/

// Refuses anything bd could read as a flag.
export function checkedId(id: string): string {
  if (!ID.test(id)) throw new Error(`Not a bead id: ${id}`)
  return id
}

// Any name, on one line.
const ASSIGNEE = /^\P{Cc}{0,200}$/u

// A status or a type.
const NAME = /^[a-z0-9][a-z0-9_-]*$/i

// One line, with something on it. bd says itself when one is too long.
const LINE = /^(?=.*\S)\P{Cc}+$/u

export type TextChange = Extract<BeadChange, { field: TextField }>

export const isText = (change: BeadChange): change is TextChange =>
  change.field === 'title' || TEXTS.some((field) => field === change.field)

export const inputOf = ({ field, value }: TextChange): string =>
  field === 'description' || field === 'design' ? value : ''

// Checked here as well as by its type: it comes from the renderer, and must not name another flag.
// A description and a design are only checked, since `inputOf` gives their text to bd on stdin.
export function changeFlags(change: BeadChange): string[] {
  const { field, value } = change
  if (field === 'status' && typeof value === 'string' && NAME.test(value))
    return [`--status=${value}`]
  if (field === 'issue_type' && typeof value === 'string' && NAME.test(value))
    return [`--type=${value}`]
  if (field === 'parent' && typeof value === 'string')
    return [`--parent=${value && checkedId(value)}`]
  if (field === 'priority' && Number.isInteger(value) && value >= 0 && value <= 4)
    return [`--priority=${value}`]
  if (field === 'assignee' && typeof value === 'string' && ASSIGNEE.test(value)) {
    const { takenFrom } = change
    if (takenFrom === undefined) return [`--assignee=${value}`]
    if (typeof takenFrom === 'string' && ASSIGNEE.test(takenFrom))
      return [`--assignee=${value}`, '--force', `--if-assignee=${takenFrom}`]
  }
  if (field === 'title' && typeof value === 'string' && LINE.test(value))
    return [`--title=${value}`]
  if (field === 'description' && typeof value === 'string')
    return ['--body-file=-', '--allow-empty-description']
  if (field === 'design' && typeof value === 'string') return ['--design-file=-']
  // bd takes these two only as a flag.
  if (field === 'acceptance_criteria' && typeof value === 'string') return [`--acceptance=${value}`]
  // bd won't replace notes unless it is told to, or empty them this way.
  if (field === 'notes' && typeof value === 'string')
    return value ? [`--notes=${value}`, '--force'] : ['--clear-notes']
  // bd reads labels as a row of CSV, where a comma would make two and a bare quote is an error.
  if (field === 'label' && typeof value === 'string' && LINE.test(value))
    return [`--${change.on ? 'add' : 'remove'}-label="${value.replaceAll('"', '""')}"`]
  throw new Error('Not a change Untai can make.')
}
