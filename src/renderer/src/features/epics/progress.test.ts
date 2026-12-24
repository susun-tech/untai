import type { Bead } from '@shared/types'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { historyOf, sharesOf, type History } from './progress'

// Local times, as the chart's days are.
const at = (day: number, hour = 12): string => new Date(2026, 7, day, hour).toISOString()
const NOW = Date.parse(at(20))

function bead(created: string, rest: Partial<Bead> = {}): Bead {
  return {
    id: 'a',
    title: 'a',
    status: 'open',
    priority: 2,
    issue_type: 'task',
    created_at: created,
    updated_at: created,
    ...rest
  }
}

const closed = (created: string, closed_at: string, started_at?: string): Bead =>
  bead(created, { status: 'closed', closed_at, started_at })

const rows = (history: History | null): number[][] =>
  history!.moments.map(({ total, started, closed, closedThen }) => [
    total,
    started,
    closed,
    closedThen
  ])

describe('historyOf', () => {
  it('counts what there was as each day ended', () => {
    const history = historyOf(
      [
        closed(at(15), at(17, 23), at(16)),
        closed(at(15), at(18, 0)),
        bead(at(16), { status: 'in_progress', started_at: at(18) }),
        bead(at(19))
      ],
      NOW
    )
    expect(history!.unit).toBe('day')
    expect(history!.moments.map((moment) => moment.at.getDate())).toEqual([15, 16, 17, 18, 19, 20])
    expect(rows(history)).toEqual([
      [2, 0, 0, 0],
      [3, 1, 0, 0],
      [3, 0, 1, 1],
      [3, 1, 2, 1],
      [4, 1, 2, 0],
      [4, 1, 2, 0]
    ])
  })

  it('ends when the last bead closed, once all have', () => {
    const history = historyOf([closed(at(1), at(5)), closed(at(1), at(6))], NOW)
    expect(history!.moments).toHaveLength(6)
    expect(rows(history).at(-1)).toEqual([2, 0, 2, 1])
  })

  it('goes by the hour for short work, and by the week for long', () => {
    const short = historyOf([closed(at(15, 9), at(15, 11))], NOW)
    expect(short!.unit).toBe('hour')
    expect(rows(short)).toEqual([
      [1, 0, 0, 0],
      [1, 0, 0, 0],
      [1, 0, 1, 1]
    ])
    const long = historyOf([bead(new Date(2023, 0, 1).toISOString())], NOW)
    expect(long!.unit).toBe('week')
    expect(long!.moments.length).toBeLessThan(200)
  })

  it('counts as started only what still is', () => {
    const last = (rest: Partial<Bead>): number[] =>
      rows(historyOf([bead(at(10), { started_at: at(11), ...rest })], NOW)).at(-1)!
    expect(last({ status: 'open' })).toEqual([1, 0, 0, 0])
    expect(last({ status: 'deferred' })).toEqual([1, 0, 0, 0])
    expect(last({ status: 'blocked' })).toEqual([1, 1, 0, 0])
    expect(last({ status: 'in_review' })).toEqual([1, 1, 0, 0])
    expect(last({ status: 'in_progress', started_at: undefined })).toEqual([1, 1, 0, 0])
  })

  it('ends on the statuses there are now, whatever the dates say', () => {
    const odd = [
      // Closed before it was created, or without saying when, or in the future.
      closed(at(18), at(12)),
      bead(at(12), { status: 'closed' }),
      closed(at(12), at(30), at(29)),
      bead('nonsense'),
      bead(at(25), { status: 'in_progress', started_at: at(2) })
    ]
    const history = historyOf(odd, NOW)
    expect(rows(history).at(-1)!.slice(0, 3)).toEqual([5, 1, 3])
    for (const { total, started, closed: done } of history!.moments) {
      expect(started).toBeGreaterThanOrEqual(0)
      expect(started + done).toBeLessThanOrEqual(total)
    }
  })

  it('is nothing for an epic with nothing in it', () => {
    expect(historyOf([], NOW)).toBeNull()
  })
})

describe('historyOf, when the clocks change', () => {
  afterEach(() => void vi.unstubAllEnvs())

  it('starts each day at midnight after a day that had none', () => {
    vi.stubEnv('TZ', 'Africa/Cairo')
    const local = (day: number, hour: number, minute = 0): string =>
      new Date(2026, 3, day, hour, minute).toISOString()
    const history = historyOf(
      [closed(local(22, 12), local(27, 0, 30)), bead(local(22, 12))],
      Date.parse(local(28, 0, 30))
    )!
    expect(history.moments.map(({ at }) => `${at.getDate()} ${at.getHours()}`)).toEqual([
      '22 0',
      '23 0',
      '24 1',
      '25 0',
      '26 0',
      '27 0',
      '28 0'
    ])
    expect(history.moments.map(({ closedThen }) => closedThen)).toEqual([0, 0, 0, 0, 0, 1, 0])
  })

  it('starts in the right one of an hour that comes twice', () => {
    vi.stubEnv('TZ', 'Europe/London')
    const history = historyOf(
      [bead('2026-10-25T01:30:15.250Z')],
      Date.parse('2026-10-25T03:10:00Z')
    )!
    expect(history.moments.map(({ at, total }) => [at.toISOString(), total])).toEqual([
      ['2026-10-25T01:00:00.000Z', 1],
      ['2026-10-25T02:00:00.000Z', 1],
      ['2026-10-25T03:00:00.000Z', 1]
    ])
  })
})

describe('sharesOf', () => {
  it('puts the most beads first, and the ones with nobody last', () => {
    const beads = [
      bead(at(1)),
      bead(at(1)),
      bead(at(1), { assignee: 'Kumar', status: 'closed' }),
      bead(at(1), { assignee: 'Aisyah', labels: ['web', 'api'] }),
      bead(at(1), { assignee: 'Kumar', labels: ['web'] })
    ]
    expect(sharesOf(beads, 'assignee')).toEqual([
      { value: 'Kumar', done: 1, total: 2 },
      { value: 'Aisyah', done: 0, total: 1 },
      { value: '', done: 0, total: 2 }
    ])
    expect(sharesOf(beads, 'label').map(({ value, total }) => [value, total])).toEqual([
      ['web', 2],
      ['api', 1],
      ['', 3]
    ])
  })
})
