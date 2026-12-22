import type {
  Bead,
  BeadChange,
  BeadDetail,
  ChangedBead,
  FieldChange,
  Memory,
  Replaced,
  SyncReport,
  SyncResult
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

const TEXTS = ['description', 'design', 'acceptance_criteria', 'notes'] as const

type Fields = Pick<BeadDetail, (typeof COMPARED)[number] | (typeof TEXTS)[number]>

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

const STATUS = /^[a-z0-9][a-z0-9_-]*$/i

// Checked here as well as by its type: it comes from the renderer, and must not name another flag.
export function changeFlag({ field, value }: BeadChange): string {
  if (field === 'status' && typeof value === 'string' && STATUS.test(value))
    return `--status=${value}`
  if (field === 'priority' && Number.isInteger(value) && value >= 0 && value <= 4)
    return `--priority=${value}`
  if (field === 'assignee' && typeof value === 'string' && ASSIGNEE.test(value))
    return `--assignee=${value}`
  throw new Error('Not a change Untai can make.')
}
