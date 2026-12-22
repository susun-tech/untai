import type { Bead } from '@shared/types'
import { describe, expect, it } from 'vitest'
import {
  beadsIn,
  branchesOf,
  columnsOf,
  indexBeads,
  matches,
  openBlockers,
  treeOf,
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

  it('whose parent is missing still show in the sidebar', () => {
    expect(
      indexBeads([bead('x', { issue_type: 'epic', parent: 'gone' })]).epics.map((e) => e.bead.id)
    ).toEqual(['x'])
  })
})

describe('beadsIn', () => {
  const index = indexBeads(beads)

  it('leaves top-level epics to the sidebar, and keeps epics inside them', () => {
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
})

it('matches wants every word, in any field', () => {
  const b = bead('ldg-1', { title: 'Rate-limit links', labels: ['security'], assignee: 'Dewi' })
  expect(matches(b, 'rate SECURITY dewi')).toBe(true)
  expect(matches(b, 'rate frontend')).toBe(false)
  expect(matches(b, '')).toBe(true)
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
