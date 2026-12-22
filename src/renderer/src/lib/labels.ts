import type { BeadChange, Replaced } from '@shared/types'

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

export function changeLabel({ field, value }: BeadChange): string {
  if (field === 'status') return `Moved to ${statusLabel(value)}`
  if (field === 'assignee') return value ? `Assigned to ${value}` : 'Unassigned'
  return `Priority set to ${PRIORITIES[value]?.label ?? value}`
}

const FIELDS: Record<string, string> = { issue_type: 'Type', close_reason: 'Reason for closing' }

// Priority and assignee on app-1
export function replacedLabel({ id, fields }: Replaced): string {
  const names = fields.map((field) => FIELDS[field] ?? statusLabel(field))
  const [first, ...rest] = names
  const all = [first, ...rest.map((name) => name.charAt(0).toLowerCase() + name.slice(1))]
  return `${all.length > 1 ? `${all.slice(0, -1).join(', ')} and ${all.at(-1)}` : first} on ${id}`
}

const DATE = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' })

export const dateLabel = (iso: string): string => DATE.format(new Date(iso))

const SHORT_DATE = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' })

export const shortDateLabel = (iso: string): string => SHORT_DATE.format(new Date(iso))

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
