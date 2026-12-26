import type { Bead, BeadChange, Change, LongText, NewBead, Project, Refused } from '@shared/types'
import { toast } from '@ui-sdk/react/toast'
import { create } from 'zustand'
import { changeLabel, counted, fieldLabel, refusedLabel, undoneLabel } from '@renderer/lib/labels'
import { NO_FILTERS, withStatus, type Filters, type View } from '@renderer/features/board/model'

export type Layout = 'board' | 'list' | 'hierarchy'

// `from` is the text it started from.
export interface Edit {
  from: string
  text: string
}

export interface WorkspaceState {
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
  // The bead in the side panel.
  opened: string | null
  // What is picked out in the board, list or hierarchy: one bead, or several in the list.
  selected: string[]
  // The list's are ticked, to be changed together. One that was only pressed isn't.
  ticking: boolean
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
  // The same change to each bead that needs it. Whether they were all saved, or, for a title, undone
  // before that. `inBd` is called before the reading back.
  change: (ids: string[], change: BeadChange, inBd?: () => void) => Promise<boolean>
  // Puts back the last change made here that is not undone yet.
  undo: () => Promise<void>
  // Why it wasn't created, or null once it was. It is for the caller to say.
  add: (bead: NewBead) => Promise<string | null>
  comment: (id: string, text: string, inBd?: () => void) => Promise<boolean>
  show: (view: View) => void
  // Null closes the panel, and leaves the selection.
  openBead: (id: string | null) => void
  // While the panel is open, it follows a single one that isn't ticked.
  select: (ids: string[], ticking?: boolean) => void
  setExpanded: (expanded: boolean) => void
  setDraft: (id: string, text: string) => void
  // Null when the editing is over.
  setEdit: (key: string, edit: Edit | null) => void
  setLayout: (layout: Layout) => void
  setQuery: (query: string) => void
  setFilters: (filters: Filters) => void
}

// Several beads picked in one place would be a surprise in the next.
const justOpened = ({ opened }: WorkspaceState): string[] => (opened === null ? [] : [opened])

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
  opened: null,
  selected: [],
  ticking: false,
  expanded: false,
  drafts: {},
  edits: {}
}

const reason = (error: unknown): string => (error instanceof Error ? error.message : String(error))

// Goes up with each write and each change of project. A load that started before one would bring
// back what it changed, so its result is dropped and the write's own load follows.
let epoch = 0

// One change to one bead or more, and what would take it back from each.
interface Made {
  to: BeadChange
  beads: { id: string; title: string; from: BeadChange }[]
  // Filled once bd has answered, which may be after it is undone.
  refused: Set<string>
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
  if (field === 'assignee') return { field, value: bead.assignee ?? '', takenFrom: to.value }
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

function applied(bead: Bead, to: BeadChange | undefined): Bead {
  if (!to || isLong(to)) return bead
  if (to.field === 'status') return withStatus(bead, to.value)
  if (to.field !== 'label') return { ...bead, [to.field]: to.value }
  const others = (bead.labels ?? []).filter((label) => label !== to.value)
  return { ...bead, labels: to.on ? [...others, to.value].sort() : others }
}

// The bead's title, or how many there are.
const named = (beads: { title: string }[]): string =>
  beads.length === 1 ? beads[0].title : counted(beads.length, 'bead')

// Its id, or how many there are.
const pointedAt = (ids: string[]): string =>
  ids.length === 1 ? ids[0] : counted(ids.length, 'bead')

// The beads that go back to the same thing go back together.
function together(beads: Made['beads']): Change[] {
  const groups = new Map<string, Change>()
  for (const { id, from } of beads) {
    const key = JSON.stringify(from)
    const group = groups.get(key)
    if (group) group.ids.push(id)
    else groups.set(key, { ids: [id], to: from })
  }
  return [...groups.values()]
}

export const useWorkspace = create<WorkspaceState>()((set, get) => {
  const titleOf = (id: string): string => get().beads.find((b) => b.id === id)?.title ?? id

  // Runs a write and reads everything back, whether or not it worked. `run` says false when it
  // didn't, once it has said so itself. `saved` is called before the reading back.
  async function write(
    failure: string,
    run: (path: string) => Promise<boolean | void>,
    saved?: () => void
  ): Promise<boolean> {
    const { project } = get()
    if (!project) return false
    epoch++
    let worked = true
    try {
      worked = (await run(project.path)) !== false
      if (worked) saved?.()
    } catch (error) {
      worked = false
      toast.error(failure, { description: reason(error), duration: 10_000 })
    }
    if (get().project?.path === project.path) {
      epoch++
      const back = get().load()
      // What was to be saved is unsaved again as soon as that is said.
      if (worked) await back
    }
    return worked
  }

  // Shown at once; the load after the write has the last word. `doing` is what failed if it does:
  // change, or undo the change to. `done` gets the ids bd didn't refuse, unless the project was left.
  // Nothing is said of those in `skip`, which bd had refused before: there was nothing to undo.
  function save(
    doing: string,
    changes: Change[],
    done: (saved: Set<string>) => void,
    skip?: Set<string>,
    inBd?: () => void
  ): Promise<boolean> {
    const ids = changes.flatMap((change) => change.ids)
    const next = new Map(changes.flatMap(({ ids, to }) => ids.map((id) => [id, to])))
    set((s) => ({ beads: s.beads.map((b) => applied(b, next.get(b.id))) }))
    return write(
      `Couldn’t ${doing} ${pointedAt(ids)}`,
      async (path) => {
        const answer = await window.api.beads.change(path, changes)
        const refused = answer.filter(({ id }) => !skip?.has(id))
        if (refused.length > 0) sayRefused(doing, refused)
        const saved = new Set(ids.filter((id) => !skip?.has(id)))
        for (const { id } of refused) saved.delete(id)
        if (get().project?.path === path) done(saved)
        return refused.length === 0
      },
      inBd
    )
  }

  const sayRefused = (doing: string, refused: Refused[]): void =>
    void toast.error(`Couldn’t ${doing} ${pointedAt(refused.map(({ id }) => id))}`, {
      description: refusedLabel(refused),
      duration: 10_000
    })

  async function putBack(change: Made): Promise<void> {
    if (!made.includes(change)) return
    made = made.filter((one) => one !== change)
    const doing = 'undo the change to'
    const now = new Map(get().beads.map((bead) => [bead.id, bead]))
    const holds = ({ id }: { id: string }): boolean => {
      const bead = now.get(id)
      return bead !== undefined && stillHolds(bead, change.to)
    }
    const back = change.beads.filter(holds)
    const moved = change.beads.filter((bead) => !holds(bead))
    if (moved.length > 0) {
      toast.error(`Couldn’t ${doing} ${pointedAt(moved.map(({ id }) => id))}`, {
        description: `${moved.length === 1 ? 'It has' : 'They have'} changed again since.`
      })
    }
    if (back.length === 0) {
      toast.dismiss(CHANGED)
      return
    }
    const groups = together(back)
    let answered = false
    const worked = await save(
      doing,
      groups,
      (saved) => {
        answered = true
        const undone = back.filter(({ id }) => saved.has(id))
        if (undone.length === 0) {
          toast.dismiss(CHANGED)
          return
        }
        toast(
          groups.length === 1
            ? undoneLabel(groups[0].to, titleOf)
            : `Undone. ${fieldLabel(change.to.field)} put back`,
          { id: CHANGED, description: named(undone), action: undefined }
        )
      },
      change.refused
    )
    if (!worked && !answered) toast.dismiss(CHANGED)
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
        const here = new Set(beads.map((bead) => bead.id))
        set((s) => ({
          beads,
          ready: new Set(ready),
          loading: false,
          loaded: true,
          error: null,
          revision: s.revision + 1,
          // One deleted since would keep a panel open that nobody can see.
          ...(s.opened !== null && !here.has(s.opened) && { opened: null, expanded: false }),
          selected: s.selected.filter((id) => here.has(id))
        }))
      } catch (error) {
        if (started === epoch) set({ loading: false, error: reason(error) })
      }
    },
    change: async (ids, to, inBd) => {
      const wanted = new Set(ids)
      const found = get().beads.filter((bead) => wanted.has(bead.id))
      if (found.length === 0) return false
      const beads = found
        .filter((bead) => isLong(to) || !stillHolds(bead, to))
        .map((bead) => ({ id: bead.id, title: bead.title, from: reverse(bead, to) }))
      if (beads.length === 0) return true
      const change: Made = { to, beads, refused: new Set() }
      const forgetIt = (): void => {
        made = made.filter((one) => one !== change)
      }
      made.push(change)
      let answered = false
      let undone = false
      const changes = [{ ids: beads.map(({ id }) => id), to }]
      const worked = await save(
        'change',
        changes,
        (saved) => {
          answered = true
          for (const { id } of beads) if (!saved.has(id)) change.refused.add(id)
          // Undone already, by the keyboard, before it was even saved.
          undone = !made.includes(change)
          if (undone) return
          change.beads = beads.filter(({ id }) => saved.has(id))
          if (change.beads.length === 0) return forgetIt()
          toast(changeLabel(to, titleOf), {
            id: CHANGED,
            description: to.field === 'title' ? to.value : named(change.beads),
            duration: 8000,
            action: { label: 'Undo', dismiss: false, onAction: () => void putBack(change) }
          })
        },
        undefined,
        inBd
      )
      if (!answered) {
        undone = !made.includes(change)
        forgetIt()
        // Before it is read back, since ⌘Z may come first, for the change before this one.
        const from = new Map(beads.map((bead) => [bead.id, bead.from]))
        set((s) => ({
          beads: s.beads.map((b) => (stillHolds(b, to) ? applied(b, from.get(b.id)) : b))
        }))
      }
      // A title goes back to its field when this is false, and nobody wants one they took back.
      return worked || (undone && to.field === 'title')
    },
    undo: async () => {
      const last = made.at(-1)
      if (last) await putBack(last)
    },
    // Doesn't wait for everything to be read back.
    add: (bead) =>
      new Promise((resolve) => {
        const create = async (path: string): Promise<boolean> => {
          try {
            const id = await window.api.beads.create(path, bead)
            toast.success(`Created ${id}`, { description: bead.title })
            resolve(null)
            return true
          } catch (error) {
            resolve(reason(error))
            return false
          }
        }
        void write('Couldn’t create the bead', create)
      }),
    comment: (id, text, inBd) =>
      write('Couldn’t add the comment', (path) => window.api.beads.comment(path, id, text), inBd),
    show: (view) =>
      set((s) => ({ view, expanded: false, selected: justOpened(s), ticking: false })),
    openBead: (opened) =>
      set(
        opened === null
          ? { opened, expanded: false }
          : { opened, selected: [opened], ticking: false }
      ),
    select: (selected, ticking = selected.length > 1) =>
      set((s) => ({
        selected,
        ticking: ticking && selected.length > 0,
        opened: s.opened !== null && selected.length === 1 && !ticking ? selected[0] : s.opened
      })),
    setExpanded: (expanded) => set({ expanded }),
    setDraft: (id, text) => set((s) => ({ drafts: { ...s.drafts, [id]: text } })),
    setEdit: (key, edit) => set((s) => ({ edits: { ...s.edits, [key]: edit } })),
    setLayout: (layout) => set((s) => ({ layout, selected: justOpened(s), ticking: false })),
    setQuery: (query) => set({ query }),
    setFilters: (filters) => set({ filters })
  }
})
