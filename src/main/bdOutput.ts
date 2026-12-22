import type { Bead, BeadChange, BeadDetail, FieldChange, Replaced, SyncResult } from '@shared/types'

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
export function syncResult(code: number, stdout: string, stderr: string): SyncResult | null {
  if (code === 2) return { status: 'conflict' }
  if (code === 3) return { status: 'busy' }
  if (code === 4) return { status: 'stuck' }
  if (code !== 0) return null
  const { status } = JSON.parse(stdout) as { status?: string }
  if (status === 'no-remote') return { status }
  return status === 'ok' ? { status: 'synced', replaced: replacedIn(stderr) } : null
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

const COMPARED = [
  'title',
  'status',
  'priority',
  'assignee',
  'issue_type',
  'due_at',
  'description',
  'design',
  'acceptance_criteria',
  'notes'
] as const

export function fieldChanges(before: BeadDetail, now: BeadDetail): FieldChange[] {
  return COMPARED.filter((field) => (before[field] ?? '') !== (now[field] ?? '')).map((field) => ({
    field,
    from: before[field],
    to: now[field]
  }))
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
