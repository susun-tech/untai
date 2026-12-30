import type { Bead } from '@shared/types'
import { describe, expect, it } from 'vitest'
import {
  beadsIn,
  blockedBy,
  NO_FILTERS,
  branchesOf,
  choicesOf,
  columnsOf,
  dependsOn,
  indexBeads,
  matches,
  isDueSoon,
  isOverdue,
  openBlockers,
  parentsFor,
  passes,
  peopleIn,
  percentOf,
  sortEpics,
  statusesIn,
  treeOf,
  withStatus,
  type Epic,
  type BeadSort,
  type EpicSort,
  type Filters,
  type TreeNode
} from './model'

function bead(id: string, rest: Partial<Bead> = {}): Bead {
  return {
    id,
    title: id,
    status: 'open',
    priority: 2,
    issue_type: 'task',
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    ...rest
  }
}

const ids = (beads: Bead[]): string[] => beads.map((b) => b.id)
const NONE = new Set<string>()

const beads = [
  bead('e', { issue_type: 'epic' }),
  bead('e.1', { parent: 'e', status: 'closed' }),
  bead('e.2', { parent: 'e', issue_type: 'epic' }),
  bead('e.2.1', { parent: 'e.2' }),
  bead('loose')
]

describe('epics', () => {
  it('count everything under them, at any depth', () => {
    const { epics } = indexBeads(beads)
    expect(epics.map((e) => [e.bead.id, e.done, e.total])).toEqual([['e', 1, 3]])
  })

  it('survive a parent loop', () => {
    const loop = [bead('a', { parent: 'b' }), bead('b', { parent: 'a' })]
    expect(ids(beadsIn({ kind: 'epic', id: 'a' }, loop, indexBeads(loop), NONE))).toEqual(['b'])
  })

  it('leave the beads with no epic above them, at any depth, as loose', () => {
    const some = [
      bead('epic', { issue_type: 'epic' }),
      bead('in', { parent: 'epic' }),
      bead('deep', { parent: 'in' }),
      bead('alone', { status: 'closed' }),
      bead('under', { parent: 'alone' }),
      bead('lost', { parent: 'gone' })
    ]
    const index = indexBeads(some)
    expect(ids(index.loose)).toEqual(['alone', 'under', 'lost'])
    expect(ids(beadsIn({ kind: 'loose' }, some, index, NONE))).toEqual(['alone', 'under', 'lost'])
  })

  it('whose parent is missing are still listed', () => {
    expect(
      indexBeads([bead('x', { issue_type: 'epic', parent: 'gone' })]).epics.map((e) => e.bead.id)
    ).toEqual(['x'])
  })
})

describe('sortEpics', () => {
  const epic = (id: string, done: number, total: number, rest: Partial<Bead> = {}): Epic => ({
    bead: bead(id, rest),
    done,
    total
  })
  const epics = [epic('none', 0, 0), epic('half', 1, 2), epic('done', 3, 3), epic('also', 2, 4)]
  const sorted = (by: EpicSort['by'], descending: boolean): string[] =>
    sortEpics(epics, { by, descending }).map((e) => e.bead.id)

  it('orders by completion, with ties as they were and empty epics last', () => {
    expect(sorted('completion', true)).toEqual(['done', 'half', 'also', 'none'])
    expect(sorted('completion', false)).toEqual(['half', 'also', 'done', 'none'])
  })

  it('orders by how many beads are inside, with ties as they were', () => {
    const some = [...epics, epic('two', 0, 2)]
    const byBeads = (descending: boolean): string[] =>
      sortEpics(some, { by: 'beads', descending }).map((e) => e.bead.id)
    expect(byBeads(true)).toEqual(['also', 'done', 'half', 'two', 'none'])
    expect(byBeads(false)).toEqual(['none', 'half', 'two', 'done', 'also'])
  })

  it('orders by title either way', () => {
    expect(sorted('title', false)).toEqual(['also', 'done', 'half', 'none'])
    expect(sorted('title', true)).toEqual(['none', 'half', 'done', 'also'])
  })

  it('orders statuses like the board, a project’s own before closed', () => {
    const some = ['closed', 'review', 'blocked', 'open'].map((status) =>
      epic(status, 0, 1, { status })
    )
    expect(sortEpics(some, { by: 'status', descending: false }).map((e) => e.bead.id)).toEqual([
      'open',
      'blocked',
      'review',
      'closed'
    ])
  })

  it('only calls an epic 100% with nothing left', () => {
    expect(percentOf({ done: 299, total: 300 })).toBe(99)
    expect(percentOf({ done: 3, total: 3 })).toBe(100)
    expect(percentOf({ done: 0, total: 0 })).toBeNull()
  })
})

describe('beadsIn', () => {
  const index = indexBeads(beads)

  it('leaves top-level epics to All epics, and keeps epics inside them', () => {
    expect(ids(beadsIn({ kind: 'all' }, beads, index, NONE))).toEqual([
      'e.1',
      'e.2',
      'e.2.1',
      'loose'
    ])
  })

  it('drops closed beads from Active, and follows bd for Ready', () => {
    expect(ids(beadsIn({ kind: 'active' }, beads, index, NONE))).not.toContain('e.1')
    expect(ids(beadsIn({ kind: 'ready' }, beads, index, new Set(['loose'])))).toEqual(['loose'])
  })
})

it('Mine has the open beads of one name, epics too, and nothing without a name', () => {
  const all = [
    bead('a', { assignee: 'Dewi' }),
    bead('b', { assignee: 'Dewi', issue_type: 'epic' }),
    bead('c', { assignee: 'Dewi', status: 'closed' }),
    bead('d', { assignee: 'dewi-dev' }),
    bead('e')
  ]
  const mine = (me: string): string[] =>
    ids(beadsIn({ kind: 'mine' }, all, indexBeads(all), NONE, { me }))
  expect(mine('Dewi')).toEqual(['a', 'b'])
  expect(mine('')).toEqual([])
})

it('due soon is a week from today or earlier, until it closes', () => {
  const now = new Date(2026, 5, 10, 18)
  const due = (day: number, status = 'open'): boolean =>
    isDueSoon(bead('a', { due_at: new Date(2026, 5, day, 9).toISOString(), status }), now)
  expect([due(1), due(10), due(17), due(18)]).toEqual([true, true, true, false])
  expect(due(1, 'closed')).toBe(false)
  expect(isDueSoon(bead('a'), now)).toBe(false)
})

describe('columnsOf', () => {
  it('puts other statuses before Closed, only when used', () => {
    expect(columnsOf([]).map((c) => c.status)).toEqual(['open', 'in_progress', 'blocked', 'closed'])
    expect(columnsOf([bead('a', { status: 'deferred' })]).map((c) => c.status)).toEqual([
      'open',
      'in_progress',
      'blocked',
      'deferred',
      'closed'
    ])
  })

  it('has only the statuses chosen, empty or not', () => {
    const some = [bead('a', { status: 'closed' })]
    expect(columnsOf(some, 'priority', ['closed', 'deferred']).map((c) => c.status)).toEqual([
      'deferred',
      'closed'
    ])
  })

  it('sorts by priority, and closed beads by when they closed', () => {
    const [open, , , closed] = columnsOf([
      bead('low', { priority: 3 }),
      bead('high', { priority: 0 }),
      bead('old', { status: 'closed', closed_at: '2026-01-01T00:00:00Z', priority: 0 }),
      bead('new', { status: 'closed', closed_at: '2026-02-01T00:00:00Z', priority: 4 })
    ])
    expect(ids(open.beads)).toEqual(['high', 'low'])
    expect(ids(closed.beads)).toEqual(['new', 'old'])
  })
})

it('parentsFor offers the open epics that would not make a loop, and the parent it has', () => {
  const all = [
    ...beads,
    bead('other', { issue_type: 'epic' }),
    bead('done', { issue_type: 'epic', status: 'closed' }),
    bead('in-done', { parent: 'done' }),
    bead('in-task', { parent: 'loose' })
  ]
  const index = indexBeads(all)
  const offered = (id: string): string[] => ids(parentsFor([index.byId.get(id)!], index))
  expect(offered('loose')).toEqual(['e', 'e.2', 'other'])
  expect(offered('e')).toEqual(['other'])
  expect(offered('e.2')).toEqual(['e', 'other'])
  expect(offered('in-done')).toEqual(['done', 'e', 'e.2', 'other'])
  expect(offered('in-task')).toEqual(['e', 'e.2', 'loose', 'other'])

  const both = (...some: string[]): string[] =>
    ids(
      parentsFor(
        some.map((id) => index.byId.get(id)!),
        index
      )
    )
  expect(both('loose', 'e.2')).toEqual(['e', 'other'])
  // Only one of them has that parent.
  expect(both('loose', 'in-done')).toEqual(['e', 'e.2', 'other'])
})

it('openBlockers ignores closed blockers and parents', () => {
  const all = [bead('done', { status: 'closed' }), bead('todo'), bead('parent')]
  const dep = (to: string, type: string): NonNullable<Bead['dependencies']>[number] => ({
    issue_id: 'x',
    depends_on_id: to,
    type
  })
  const x = bead('x', {
    dependencies: [dep('done', 'blocks'), dep('todo', 'blocks'), dep('parent', 'parent-child')]
  })
  expect(ids(openBlockers(x, indexBeads(all).byId))).toEqual(['todo'])
  expect(ids(dependsOn(x, indexBeads(all).byId))).toEqual(['todo', 'done'])
})

it('blockedBy lists what waits on a bead, closed ones last, and not what is inside it', () => {
  const on = (type: string): Partial<Bead> => ({
    dependencies: [{ issue_id: '', depends_on_id: 'x', type }]
  })
  const all = [
    bead('x'),
    bead('done', { status: 'closed', ...on('blocks') }),
    bead('todo', on('blocks')),
    bead('child', on('parent-child')),
    bead('other')
  ]
  expect(ids(blockedBy('x', all))).toEqual(['todo', 'done'])
})

it('matches wants every word, in any field', () => {
  const b = bead('ldg-1', { title: 'Rate-limit links', labels: ['security'], assignee: 'Dewi' })
  expect(matches(b, 'rate SECURITY dewi')).toBe(true)
  expect(matches(b, 'rate frontend')).toBe(false)
  expect(matches(b, '')).toBe(true)
})

describe('filters', () => {
  const some = [
    bead('a', { priority: 0, labels: ['api', 'web'], assignee: 'Dewi' }),
    bead('b', { priority: 1, labels: ['web'] }),
    bead('c', { priority: 1, issue_type: 'bug' })
  ]
  const left = (filters: Partial<Filters>): string[] =>
    ids(some.filter((b) => passes(b, { ...NO_FILTERS, ...filters }, new Map())))

  it('take any value of a field, and need every field', () => {
    expect(left({})).toEqual(['a', 'b', 'c'])
    expect(left({ priority: ['0', '1'] })).toEqual(['a', 'b', 'c'])
    expect(left({ priority: ['1'], label: ['api', 'web'] })).toEqual(['b'])
    expect(left({ label: [''] })).toEqual(['c'])
    expect(left({ assignee: [''], type: ['bug'] })).toEqual(['c'])
  })

  it('find what waits on another bead, whatever its status, until it is closed', () => {
    const waits = { dependencies: [{ issue_id: '', depends_on_id: 'first', type: 'blocks' }] }
    const all = [
      bead('first'),
      bead('open', waits),
      bead('begun', { ...waits, status: 'in_progress' }),
      bead('closed', { ...waits, status: 'closed' }),
      bead('blocked', { status: 'blocked' })
    ]
    const { byId } = indexBeads(all)
    const left = (filters: Partial<Filters>): string[] =>
      ids(all.filter((b) => passes(b, { ...NO_FILTERS, ...filters }, byId)))
    expect(left({ waiting: true })).toEqual(['open', 'begun'])
    expect(left({ status: ['open', 'blocked'] })).toEqual(['first', 'open', 'blocked'])
    expect(left({ status: ['open', 'blocked'], waiting: true })).toEqual(['open'])
  })

  it('offer the statuses in use, in the board’s order, with what is chosen kept', () => {
    const all = ['closed', 'review', 'open', 'open'].map((status, i) => bead(`${i}`, { status }))
    expect(statusesIn(all, ['blocked'])).toEqual([
      { value: 'open', count: 2 },
      { value: 'blocked', count: 0 },
      { value: 'review', count: 1 },
      { value: 'closed', count: 1 }
    ])
  })

  it('offer what the beads have, with nothing last and what is chosen kept', () => {
    expect(choicesOf(some, 'label', ['gone'])).toEqual([
      { value: 'api', count: 1 },
      { value: 'gone', count: 0 },
      { value: 'web', count: 2 },
      { value: '', count: 1 }
    ])
  })
})

describe('peopleIn', () => {
  it('counts what each person has, with authors who have nothing last', () => {
    expect(
      peopleIn([
        bead('a', { created_by: 'Mei', assignee: 'Dewi' }),
        bead('b', { created_by: 'Mei', assignee: 'Arun' }),
        bead('c', { created_by: 'Dewi', assignee: 'Dewi' })
      ])
    ).toEqual([
      { value: 'Dewi', count: 2 },
      { value: 'Arun', count: 1 },
      { value: 'Mei', count: 0 }
    ])
  })
})

describe('isOverdue', () => {
  const now = new Date(2026, 5, 10, 15)
  const due = (day: number, rest: Partial<Bead> = {}): boolean =>
    isOverdue(bead('a', { due_at: new Date(2026, 5, day).toISOString(), ...rest }), now)

  it('starts the day after, and never for a closed bead', () => {
    expect([due(9), due(10), due(11)]).toEqual([true, false, false])
    expect(due(9, { status: 'closed' })).toBe(false)
    expect(isOverdue(bead('a'), now)).toBe(false)
  })
})

describe('sorting beads', () => {
  const some = [
    bead('a', { priority: 3, created_at: '2026-01-02T00:00:00Z' }),
    bead('b', { priority: 1, due_at: '2026-03-02T00:00:00Z' }),
    bead('c', { priority: 2, due_at: '2026-03-01T00:00:00Z' })
  ]

  it('orders each column and the tree, with undated beads last by due date', () => {
    expect(ids(columnsOf(some)[0].beads)).toEqual(['b', 'c', 'a'])
    expect(ids(columnsOf(some, 'due')[0].beads)).toEqual(['c', 'b', 'a'])
    expect(ids(columnsOf(some, 'newest')[0].beads)[0]).toBe('a')
    const tree = treeOf(some, indexBeads(some), null, 'due')
    expect(tree.map((node) => node.bead.id)).toEqual(['c', 'b', 'a'])
  })

  it('orders by person either way, with nobody last and ties by priority', () => {
    const owned = [
      bead('none', { priority: 0 }),
      bead('dewi', { priority: 1, assignee: 'Dewi' }),
      bead('adi-low', { priority: 3, assignee: 'Adi' }),
      bead('adi-high', { priority: 2, assignee: 'Adi' })
    ]
    const by = (sort: BeadSort): string[] => ids(columnsOf(owned, sort)[0].beads)
    expect(by('assignee')).toEqual(['adi-high', 'adi-low', 'dewi', 'none'])
    expect(by('assignee-z')).toEqual(['dewi', 'adi-high', 'adi-low', 'none'])
  })
})

describe('treeOf', () => {
  const index = indexBeads(beads)
  const outline = (nodes: TreeNode[]): unknown[] =>
    nodes.map((n) => [n.context ? `(${n.bead.id})` : n.bead.id, ...outline(n.children)])

  it('nests at any depth, closed beads last', () => {
    const tree = treeOf(beads, index, null)
    expect(outline(tree)).toEqual([['e', ['e.2', ['e.2.1']], ['e.1']], ['loose']])
    expect(branchesOf(tree)).toEqual(['e', 'e.2'])
  })

  it('puts back the parents of what a filter left', () => {
    expect(outline(treeOf([beads[3]], index, null))).toEqual([['(e)', ['(e.2)', ['e.2.1']]]])
  })

  it('leaves out the epic on show', () => {
    expect(outline(treeOf([beads[3]], index, 'e'))).toEqual([['(e.2)', ['e.2.1']]])
  })

  it('still shows beads caught in a parent loop', () => {
    const loop = [
      bead('a', { parent: 'b' }),
      bead('b', { parent: 'a' }),
      bead('c', { parent: 'a' })
    ]
    expect(
      treeOf(loop, indexBeads(loop), null)
        .map((n) => n.bead.id)
        .sort()
    ).toEqual(['a', 'b', 'c'])
  })
})

it('a bead moved to a status has the dates bd gives it', () => {
  const now = new Date('2026-08-20T10:00:00Z')
  const at = now.toISOString()
  const begun = withStatus(bead('a'), 'in_progress', now)
  expect(begun).toMatchObject({ status: 'in_progress', started_at: at, updated_at: at })

  const later = new Date('2026-08-21T10:00:00Z')
  const closed = withStatus(begun, 'closed', later)
  expect(closed).toMatchObject({ started_at: at, closed_at: later.toISOString() })
  expect(withStatus(closed, 'open', later).closed_at).toBeUndefined()
  expect(withStatus(bead('b'), 'closed', later).started_at).toBeUndefined()
})
