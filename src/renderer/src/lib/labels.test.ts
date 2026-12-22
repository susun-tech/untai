import { expect, it } from 'vitest'
import { agoLabel, dateLabel } from './labels'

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
