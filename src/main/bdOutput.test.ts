import { describe, expect, it } from 'vitest'
import type { Bead, BeadChange, BeadDetail, ChangedBead, Memory } from '@shared/types'
import {
  changeFlags,
  changedBeads,
  changedMemories,
  checkedId,
  diffRows,
  failureMessage,
  fieldChanges,
  inputOf,
  isAtLeast,
  parseVersion,
  refusedIn,
  replacedIn,
  sentOf,
  sharedTitles,
  syncResult,
  type FullBead,
  type TextChange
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

describe('refusedIn', () => {
  it('names each bead bd would not change, and why', () => {
    const line =
      '{"error":"2 of 3 issues failed to update","failed":[{"id":"a-1","error":"held by \\"Dewi\\""},{"id":"a-2","error":"no issue found"}],"schema_version":1}'
    expect(
      refusedIn(`cannot reassign a-1: held by "Dewi"\nError resolving a-2\n${line}\n`)
    ).toEqual([
      { id: 'a-1', reason: 'held by "Dewi"' },
      { id: 'a-2', reason: 'no issue found' }
    ])
  })

  it('names none when bd failed for another reason', () => {
    expect(refusedIn('')).toEqual([])
    expect(refusedIn('Error: database is locked\n')).toEqual([])
    expect(refusedIn('{"error":"no workspace"}')).toEqual([])
    expect(refusedIn('null')).toEqual([])
  })
})

describe('checkedId', () => {
  it('takes ids and refuses flags', () => {
    expect(checkedId('my-app-6b8.1.2')).toBe('my-app-6b8.1.2')
    expect(() => checkedId('--force')).toThrow()
    expect(() => checkedId('')).toThrow()
  })
})

describe('changeFlags', () => {
  it('takes an assignee, whatever the name starts with, or nobody', () => {
    expect(changeFlags({ field: 'assignee', value: 'Ana Lim' })).toEqual(['--assignee=Ana Lim'])
    expect(changeFlags({ field: 'assignee', value: '--db' })).toEqual(['--assignee=--db'])
    expect(changeFlags({ field: 'assignee', value: '', takenFrom: 'Ana' })).toEqual([
      '--assignee=',
      '--force',
      '--if-assignee=Ana'
    ])
    expect(() => changeFlags({ field: 'assignee', value: '', takenFrom: 'Ana\n' })).toThrow()
    expect(changeFlags({ field: 'assignee', value: '' })).toEqual(['--assignee='])
  })

  it('takes a status or a priority', () => {
    expect(changeFlags({ field: 'status', value: 'in_progress' })).toEqual(['--status=in_progress'])
    expect(changeFlags({ field: 'priority', value: 0 })).toEqual(['--priority=0'])
  })

  it('takes a title, and leaves a description for stdin', () => {
    expect(changeFlags({ field: 'title', value: '--db "x", y', from: '' })).toEqual([
      '--title=--db "x", y'
    ])
    expect(changeFlags({ field: 'description', value: 'Long', from: '' })).not.toContain('Long')
  })

  it('replaces or empties notes, which bd refuses unless told to', () => {
    expect(changeFlags({ field: 'notes', value: '-x', from: 'y' })).toEqual([
      '--notes=-x',
      '--force'
    ])
    expect(changeFlags({ field: 'notes', value: '', from: 'y' })).toEqual(['--clear-notes'])
  })

  it('gives a design to stdin, and acceptance criteria as a flag', () => {
    const design: TextChange = { field: 'design', value: 'Long', from: '' }
    expect([changeFlags(design), inputOf(design)]).toEqual([['--design-file=-'], 'Long'])
    const criteria: TextChange = { field: 'acceptance_criteria', value: '- [ ] a', from: '' }
    expect([changeFlags(criteria), inputOf(criteria)]).toEqual([['--acceptance=- [ ] a'], ''])
  })

  it('sets a type, and a parent or none', () => {
    expect(changeFlags({ field: 'issue_type', value: 'bug' })).toEqual(['--type=bug'])
    expect(changeFlags({ field: 'parent', value: 'app-1.2' })).toEqual(['--parent=app-1.2'])
    expect(changeFlags({ field: 'parent', value: '' })).toEqual(['--parent='])
  })

  it('quotes a label as CSV, so it stays one', () => {
    expect(changeFlags({ field: 'label', value: 'a"b, c', on: true })).toEqual([
      '--add-label="a""b, c"'
    ])
    expect(changeFlags({ field: 'label', value: 'ui', on: false })).toEqual(['--remove-label="ui"'])
  })

  it.each([
    { field: 'db', value: '/tmp/other' },
    { field: 'status', value: '' },
    { field: 'status', value: ['open'] },
    { field: 'assignee', value: 'two\nlines' },
    { field: 'assignee', value: null },
    { field: 'priority', value: 5 },
    { field: 'priority', value: '1' },
    { field: 'title', value: ' ' },
    { field: 'title', value: 'two\nlines' },
    { field: 'description', value: null },
    { field: 'notes', value: null },
    { field: 'issue_type', value: '' },
    { field: 'parent', value: '--db=x' },
    { field: 'parent', value: null },
    { field: 'label', value: '', on: true },
    { field: 'label', value: ['ui'], on: true }
  ])('refuses $field $value', (change) => {
    expect(() => changeFlags(change as unknown as BeadChange)).toThrow()
  })
})

describe('syncing', () => {
  it('says which newer changes were kept, leaving out what bd stamps itself', () => {
    const stderr = [
      'Notice: auto-merged issue app-1.2; priority, updated_at settled last-write-wins (the older side’s edit was superseded)',
      'Notice: auto-merged issue app-3; updated_at settled last-write-wins (the older side’s edit was superseded)',
      'Notice: auto-merged issue app-4; status, updated_at, closed_at, closed_by_session, close_reason settled last-write-wins (x)'
    ].join('\n')
    expect(replacedIn(stderr)).toEqual([
      { id: 'app-1.2', fields: ['priority'] },
      { id: 'app-4', fields: ['status', 'close_reason'] }
    ])
  })

  it('goes by the exit code', () => {
    expect(syncResult(0, '{"status":"ok"}')).toBe('synced')
    expect(syncResult(0, '{"status":"no-remote"}')).toBe('no-remote')
    expect(syncResult(1, '{"error":"x"}')).toBeNull()
    expect(syncResult(2, '{"status":"conflict"}')).toBe('conflict')
    expect(syncResult(3, '')).toBe('busy')
    expect(syncResult(4, '')).toBe('stuck')
  })
})

describe('sync report', () => {
  const bead = (id: string, more: Partial<FullBead> = {}): FullBead =>
    ({ id, title: id, status: 'open', priority: 2, updated_at: '1', ...more }) as FullBead
  const blocks = { issue_id: 'a', depends_on_id: 'b', type: 'blocks' }

  it('lists beads added, edited and deleted, and how', () => {
    const before = [bead('a', { labels: ['x', 'y'] }), bead('b'), bead('c'), bead('d')]
    const now = [
      bead('a', { labels: ['y', 'x', 'z'], comment_count: 2, parent: 'b', dependencies: [blocks] }),
      bead('b', { description: 'Long', updated_at: '2' }),
      bead('d', { updated_at: '2' }),
      bead('e')
    ]
    expect(changedBeads(before, now)).toEqual([
      {
        id: 'a',
        title: 'a',
        kind: 'modified',
        changes: [
          { field: 'parent', from: '', to: 'b' },
          { field: 'labels', from: 'x, y', to: 'x, y, z' },
          { field: 'comment_count', from: 0, to: 2 },
          { field: 'dependencies' }
        ]
      },
      { id: 'b', title: 'b', kind: 'modified', changes: [{ field: 'description' }] },
      { id: 'd', title: 'd', kind: 'modified', changes: [] },
      { id: 'e', title: 'e', kind: 'added', changes: [] },
      { id: 'c', title: 'c', kind: 'removed', changes: [] }
    ])
    expect(changedBeads(now, now)).toEqual([])
  })

  it('lists memories', () => {
    const memory = (key: string, text = key): Memory => ({ key, text })
    expect(
      changedMemories(
        [memory('a'), memory('b'), memory('c')],
        [memory('a'), memory('b', 'x'), memory('d')]
      )
    ).toEqual([
      { key: 'b', kind: 'modified' },
      { key: 'd', kind: 'added' },
      { key: 'c', kind: 'removed' }
    ])
  })

  it('leaves out of what was sent the changes that lost', () => {
    const edited = (id: string, ...fields: string[]): ChangedBead => ({
      id,
      title: id,
      kind: 'modified',
      changes: fields.map((field) => ({ field }))
    })
    const added: ChangedBead = { id: 'n', title: 'n', kind: 'added', changes: [] }
    expect(
      sentOf(
        [edited('a', 'priority', 'status'), edited('b', 'priority'), edited('c'), added],
        [edited('a', 'priority'), edited('b', 'priority')]
      )
    ).toEqual([edited('a', 'status'), edited('c'), added])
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
