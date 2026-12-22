import type { Bead } from '@shared/types'

export type View = { kind: 'all' | 'active' | 'ready' } | { kind: 'epic'; id: string }

export const CLOSED = 'closed'

// The columns always shown, in order. A project's other statuses (deferred, its own) get one only
// while they hold something.
const COLUMNS = ['open', 'in_progress', 'blocked', CLOSED]

export interface Epic {
  bead: Bead
  done: number
  total: number
}

export interface Index {
  byId: Map<string, Bead>
  children: Map<string, Bead[]>
  // The epics with nothing above them, which the sidebar lists. An epic inside another is a card.
  epics: Epic[]
}

const isTopEpic = (bead: Bead, byId: Map<string, Bead>): boolean =>
  bead.issue_type === 'epic' && !(bead.parent && byId.has(bead.parent))

function descendants(id: string, children: Map<string, Bead[]>): Bead[] {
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

export function indexBeads(beads: Bead[]): Index {
  const byId = new Map(beads.map((bead) => [bead.id, bead]))
  const children = new Map<string, Bead[]>()
  for (const bead of beads) {
    if (!bead.parent) continue
    const siblings = children.get(bead.parent)
    if (siblings) siblings.push(bead)
    else children.set(bead.parent, [bead])
  }
  const epics = beads
    .filter((bead) => isTopEpic(bead, byId))
    .map((bead) => {
      const inside = descendants(bead.id, children)
      return { bead, total: inside.length, done: inside.filter((b) => b.status === CLOSED).length }
    })
    .sort((a, b) => a.bead.priority - b.bead.priority || a.bead.title.localeCompare(b.bead.title))
  return { byId, children, epics }
}

// The open beads that stop this one from starting.
export function openBlockers(bead: Bead, byId: Map<string, Bead>): Bead[] {
  return (bead.dependencies ?? [])
    .filter((d) => d.type === 'blocks')
    .map((d) => byId.get(d.depends_on_id))
    .filter((b): b is Bead => b !== undefined && b.status !== CLOSED)
}

// Every word typed must be somewhere in the bead's id, title, labels or assignee.
export function matches(bead: Bead, query: string): boolean {
  const text = [bead.id, bead.title, bead.assignee ?? '', ...(bead.labels ?? [])]
    .join(' ')
    .toLowerCase()
  return query
    .toLowerCase()
    .split(/\s+/)
    .every((word) => text.includes(word))
}

export function beadsIn(
  view: View,
  beads: Bead[],
  { byId, children }: Index,
  ready: ReadonlySet<string>
): Bead[] {
  if (view.kind === 'epic') return descendants(view.id, children)
  return beads.filter((bead) => {
    if (isTopEpic(bead, byId)) return false
    if (view.kind === 'ready') return ready.has(bead.id)
    return view.kind === 'all' || bead.status !== CLOSED
  })
}

export interface Column {
  status: string
  beads: Bead[]
}

const byPriority = (a: Bead, b: Bead): number =>
  a.priority - b.priority || b.updated_at.localeCompare(a.updated_at)

const byClosing = (a: Bead, b: Bead): number =>
  (b.closed_at ?? b.updated_at).localeCompare(a.closed_at ?? a.updated_at)

export function columnsOf(beads: Bead[]): Column[] {
  const groups = Map.groupBy(beads, (bead) => bead.status)
  const others = [...groups.keys()].filter((status) => !COLUMNS.includes(status)).sort()
  const statuses = [...COLUMNS.slice(0, -1), ...others, CLOSED]
  return statuses.map((status) => ({
    status,
    beads: (groups.get(status) ?? []).sort(status === CLOSED ? byClosing : byPriority)
  }))
}
