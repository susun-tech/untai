import { describe, expect, it } from 'vitest'
import {
  TYPES,
  agoLabel,
  changeLabel,
  dateLabel,
  momentsLabel,
  statusLabel,
  undoneLabel,
  refusedLabel
} from './labels'

it('names a status or a type bd has and Untai does not list', () => {
  expect(statusLabel('in_progress')).toBe('In progress')
  expect(statusLabel('decision')).toBe('Decision')
  for (const { value, label } of TYPES) expect(statusLabel(value)).toBe(label)
})

it('says what a change did', () => {
  expect(changeLabel({ field: 'status', value: 'in_progress' })).toBe('Moved to In progress')
  expect(changeLabel({ field: 'assignee', value: 'Dewi' })).toBe('Assigned to Dewi')
  expect(changeLabel({ field: 'assignee', value: '' })).toBe('Unassigned')
  expect(changeLabel({ field: 'priority', value: 0 })).toBe('Priority set to P0 Critical')
  expect(changeLabel({ field: 'label', value: 'ui', on: true })).toBe('Label “ui” added')
  expect(changeLabel({ field: 'title', value: 'B', from: 'A' })).toBe('Title changed')
  expect(changeLabel({ field: 'issue_type', value: 'bug' })).toBe('Type set to Bug')
  expect(changeLabel({ field: 'parent', value: 'a' }, () => 'Billing')).toBe('Put in “Billing”')
  expect(changeLabel({ field: 'parent', value: '' })).toBe('No longer in an epic')
})

it('says what an undo did', () => {
  expect(undoneLabel({ field: 'acceptance_criteria', value: 'A', from: 'B' })).toBe(
    'Undone. Acceptance criteria put back'
  )
  expect(undoneLabel({ field: 'title', value: 'A', from: 'B' })).toBe('Undone. Title put back')
  expect(undoneLabel({ field: 'label', value: 'ui', on: false })).toBe('Undone. Label “ui” removed')
})

it('says how long ago something was, then its date after a month', () => {
  const now = Date.parse('2026-06-30T12:00:00Z')
  const ago = (iso: string): string => agoLabel(iso, now)
  expect(ago('2026-06-30T11:55:30Z')).toMatch(/^4 min/)
  expect(ago('2026-06-30T09:00:00Z')).toMatch(/^3 h/)
  expect(ago('2026-06-29T11:00:00Z')).toBe('yesterday')
  expect(ago('2026-06-20T12:00:00Z')).toBe('10 days ago')
  expect(ago('2026-05-01T12:00:00Z')).toBe(dateLabel('2026-05-01T12:00:00Z'))
  // Another machine's clock can be ahead of this one.
  expect(ago('2026-06-30T12:05:00Z')).toBe(ago('2026-06-30T12:00:00Z'))
})

it('says the year of a chart’s moments unless they are all in this one', () => {
  const now = new Date(2026, 11, 25)
  const labels = (unit: 'hour' | 'day' | 'week', ...years: number[]): string[] =>
    momentsLabel(
      unit,
      years.map((year) => ({ at: new Date(year, 3, 30, 15) })),
      now
    )
  for (const unit of ['hour', 'day', 'week'] as const) {
    expect(labels(unit, 2026)[0]).not.toContain('2026')
    expect(labels(unit, 2025)[0]).toContain('2025')
    expect(labels(unit, 2025, 2026)[1]).toContain('2026')
  }
  expect(labels('week', 2026)[0]).toMatch(/^Week of /)
})

describe('refusedLabel', () => {
  it('gives the reason of one as it is', () => {
    expect(refusedLabel([{ id: 'a-1', reason: 'cannot close a-1: blocked' }])).toBe(
      'cannot close a-1: blocked'
    )
  })

  it('names every one first, then each reason once', () => {
    const held = (id: string): { id: string; reason: string } => ({
      id,
      reason: `cannot reassign ${id}: held by "Dewi"`
    })
    expect(
      refusedLabel([held('a-1'), held('a-1.2'), { id: 'a-3', reason: 'no a-31 or a-3.' }])
    ).toBe('a-1, a-1.2, a-3\ncannot reassign it: held by "Dewi"\nno a-31 or it.')
  })
})
