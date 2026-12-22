import type { Bead, BeadChange, NewBead, Project } from '@shared/types'
import { toast } from '@ui-sdk/react/toast'
import { create } from 'zustand'
import { changeLabel } from '@renderer/lib/labels'
import { NO_FILTERS, type Filters, type View } from '@renderer/features/board/model'

export type Layout = 'board' | 'list' | 'hierarchy'

interface WorkspaceState {
  project: Project | null
  beads: Bead[]
  ready: ReadonlySet<string>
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
  // Counts what reached the store, so an open bead knows to read itself again.
  revision: number
  open: (project: Project) => void
  leave: () => void
  load: () => Promise<void>
  change: (id: string, change: BeadChange) => Promise<void>
  // Puts back the last change made here that is not undone yet.
  undo: () => Promise<void>
  add: (bead: NewBead) => Promise<void>
  comment: (id: string, text: string) => Promise<boolean>
  show: (view: View) => void
  select: (id: string | null) => void
  setExpanded: (expanded: boolean) => void
  setDraft: (id: string, text: string) => void
  setLayout: (layout: Layout) => void
  setQuery: (query: string) => void
  setFilters: (filters: Filters) => void
}

const EMPTY = {
  beads: [],
  ready: new Set<string>(),
  loading: false,
  loaded: false,
  error: null,
  view: { kind: 'active' } as View,
  query: '',
  filters: NO_FILTERS,
  selected: null,
  expanded: false,
  drafts: {}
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

// The change that would put a field back as it is now. bd drops the reason when a bead reopens.
function current(bead: Bead, field: BeadChange['field']): BeadChange {
  if (field === 'status') return { field, value: bead.status, reason: bead.close_reason }
  if (field === 'assignee') return { field, value: bead.assignee ?? '' }
  return { field, value: bead.priority }
}

export const useWorkspace = create<WorkspaceState>()((set, get) => {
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
      beads: s.beads.map((b) => (b.id === id ? { ...b, [to.field]: to.value } : b))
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
    if (!bead || current(bead, to.field).value !== to.value) {
      toast.dismiss(CHANGED)
      toast.error(failure, { description: 'It has changed again since.' })
      return
    }
    const worked = await save(failure, id, from, () =>
      toast(`Undone. ${changeLabel(from)}`, { id: CHANGED, description: title, action: undefined })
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
      if (!bead) return
      const change = { id, title: bead.title, from: current(bead, to.field), to }
      made.push(change)
      const worked = await save(`Couldn’t change ${id}`, id, to, () => {
        // Undone already, by the keyboard, before it was even saved.
        if (!made.includes(change)) return
        toast(changeLabel(to), {
          id: CHANGED,
          description: bead.title,
          duration: 8000,
          action: { label: 'Undo', dismiss: false, onAction: () => void putBack(change) }
        })
      })
      if (!worked) made = made.filter((one) => one !== change)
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
    setLayout: (layout) => set({ layout }),
    setQuery: (query) => set({ query }),
    setFilters: (filters) => set({ filters })
  }
})
