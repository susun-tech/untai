import type {
  BeadChange,
  ChangedBead,
  FieldChange,
  Replaced,
  SyncReport,
  Refused
} from '@shared/types'

export const PRIORITIES = [
  { value: '0', label: 'P0 Critical' },
  { value: '1', label: 'P1 High' },
  { value: '2', label: 'P2 Medium' },
  { value: '3', label: 'P3 Low' },
  { value: '4', label: 'P4 Backlog' }
]

export const TYPES = [
  { value: 'task', label: 'Task' },
  { value: 'bug', label: 'Bug' },
  { value: 'feature', label: 'Feature' },
  { value: 'chore', label: 'Chore' },
  { value: 'epic', label: 'Epic' }
]

export const STATUSES = ['open', 'in_progress', 'blocked', 'deferred', 'closed']

// in_progress is In progress; a project's own statuses read the same way.
export function statusLabel(status: string): string {
  const words = status.replace(/[_-]+/g, ' ')
  return words.charAt(0).toUpperCase() + words.slice(1)
}

// `titleOf` names the bead a parent's id stands for.
export function changeLabel(change: BeadChange, titleOf = (id: string): string => id): string {
  const { field, value } = change
  if (field === 'status') return `Moved to ${statusLabel(value)}`
  if (field === 'assignee') return value ? `Assigned to ${value}` : 'Unassigned'
  if (field === 'label') return `Label “${value}” ${change.on ? 'added' : 'removed'}`
  if (field === 'issue_type') return `Type set to ${statusLabel(value)}`
  if (field === 'parent') return value ? `Put in “${titleOf(value)}”` : 'No longer in an epic'
  if (field === 'priority') return `Priority set to ${PRIORITIES[value]?.label ?? value}`
  return `${fieldLabel(field)} changed`
}

// `back` is the change that undid it.
export const undoneLabel = (back: BeadChange, titleOf?: (id: string) => string): string =>
  'from' in back
    ? `Undone. ${fieldLabel(back.field)} put back`
    : `Undone. ${changeLabel(back, titleOf)}`

// Which beads bd refused, then why, each reason once. bd writes the bead's own id into most reasons.
export function refusedLabel(refused: Refused[]): string {
  if (refused.length === 1) return refused[0].reason
  const reasons = refused.map(({ id, reason }) => {
    const itself = new RegExp(`(?<![\\w.-])${id.replaceAll('.', '\\.')}(?![\\w-]|\\.\\w)`, 'g')
    return reason.replace(itself, 'it')
  })
  return [refused.map(({ id }) => id).join(', '), ...new Set(reasons)].join('\n')
}

const FIELDS: Record<string, string> = {
  issue_type: 'Type',
  close_reason: 'Reason for closing',
  due_at: 'Due'
}

export const fieldLabel = (field: string): string => FIELDS[field] ?? statusLabel(field)

function valueLabel(field: string, value: string | number | undefined): string {
  if (field === 'priority') return `P${value ?? 0}`
  if (value === undefined || value === '') return field === 'assignee' ? 'Unassigned' : 'None'
  return field === 'due_at'
    ? dateLabel(String(value))
    : ['assignee', 'parent', 'labels', 'title'].includes(field)
      ? String(value)
      : statusLabel(String(value))
}

const SHORT = [
  'title',
  'status',
  'priority',
  'assignee',
  'issue_type',
  'due_at',
  'parent',
  'labels'
]

export const KINDS: Record<ChangedBead['kind'], string> = {
  added: 'New',
  removed: 'Deleted',
  modified: 'Edited'
}

export const counted = (count: number, one: string, many = `${one}s`): string =>
  `${count} ${count === 1 ? one : many}`

// 3 beads and 1 memory brought in, 2 beads sent
export function reportLabel({ received, receivedMemories, sent }: SyncReport): string {
  const came = [
    ...(received.length > 0 ? [counted(received.length, 'bead')] : []),
    ...(receivedMemories.length > 0 ? [counted(receivedMemories.length, 'memory', 'memories')] : [])
  ]
  return [
    ...(came.length > 0 ? [`${came.join(' and ')} brought in`] : []),
    ...(sent?.length ? [`${counted(sent.length, 'bead')} sent`] : [])
  ].join(', ')
}

// Priority: P2 → P0. Text is only said to be edited.
export function fieldChangeLabel({ field, from, to }: FieldChange): string {
  if (field === 'comment_count') {
    const added = Number(to) - Number(from)
    return added > 0 ? counted(added, 'new comment') : counted(-added, 'comment') + ' deleted'
  }
  const name = fieldLabel(field)
  if (!SHORT.includes(field)) return `${name} edited`
  return `${name}: ${valueLabel(field, from)} → ${valueLabel(field, to)}`
}

// Priority and assignee on app-1
export function replacedLabel({ id, fields }: Replaced): string {
  const names = fields.map(fieldLabel)
  const [first, ...rest] = names
  const all = [first, ...rest.map((name) => name.charAt(0).toLowerCase() + name.slice(1))]
  return `${all.length > 1 ? `${all.slice(0, -1).join(', ')} and ${all.at(-1)}` : first} on ${id}`
}

const DATE = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' })

export const dateLabel = (iso: string): string => DATE.format(new Date(iso))

const MOMENT = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })

export const momentLabel = (iso: string): string => MOMENT.format(new Date(iso))

const SHORT_DATE = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' })

export const shortDateLabel = (iso: string): string => SHORT_DATE.format(new Date(iso))

const HOUR_OF = { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' } as const
const SHORT_HOUR = new Intl.DateTimeFormat(undefined, HOUR_OF)
const FULL_HOUR = new Intl.DateTimeFormat(undefined, { ...HOUR_OF, year: 'numeric' })

// The hours, days or weeks a chart covers. The year goes only when they are all in this one.
export function momentsLabel(
  unit: 'hour' | 'day' | 'week',
  moments: { at: Date }[],
  now = new Date()
): string[] {
  const thisYear = moments.every(({ at }) => at.getFullYear() === now.getFullYear())
  const date = thisYear ? SHORT_DATE : DATE
  const hour = thisYear ? SHORT_HOUR : FULL_HOUR
  return moments.map(({ at }) =>
    unit === 'hour' ? hour.format(at) : (unit === 'week' ? 'Week of ' : '') + date.format(at)
  )
}

const AGO = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto', style: 'short' })
const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

// 5 min ago, 3 hr ago, yesterday; a date once it is a month old.
export function agoLabel(iso: string, now = Date.now()): string {
  const past = Math.max(0, now - Date.parse(iso))
  if (past < HOUR) return AGO.format(-Math.floor(past / MINUTE), 'minute')
  if (past < DAY) return AGO.format(-Math.floor(past / HOUR), 'hour')
  if (past < 30 * DAY) return AGO.format(-Math.floor(past / DAY), 'day')
  return dateLabel(iso)
}

export const initials = (name: string): string => name.trim().slice(0, 2).toUpperCase()
