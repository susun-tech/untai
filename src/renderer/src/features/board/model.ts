import type { Bead } from '@shared/types'

// Loose beads are the ones with no epic above them.
export type View =
  | { kind: 'all' | 'active' | 'ready' | 'mine' | 'due' | 'epics' | 'loose' | 'memories' | 'syncs' }
  | { kind: 'epic'; id: string }

export const CLOSED = 'closed'

export const NO_EPIC = 'No epic'

// The columns always shown, in order. A project's other statuses (deferred, its own) get one only
// while they hold something.
const COLUMNS = ['open', 'in_progress', 'blocked', CLOSED]

export interface Progress {
  done: number
  total: number
}

export interface Epic extends Progress {
  bead: Bead
}

export interface Index {
  byId: Map<string, Bead>
  children: Map<string, Bead[]>
  // For every bead with something under it, counted at any depth.
  progress: Map<string, Progress>
  // The epics with nothing above them, which All epics lists. An epic inside another is a card.
  epics: Epic[]
  loose: Bead[]
}

export const EPIC_SORTS = ['title', 'priority', 'status', 'completion', 'beads'] as const

export interface EpicSort {
  by: (typeof EPIC_SORTS)[number]
  descending: boolean
}

// Rounded down, so only an epic with nothing left reads 100%. Null with nothing in it.
export const percentOf = ({ done, total }: Progress): number | null =>
  total ? Math.floor((100 * done) / total) : null

const EPIC_ORDER: Record<EpicSort['by'], (a: Epic, b: Epic) => number> = {
  title: (a, b) => a.bead.title.localeCompare(b.bead.title),
  priority: (a, b) => a.bead.priority - b.bead.priority,
  status: (a, b) => statusRank(a.bead.status) - statusRank(b.bead.status),
  completion: (a, b) => a.done / a.total - b.done / b.total,
  beads: (a, b) => a.total - b.total
}

const statusRank = (status: string): number => {
  if (status === CLOSED) return COLUMNS.length
  const at = COLUMNS.indexOf(status)
  return at === -1 ? COLUMNS.length - 1 : at
}

const inOrder = (statuses: Iterable<string>): string[] =>
  [...statuses].sort((a, b) => statusRank(a) - statusRank(b) || a.localeCompare(b))

// Ties keep the order they came in: priority, then title. An epic with nothing in it has no
// completion, so it goes last either way.
export function sortEpics(epics: Epic[], { by, descending }: EpicSort): Epic[] {
  return epics.toSorted((a, b) => {
    if (by === 'completion' && !(a.total && b.total))
      return Number(a.total === 0) - Number(b.total === 0)
    return descending ? EPIC_ORDER[by](b, a) : EPIC_ORDER[by](a, b)
  })
}

const isTopEpic = (bead: Bead, byId: Map<string, Bead>): boolean =>
  bead.issue_type === 'epic' && !(bead.parent && byId.has(bead.parent))

export function descendants(id: string, children: Map<string, Bead[]>): Bead[] {
  const found = new Map<string, Bead>()
  const waiting = [id]
  while (waiting.length) {
    for (const child of children.get(waiting.pop()!) ?? []) {
      if (child.id === id || found.has(child.id)) continue
      found.set(child.id, child)
      waiting.push(child.id)
    }
  }
  return [...found.values()]
}

export const progressOf = (beads: Bead[]): Progress => ({
  done: beads.filter((bead) => bead.status === CLOSED).length,
  total: beads.length
})

export function indexBeads(beads: Bead[]): Index {
  const byId = new Map(beads.map((bead) => [bead.id, bead]))
  const children = new Map<string, Bead[]>()
  for (const bead of beads) {
    if (!bead.parent) continue
    const siblings = children.get(bead.parent)
    if (siblings) siblings.push(bead)
    else children.set(bead.parent, [bead])
  }
  const progress = new Map<string, Progress>()
  const inEpics = new Set<Bead>()
  for (const id of children.keys()) {
    const inside = descendants(id, children)
    progress.set(id, progressOf(inside))
    if (byId.get(id)?.issue_type === 'epic') for (const bead of inside) inEpics.add(bead)
  }
  const epics = beads
    .filter((bead) => isTopEpic(bead, byId))
    .map((bead) => ({ bead, ...(progress.get(bead.id) ?? { done: 0, total: 0 }) }))
    .sort((a, b) => a.bead.priority - b.bead.priority || a.bead.title.localeCompare(b.bead.title))
  const loose = beads.filter((bead) => !inEpics.has(bead) && !isTopEpic(bead, byId))
  return { byId, children, progress, epics, loose }
}

// The bead moved to a status, with the dates bd gives it. It drops the closing date of one that
// reopens, and keeps the first start.
export function withStatus(bead: Bead, status: string, now = new Date()): Bead {
  const at = now.toISOString()
  return {
    ...bead,
    status,
    updated_at: at,
    started_at: bead.started_at ?? (status === 'in_progress' ? at : undefined),
    closed_at: status === CLOSED ? at : undefined
  }
}

const closedLast = (beads: Bead[]): Bead[] =>
  beads.toSorted((a, b) => Number(a.status === CLOSED) - Number(b.status === CLOSED))

// The beads that had to close before this one could start, whether they have or not.
export const dependsOn = (bead: Bead, byId: Map<string, Bead>): Bead[] =>
  closedLast(
    (bead.dependencies ?? [])
      .filter((d) => d.type === 'blocks')
      .map((d) => byId.get(d.depends_on_id))
      .filter((b) => b !== undefined)
  )

// Those that still stop it from starting.
export const openBlockers = (bead: Bead, byId: Map<string, Bead>): Bead[] =>
  dependsOn(bead, byId).filter((b) => b.status !== CLOSED)

// The beads this one stops from starting, or did before they closed. Those come last.
export const blockedBy = (id: string, beads: Iterable<Bead>): Bead[] =>
  closedLast(
    [...beads].filter((bead) =>
      bead.dependencies?.some((d) => d.type === 'blocks' && d.depends_on_id === id)
    )
  )

// Its status is usually still open: bd's own blocked is one somebody sets by hand.
export const isWaiting = (bead: Bead, byId: Map<string, Bead>): boolean =>
  bead.status !== CLOSED && openBlockers(bead, byId).length > 0

// Every word typed must be somewhere in the bead's id, title, labels or assignee.
export const matches = (bead: Bead, query: string): boolean =>
  matchesText([bead.id, bead.title, bead.assignee ?? '', ...(bead.labels ?? [])].join(' '), query)

export function matchesText(text: string, query: string): boolean {
  const within = text.toLowerCase()
  return query
    .toLowerCase()
    .split(/\s+/)
    .every((word) => within.includes(word))
}

// A date alone is midnight as that day starts, and what is due today isn't late yet.
export function isOverdue({ due_at, status }: Bead, now = new Date()): boolean {
  if (!due_at || status === CLOSED) return false
  return new Date(due_at).setHours(0, 0, 0, 0) < new Date(now).setHours(0, 0, 0, 0)
}

// Late, or due within a week.
export function isDueSoon({ due_at, status }: Bead, now = new Date()): boolean {
  if (!due_at || status === CLOSED) return false
  const last = new Date(now)
  last.setDate(last.getDate() + 7)
  return new Date(due_at).setHours(0, 0, 0, 0) <= last.setHours(0, 0, 0, 0)
}

export const FILTER_FIELDS = ['priority', 'type', 'assignee', 'label'] as const
export type FilterField = (typeof FILTER_FIELDS)[number]
export type Filters = Record<FilterField, string[]> & {
  status: string[]
  waiting: boolean
  overdue: boolean
}

export const NO_FILTERS: Filters = {
  status: [],
  waiting: false,
  priority: [],
  type: [],
  label: [],
  assignee: [],
  overdue: false
}

// What a bead without a label or an assignee is filed under.
export const NONE = ''

export function valuesOf(bead: Bead, field: FilterField): string[] {
  if (field === 'priority') return [String(bead.priority)]
  if (field === 'type') return [bead.issue_type]
  if (field === 'assignee') return [bead.assignee ?? NONE]
  return bead.labels?.length ? bead.labels : [NONE]
}

// Any of the values chosen for a field will do, and every field with some must agree.
export function passes(bead: Bead, filters: Filters, byId: Map<string, Bead>): boolean {
  if (filters.status.length > 0 && !filters.status.includes(bead.status)) return false
  if (filters.waiting && !isWaiting(bead, byId)) return false
  if (filters.overdue && !isOverdue(bead)) return false
  return FILTER_FIELDS.every(
    (field) =>
      filters[field].length === 0 ||
      valuesOf(bead, field).some((value) => filters[field].includes(value))
  )
}

export const isFiltering = (filters: Filters): boolean =>
  filters.overdue ||
  filters.waiting ||
  filters.status.length > 0 ||
  FILTER_FIELDS.some((field) => filters[field].length > 0)

export interface Choice {
  value: string
  count: number
}

// The values a field has among some beads. One already chosen stays, so it can be unchosen.
export function choicesOf(beads: Bead[], field: FilterField, chosen: string[]): Choice[] {
  const counts = new Map(chosen.map((value) => [value, 0]))
  for (const bead of beads)
    for (const value of new Set(valuesOf(bead, field)))
      counts.set(value, (counts.get(value) ?? 0) + 1)
  return [...counts]
    .map(([value, count]) => ({ value, count }))
    .sort(
      (a, b) =>
        Number(a.value === NONE) - Number(b.value === NONE) || a.value.localeCompare(b.value)
    )
}

// The statuses some beads have, in the board's order. One already chosen stays here too.
export function statusesIn(beads: Bead[], chosen: string[]): Choice[] {
  const counts = new Map(chosen.map((value) => [value, 0]))
  for (const { status } of beads) counts.set(status, (counts.get(status) ?? 0) + 1)
  return inOrder(counts.keys()).map((value) => ({ value, count: counts.get(value) ?? 0 }))
}

// The value they all have, or undefined.
export const shared = <T>([first, ...rest]: T[]): T | undefined =>
  rest.every((value) => value === first) ? first : undefined

// Everyone with a bead or who wrote one, and how many they have.
export function peopleIn(beads: Bead[]): Choice[] {
  const counts = new Map<string, number>()
  for (const { assignee, created_by } of beads) {
    if (assignee) counts.set(assignee, (counts.get(assignee) ?? 0) + 1)
    if (created_by && !counts.has(created_by)) counts.set(created_by, 0)
  }
  return [...counts]
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value))
}

// By name, so ticking one doesn't move it.
export const labelsIn = (beads: Bead[]): Choice[] =>
  choicesOf(beads, 'label', []).filter(({ value }) => value !== NONE)

// `me` is the name whose beads are Mine.
export function beadsIn(
  view: View,
  beads: Bead[],
  { byId, children, loose }: Index,
  ready: ReadonlySet<string>,
  { me = '', withTopEpics = false } = {}
): Bead[] {
  if (view.kind === 'epic') return descendants(view.id, children)
  if (['epics', 'memories', 'syncs'].includes(view.kind)) return []
  if (view.kind === 'loose') return loose
  // All epics says neither who has an epic nor when it is due, so these two keep the epics.
  if (view.kind === 'mine')
    return beads.filter(({ assignee, status }) => me && assignee === me && status !== CLOSED)
  if (view.kind === 'due') return beads.filter((bead) => isDueSoon(bead))
  return beads.filter((bead) => {
    if (!withTopEpics && isTopEpic(bead, byId)) return false
    if (view.kind === 'ready') return ready.has(bead.id)
    return view.kind === 'all' || bead.status !== CLOSED
  })
}

// The epics some beads can go in, by title: not one of them or one inside them, which would make a
// loop. The parent they share is among them, whatever it is.
export function parentsFor(beads: Bead[], { byId, children }: Index): Bead[] {
  const inside = new Set(
    beads.flatMap(({ id }) => [id, ...descendants(id, children).map((bead) => bead.id)])
  )
  const parent = shared(beads.map((bead) => bead.parent))
  return [...byId.values()]
    .filter(
      (bead) =>
        bead.id === parent ||
        (bead.issue_type === 'epic' && bead.status !== CLOSED && !inside.has(bead.id))
    )
    .sort((a, b) => a.title.localeCompare(b.title))
}

export interface Column {
  status: string
  beads: Bead[]
}

const byPriority = (a: Bead, b: Bead): number =>
  a.priority - b.priority || b.updated_at.localeCompare(a.updated_at)

const byClosing = (a: Bead, b: Bead): number =>
  (b.closed_at ?? b.updated_at).localeCompare(a.closed_at ?? a.updated_at)

export const BEAD_SORTS = [
  'priority',
  'updated',
  'stalest',
  'newest',
  'oldest',
  'due',
  'title',
  'author',
  'author-z',
  'assignee',
  'assignee-z'
] as const
export type BeadSort = (typeof BEAD_SORTS)[number]

// The beads with nobody come after every one with, whichever way the names go.
const byPerson =
  (field: 'created_by' | 'assignee', backwards = false) =>
  (a: Bead, b: Bead): number => {
    const [first, second] = backwards ? [b, a] : [a, b]
    return (
      Number(!a[field]) - Number(!b[field]) ||
      (first[field] ?? '').localeCompare(second[field] ?? '') ||
      byPriority(a, b)
    )
  }

const BEAD_ORDER: Record<BeadSort, (a: Bead, b: Bead) => number> = {
  priority: byPriority,
  updated: (a, b) => b.updated_at.localeCompare(a.updated_at),
  stalest: (a, b) => a.updated_at.localeCompare(b.updated_at),
  newest: (a, b) => b.created_at.localeCompare(a.created_at),
  oldest: (a, b) => a.created_at.localeCompare(b.created_at),
  // The ones without a date come after every one with.
  due: (a, b) =>
    Number(!a.due_at) - Number(!b.due_at) ||
    (a.due_at ?? '').localeCompare(b.due_at ?? '') ||
    byPriority(a, b),
  title: (a, b) => a.title.localeCompare(b.title),
  author: byPerson('created_by'),
  'author-z': byPerson('created_by', true),
  assignee: byPerson('assignee'),
  'assignee-z': byPerson('assignee', true)
}

// `chosen` are the statuses filtered by, which are then the only columns, empty or not. Sorted by
// priority, closed beads still go by when they closed: theirs says little by then.
export function columnsOf(
  beads: Bead[],
  sort: BeadSort = 'priority',
  chosen: string[] = []
): Column[] {
  const groups = Map.groupBy(beads, (bead) => bead.status)
  const statuses = chosen.length > 0 ? chosen : new Set([...COLUMNS, ...groups.keys()])
  return inOrder(statuses).map((status) => ({
    status,
    beads: (groups.get(status) ?? []).sort(
      status === CLOSED && sort === 'priority' ? byClosing : BEAD_ORDER[sort]
    )
  }))
}

export interface TreeNode {
  bead: Bead
  // Not in the view itself, and only here to show where the beads under it belong.
  context: boolean
  children: TreeNode[]
}

// The beads under their parents, with the parents the view leaves out put back. `top` is the epic
// on show, which its own tree leaves out.
export function treeOf(
  beads: Bead[],
  { byId }: Index,
  top: string | null,
  sort: BeadSort = 'priority'
): TreeNode[] {
  const closedLast = (a: TreeNode, b: TreeNode): number =>
    Number(a.bead.status === CLOSED) - Number(b.bead.status === CLOSED) ||
    BEAD_ORDER[sort](a.bead, b.bead)

  const nodes = new Map<string, TreeNode>()
  for (const bead of beads) nodes.set(bead.id, { bead, context: false, children: [] })
  // A Map visits what is added while it is walked, so this climbs to the top.
  for (const { bead } of nodes.values()) {
    const parent = bead.parent && bead.parent !== top ? byId.get(bead.parent) : undefined
    if (parent && !nodes.has(parent.id))
      nodes.set(parent.id, { bead: parent, context: true, children: [] })
  }

  const parentOf = ({ bead }: TreeNode): TreeNode | undefined =>
    bead.parent && bead.parent !== top ? nodes.get(bead.parent) : undefined
  // Beads that are each other's parents would never be reached from a root.
  const loops = (node: TreeNode): boolean => {
    const seen = new Set<TreeNode>([node])
    for (let up = parentOf(node); up; up = parentOf(up)) {
      if (seen.has(up)) return true
      seen.add(up)
    }
    return false
  }

  const roots: TreeNode[] = []
  for (const node of nodes.values()) {
    const parent = loops(node) ? undefined : parentOf(node)
    if (parent) parent.children.push(node)
    else roots.push(node)
  }
  for (const node of nodes.values()) node.children.sort(closedLast)
  return roots.sort(closedLast)
}

// Every node with something under it.
export function branchesOf(nodes: TreeNode[]): string[] {
  return nodes.flatMap(({ bead, children }) =>
    children.length ? [bead.id, ...branchesOf(children)] : []
  )
}
