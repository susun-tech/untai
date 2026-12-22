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

const DATE = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' })

export const dateLabel = (iso: string): string => DATE.format(new Date(iso))

const SHORT_DATE = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' })

export const shortDateLabel = (iso: string): string => SHORT_DATE.format(new Date(iso))

export const initials = (name: string): string => name.trim().slice(0, 2).toUpperCase()
