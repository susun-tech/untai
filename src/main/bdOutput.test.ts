import { describe, expect, it } from 'vitest'
import type { BeadChange } from '@shared/types'
import { changeFlag, checkedId, failureMessage, isAtLeast, parseVersion } from './bdOutput'

describe('bd version', () => {
  it('is read from what bd prints', () => {
    expect(parseVersion('bd version 1.4.1 (10e87ad8d: main@10e87ad8dcc5)')).toBe('1.4.1')
    expect(parseVersion('command not found')).toBeNull()
  })

  it('compares by number, not as text', () => {
    expect(isAtLeast('1.10.0', '1.4.0')).toBe(true)
    expect(isAtLeast('1.4.0', '1.4.0')).toBe(true)
    expect(isAtLeast('1.3.9', '1.4.0')).toBe(false)
    expect(isAtLeast('2.0.0', '1.4.0')).toBe(true)
  })
})

describe('failureMessage', () => {
  it('prefers the JSON message, then the JSON error', () => {
    expect(failureMessage('{"error":"no_beads_directory","message":"No workspace."}', 'x')).toBe(
      'No workspace.'
    )
    expect(failureMessage('{"error":"no issues found"}', 'x')).toBe('no issues found')
  })

  it('falls back to stderr', () => {
    expect(failureMessage('', 'Error: database is locked\n')).toBe('database is locked')
  })
})

describe('checkedId', () => {
  it('takes ids and refuses flags', () => {
    expect(checkedId('my-app-6b8.1.2')).toBe('my-app-6b8.1.2')
    expect(() => checkedId('--force')).toThrow()
    expect(() => checkedId('')).toThrow()
  })
})

describe('changeFlag', () => {
  it('takes an assignee, whatever the name starts with, or nobody', () => {
    expect(changeFlag({ field: 'assignee', value: 'Ana Lim' })).toBe('--assignee=Ana Lim')
    expect(changeFlag({ field: 'assignee', value: '--db' })).toBe('--assignee=--db')
    expect(changeFlag({ field: 'assignee', value: '' })).toBe('--assignee=')
  })

  it('takes a status or a priority', () => {
    expect(changeFlag({ field: 'status', value: 'in_progress' })).toBe('--status=in_progress')
    expect(changeFlag({ field: 'priority', value: 0 })).toBe('--priority=0')
  })

  it.each([
    { field: 'db', value: '/tmp/other' },
    { field: 'status', value: '' },
    { field: 'status', value: ['open'] },
    { field: 'assignee', value: 'two\nlines' },
    { field: 'assignee', value: null },
    { field: 'priority', value: 5 },
    { field: 'priority', value: '1' }
  ])('refuses $field $value', (change) => {
    expect(() => changeFlag(change as unknown as BeadChange)).toThrow()
  })
})
