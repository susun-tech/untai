import type { Bead } from '@shared/types'
import { CLOSED, NONE, progressOf, valuesOf, type Progress } from '@renderer/features/board/model'

export type Unit = 'hour' | 'day' | 'week'

// How things stood as an hour, a day or a week ended.
export interface Moment {
  // When it began.
  at: Date
  total: number
  // Begun, and not closed yet.
  started: number
  closed: number
  // Of the closed ones, those that closed during it.
  closedThen: number
}

export interface History {
  unit: Unit
  moments: Moment[]
}

const MINUTE = 60 * 1000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

function startOf(unit: Unit, time: number): Date {
  const at = new Date(time)
  // Taken off, since setting them goes to the earlier of the two hours when the clocks go back.
  if (unit === 'hour') return new Date(time - at.getMinutes() * MINUTE - (time % MINUTE))
  at.setHours(0, 0, 0, 0)
  return at
}

// By the calendar, since a day is an hour shorter or longer when the clocks change.
function after(unit: Unit, at: Date): Date {
  if (unit === 'hour') return new Date(at.getTime() + HOUR)
  const next = new Date(at)
  next.setDate(next.getDate() + (unit === 'week' ? 7 : 1))
  // Where midnight itself was skipped, the day before began at one.
  return startOf(unit, next.getTime())
}

// When a bead was created, begun and closed. One put back to open isn't begun any more, though bd
// keeps its date. Imported dates can be missing or out of order, and the last moment must still
// agree with the statuses.
function datesOf(bead: Bead, now: number): { created: number; begun: number; closed: number } {
  const time = (iso: string | undefined, or: number): number => {
    const parsed = Date.parse(iso ?? '')
    return Number.isNaN(parsed) ? or : Math.min(parsed, now)
  }
  const { status, started_at } = bead
  const updated = time(bead.updated_at, now)
  const closed = status === CLOSED ? time(bead.closed_at, updated) : Infinity
  const created = Math.min(time(bead.created_at, updated), closed)
  const isBegun =
    status === CLOSED ||
    status === 'in_progress' ||
    (started_at !== undefined && status !== 'open' && status !== 'deferred')
  // Closed without ever being started, it was begun and closed at once.
  const begun = Math.min(time(started_at, status === CLOSED ? closed : updated), closed)
  return { created, begun: isBegun ? Math.max(created, begun) : Infinity, closed }
}

// Worked out from the dates bd keeps, so it knows nothing of beads deleted since, or closed and
// then reopened. It ends today, or when the last bead closed if all have.
export function historyOf(beads: Bead[], now = Date.now()): History | null {
  if (beads.length === 0) return null
  const dates = beads.map((bead) => datesOf(bead, now))
  const first = Math.min(...dates.map(({ created }) => created))
  const lastClosed = Math.max(...dates.map(({ closed }) => closed))
  const last = lastClosed === Infinity ? now : lastClosed
  const unit = last - first < 3 * DAY ? 'hour' : last - first < 366 * DAY ? 'day' : 'week'

  const moments: Moment[] = []
  for (let at = startOf(unit, first); at.getTime() <= last;) {
    const next = after(unit, at)
    const by = (field: 'created' | 'begun' | 'closed'): number =>
      dates.filter((date) => date[field] < next.getTime()).length
    const closed = by('closed')
    moments.push({
      at,
      total: by('created'),
      started: by('begun') - closed,
      closed,
      closedThen: closed - (moments.at(-1)?.closed ?? 0)
    })
    at = next
  }
  return { unit, moments }
}

export interface Share extends Progress {
  value: string
}

// How far along each assignee's or label's beads are, the most beads first. The ones with none
// come last.
export function sharesOf(beads: Bead[], field: 'assignee' | 'label'): Share[] {
  const groups = new Map<string, Bead[]>()
  for (const bead of beads)
    for (const value of new Set(valuesOf(bead, field)))
      groups.set(value, [...(groups.get(value) ?? []), bead])
  return [...groups]
    .map(([value, inside]) => ({ value, ...progressOf(inside) }))
    .sort(
      (a, b) =>
        Number(a.value === NONE) - Number(b.value === NONE) ||
        b.total - a.total ||
        a.value.localeCompare(b.value)
    )
}
