import { describe, expect, it } from 'vitest'
import type { Bead, BeadChange, BeadDetail } from '@shared/types'
import {
  changeFlag,
  checkedId,
  diffRows,
  failureMessage,
  fieldChanges,
  isAtLeast,
  parseVersion,
  sharedTitles,
  syncResult
} from './bdOutput'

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

describe('syncResult', () => {
  const ok = '{"status":"ok"}'

  it('says which newer changes were kept, leaving out what bd stamps itself', () => {
    const stderr = [
      'Notice: auto-merged issue app-1.2; priority, updated_at settled last-write-wins (the older side’s edit was superseded)',
      'Notice: auto-merged issue app-3; updated_at settled last-write-wins (the older side’s edit was superseded)',
      'Notice: auto-merged issue app-4; status, updated_at, closed_at, closed_by_session, close_reason settled last-write-wins (x)'
    ].join('\n')
    expect(syncResult(0, ok, stderr)).toEqual({
      status: 'synced',
      replaced: [
        { id: 'app-1.2', fields: ['priority'] },
        { id: 'app-4', fields: ['status', 'close_reason'] }
      ]
    })
  })

  it('goes by the exit code', () => {
    expect(syncResult(0, ok, '')).toEqual({ status: 'synced', replaced: [] })
    expect(syncResult(0, '{"status":"no-remote"}', '')).toEqual({ status: 'no-remote' })
    expect(syncResult(1, '{"error":"x"}', '')).toBeNull()
    expect(syncResult(2, '{"status":"conflict"}', '')).toEqual({ status: 'conflict' })
    expect(syncResult(3, '', '')).toEqual({ status: 'busy' })
    expect(syncResult(4, '', '')).toEqual({ status: 'stuck' })
  })
})

describe('sharedTitles', () => {
  const bead = (title: string, close_reason?: string): Bead =>
    ({ title, status: close_reason ? 'closed' : 'open', close_reason }) as Bead

  it('ignores case, quotes and spaces, and beads closed as duplicates', () => {
    expect(sharedTitles([bead('Name it “Chats”'), bead('name it  Chats'), bead('Other')])).toEqual([
      'Name it “Chats”'
    ])
    expect(sharedTitles([bead('A'), bead('A', 'Duplicate of app-1')])).toEqual([])
    expect(sharedTitles([bead('A'), bead('A', 'Done')])).toEqual(['A'])
  })
})

describe('unsent changes', () => {
  it('reads a diff, or the words bd has for none', () => {
    expect(diffRows('No changes between origin/main and HEAD\n')).toEqual([])
    expect(diffRows('[{"IssueID":"app-1","DiffType":"removed"}]')).toHaveLength(1)
  })

  it('compares fields, taking a missing one and an empty one as the same', () => {
    const before = { title: 'A', priority: 2, updated_at: '1' } as BeadDetail
    const now = { title: 'A', priority: 0, assignee: 'Dewi', notes: '', updated_at: '2' }
    expect(fieldChanges(before, now as BeadDetail)).toEqual([
      { field: 'priority', from: 2, to: 0 },
      { field: 'assignee', from: undefined, to: 'Dewi' }
    ])
  })
})
