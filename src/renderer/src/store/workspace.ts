import type { Bead, BeadChange, LongText, NewBead, Project } from '@shared/types'
import { toast } from '@ui-sdk/react/toast'
import { create } from 'zustand'
import { changeLabel, undoneLabel } from '@renderer/lib/labels'
import { NO_FILTERS, withStatus, type Filters, type View } from '@renderer/features/board/model'

export type Layout = 'board' | 'list' | 'hierarchy'

// `from` is the text it started from.
export interface Edit {
  from: string
  text: string
}

interface WorkspaceState {
  project: Project | null
  beads: Bead[]
  ready: ReadonlySet<string>
  // The name bd writes as from here. Empty until it is known.
  me: string
  loading: boolean
  loaded: boolean
  error: string | null
  view: View
  layout: Layout
  query: string
  filters: Filters
  selected: string | null
  // The open bead takes the whole space beside the sidebar.
  expanded: boolean
  // Comments not sent yet, by bead, so closing the panel doesn't lose one.
  drafts: Record<string, string>
  // Long text being edited, by bead and field (`app-1 notes`), kept the same way.
  edits: Record<string, Edit | null>
  // Counts what reached the store, so an open bead knows to read itself again.
  revision: number
  open: (project: Project) => void
  leave: () => void
  load: () => Promise<void>
  // Whether it was saved.
  change: (id: string, change: BeadChange) => Promise<boolean>
  // Puts back the last change made here that is not undone yet.
  undo: () => Promise<void>
  add: (bead: NewBead) => Promise<void>
  comment: (id: string, text: string) => Promise<boolean>
  show: (view: View) => void
  select: (id: string | null) => void
  setExpanded: (expanded: boolean) => void
  setDraft: (id: string, text: string) => void
  // Null when the editing is over.
  setEdit: (key: string, edit: Edit | null) => void
  setLayout: (layout: Layout) => void
  setQuery: (query: string) => void
  setFilters: (filters: Filters) => void
}

const EMPTY = {
  beads: [],
  ready: new Set<string>(),
  me: '',
  loading: false,
  loaded: false,
  error: null,
  view: { kind: 'active' } as View,
  query: '',
  filters: NO_FILTERS,
  selected: null,
  expanded: false,
  drafts: {},
  edits: {}
}

const reason = (error: unknown): string => (error instanceof Error ? error.message : String(error))

// Goes up with each write and each change of project. A load that started before one would bring
// back what it changed, so its result is dropped and the write's own load follows.
let epoch = 0

interface Made {
  id: string
  title: string
  from: BeadChange
  to: BeadChange
}

// What was changed here since the project opened, oldest first.
let made: Made[] = []

// One notice, so each change takes the place of the one before.
const CHANGED = 'changed'

const forget = (): void => {
  made = []
  toast.dismiss(CHANGED)
}

// The change that would take `to` back. bd drops the reason when a bead reopens.
function reverse(bead: Bead, to: BeadChange): BeadChange {
  const { field } = to
  if (field === 'status') return { field, value: bead.status, reason: bead.close_reason }
  if (field === 'assignee') return { field, value: bead.assignee ?? '' }
  if (field === 'priority') return { field, value: bead.priority }
  if (field === 'issue_type') return { field, value: bead.issue_type }
  if (field === 'parent') return { field, value: bead.parent ?? '' }
  if (field === 'label') return { ...to, on: !to.on }
  return { field, value: to.from, from: to.value }
}

// A row has none of a bead's long text, so whether that still holds is only known when it is saved.
const isLong = (to: BeadChange): to is Extract<BeadChange, { field: LongText }> =>
  'from' in to && to.field !== 'title'

function stillHolds(bead: Bead, to: BeadChange): boolean {
  if (isLong(to)) return true
  if (to.field === 'label') return (bead.labels ?? []).includes(to.value) === to.on
  return (bead[to.field] ?? '') === to.value
}

function applied(bead: Bead, to: BeadChange): Bead {
  if (isLong(to)) return bead
  if (to.field === 'status') return withStatus(bead, to.value)
  if (to.field !== 'label') return { ...bead, [to.field]: to.value }
  const others = (bead.labels ?? []).filter((label) => label !== to.value)
  return { ...bead, labels: to.on ? [...others, to.value].sort() : others }
}

export const useWorkspace = create<WorkspaceState>()((set, get) => {
  const titleOf = (id: string): string => get().beads.find((b) => b.id === id)?.title ?? id

  // Runs a write, then reads everything back, whether or not it worked.
  async function write(failure: string, run: (path: string) => Promise<unknown>): Promise<boolean> {
    const { project } = get()
    if (!project) return false
    epoch++
    let worked = true
    try {
      await run(project.path)
    } catch (error) {
      worked = false
      toast.error(failure, { description: reason(error), duration: 10_000 })
    }
    if (get().project?.path === project.path) {
      epoch++
      await get().load()
    }
    return worked
  }

  // Shown at once; the load after the write has the last word.
  function save(failure: string, id: string, to: BeadChange, done: () => void): Promise<boolean> {
    set((s) => ({
      beads: s.beads.map((b) => (b.id === id ? applied(b, to) : b))
    }))
    return write(failure, async (path) => {
      await window.api.beads.change(path, id, to)
      if (get().project?.path === path) done()
    })
  }

  async function putBack(change: Made): Promise<void> {
    if (!made.includes(change)) return
    made = made.filter((one) => one !== change)
    const { id, title, from, to } = change
    const failure = `Couldn’t undo the change to ${id}`
    const bead = get().beads.find((b) => b.id === id)
    if (!bead || !stillHolds(bead, to)) {
      toast.dismiss(CHANGED)
      toast.error(failure, { description: 'It has changed again since.' })
      return
    }
    const worked = await save(failure, id, from, () =>
      toast(undoneLabel(from, titleOf), { id: CHANGED, description: title, action: undefined })
    )
    if (!worked) toast.dismiss(CHANGED)
  }

  return {
    ...EMPTY,
    project: null,
    layout: 'board',
    revision: 0,

    open: (project) => {
      epoch++
      forget()
      set({ ...EMPTY, project })
      window.api.projects.me(project.path).then(
        (me) => get().project?.path === project.path && set({ me }),
        // Nothing is Mine until a name is picked.
        () => {}
      )
      void get().load()
    },
    leave: () => {
      epoch++
      forget()
      set({ ...EMPTY, project: null })
    },
    load: async () => {
      const { project } = get()
      if (!project) return
      const started = epoch
      set({ loading: true })
      try {
        const { beads, ready } = await window.api.beads.load(project.path)
        if (started !== epoch) return
        set((s) => ({
          beads,
          ready: new Set(ready),
          loading: false,
          loaded: true,
          error: null,
          revision: s.revision + 1
        }))
      } catch (error) {
        if (started === epoch) set({ loading: false, error: reason(error) })
      }
    },
    change: async (id, to) => {
      const bead = get().beads.find((b) => b.id === id)
      if (!bead) return false
      const change = { id, title: bead.title, from: reverse(bead, to), to }
      made.push(change)
      const worked = await save(`Couldn’t change ${id}`, id, to, () => {
        // Undone already, by the keyboard, before it was even saved.
        if (!made.includes(change)) return
        toast(changeLabel(to, titleOf), {
          id: CHANGED,
          description: to.field === 'title' ? to.value : bead.title,
          duration: 8000,
          action: { label: 'Undo', dismiss: false, onAction: () => void putBack(change) }
        })
      })
      if (!worked) made = made.filter((one) => one !== change)
      return worked
    },
    undo: async () => {
      const last = made.at(-1)
      if (last) await putBack(last)
    },
    add: async (bead) => {
      await write('Couldn’t create the bead', async (path) => {
        const id = await window.api.beads.create(path, bead)
        toast.success(`Created ${id}`, { description: bead.title })
      })
    },
    comment: (id, text) =>
      write('Couldn’t add the comment', (path) => window.api.beads.comment(path, id, text)),
    show: (view) => set({ view, expanded: false }),
    select: (selected) => set((s) => ({ selected, expanded: selected !== null && s.expanded })),
    setExpanded: (expanded) => set({ expanded }),
    setDraft: (id, text) => set((s) => ({ drafts: { ...s.drafts, [id]: text } })),
    setEdit: (key, edit) => set((s) => ({ edits: { ...s.edits, [key]: edit } })),
    setLayout: (layout) => set({ layout }),
    setQuery: (query) => set({ query }),
    setFilters: (filters) => set({ filters })
  }
})
