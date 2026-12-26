import type { Project } from '@shared/types'
import { createListboxController } from '@ui-sdk/react/listbox'
import { Columns3Icon, InfoIcon, ListIcon, ListTreeIcon, RefreshCwIcon } from 'lucide-react'
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { Button, IconButton } from '@renderer/components/ui'
import { BeadPanel } from '@renderer/features/bead/BeadPanel'
import { NewBeadDialog } from '@renderer/features/bead/NewBeadDialog'
import { Board } from '@renderer/features/board/Board'
import { Hierarchy } from '@renderer/features/board/Hierarchy'
import { List } from '@renderer/features/board/List'
import { SelectionBar } from '@renderer/features/board/SelectionBar'
import { TextFilter, Toolbar } from '@renderer/features/board/Toolbar'
import {
  CLOSED,
  NO_EPIC,
  beadsIn,
  columnsOf,
  indexBeads,
  isFiltering,
  isOverdue,
  matches,
  matchesText,
  passes,
  progressOf,
  treeOf
} from '@renderer/features/board/model'
import { Epics } from '@renderer/features/epics/Epics'
import { Memories } from '@renderer/features/memories/Memories'
import { Palette } from '@renderer/features/palette/Palette'
import { Sidebar } from '@renderer/features/sidebar/Sidebar'
import { cn } from '@renderer/lib/utils'
import { useFolded } from '@renderer/store/folded'
import { useMe } from '@renderer/store/identity'
import { useSorting } from '@renderer/store/sorting'
import { useUpdates } from '@renderer/store/updates'
import { useWorkspace } from '@renderer/store/workspace'
import { Breadcrumb } from './Breadcrumb'
import { SyncButton, UnsentChanges } from './Sync'
import { SyncHistory } from './SyncHistory'
import { WhoPicker } from './WhoPicker'

const TITLES = {
  active: 'Active',
  ready: 'Ready to start',
  mine: 'Mine',
  due: 'Due soon',
  all: 'All beads',
  epics: 'All epics',
  loose: NO_EPIC,
  memories: 'Memories',
  syncs: 'Sync history'
}

// A click on one of these does something of its own, so it leaves the open bead and the selection
// alone.
const CONTROLS =
  'button, a, input, [role="treeitem"], [role="option"], [role="toolbar"], aside, [role="alert"], [role="separator"]'

// ⌘A in one of these is for what is in it.
const ASIDE = 'aside, [role="menu"], [role="dialog"], [role="alertdialog"]'

const NONE: string[] = []

const isTyping = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement &&
  target.closest('input:not([type="range"]), textarea, select') !== null

export function Workspace({ project }: { project: Project }): React.JSX.Element {
  const {
    beads,
    ready,
    loading,
    loaded,
    error,
    view,
    layout,
    query,
    filters,
    opened,
    selected,
    expanded
  } = useWorkspace()
  const sort = useSorting((s) => s.beads)
  const me = useMe()
  const { load, openBead, select, setExpanded, setLayout, undo } = useWorkspace.getState()
  const { setFolded } = useFolded.getState()
  const [dialog, setDialog] = useState<'new' | 'palette' | null>(null)

  useEffect(() => {
    const reload = (): void => void load()
    const stop = window.api.onChanged((path) => path === project.path && reload())
    window.addEventListener('focus', reload)
    return () => {
      stop()
      window.removeEventListener('focus', reload)
    }
  }, [load, project.path])

  // Opening or widening the panel narrows the board, which can push the bead's own card out of
  // sight. Done once here as well, since the observer's first report comes a frame late.
  const main = useRef<HTMLElement>(null)
  const pressed = useRef<EventTarget>(null)
  useEffect(() => {
    if (!main.current || !opened || expanded) return
    const reveal = (): void =>
      document
        .querySelector(`[data-bead="${CSS.escape(opened)}"]`)
        ?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    reveal()
    const observer = new ResizeObserver(reveal)
    observer.observe(main.current)
    return () => observer.disconnect()
  }, [opened, expanded, layout])

  const index = useMemo(() => indexBeads(beads), [beads])
  const search = useDeferredValue(query.trim())
  const narrowed = search !== '' || isFiltering(filters)
  const inView = useMemo(
    () => beadsIn(view, beads, index, ready, { me }),
    [view, beads, index, ready, me]
  )
  const withEpics = useMemo(
    () => beadsIn(view, beads, index, ready, { me, withTopEpics: true }),
    [view, beads, index, ready, me]
  )
  // The board and the list leave the top-level epics to All epics, unless they are asked for.
  const listed = layout === 'hierarchy' || filters.type.includes('epic') ? withEpics : inView
  const shown = useMemo(
    () => listed.filter((bead) => matches(bead, search) && passes(bead, filters, index.byId)),
    [listed, search, filters, index]
  )
  const columns = useMemo(
    () => columnsOf(shown, sort, filters.status),
    [shown, sort, filters.status]
  )
  const folded = useFolded((s) => s.folded[view.kind]) ?? NONE
  // The list's, with those not drawn yet.
  const rows = useMemo(
    () => columns.flatMap(({ status, beads }) => (folded.includes(status) ? [] : beads)),
    [columns, folded]
  )
  // What a filter or a folded group hides isn't changed with the rest.
  const chosen = useMemo(() => {
    const picked = new Set(layout === 'list' ? selected : [])
    return rows.filter((bead) => picked.has(bead.id))
  }, [rows, layout, selected])
  const ticking = useWorkspace((s) => s.ticking) && chosen.length > 0
  // Again lets go of them.
  const selectAll = useCallback(
    () => select(ticking && chosen.length === rows.length ? [] : rows.map((bead) => bead.id), true),
    [chosen, rows, select, ticking]
  )
  const [listbox] = useState(() => createListboxController<string, true>())
  const viewed = view.kind === 'epic' ? view.id : null
  const tree = useMemo(
    () => (layout === 'hierarchy' ? treeOf(shown, index, viewed, sort) : []),
    [layout, shown, index, viewed, sort]
  )
  const empty = shown.length === 0
  const counts = useMemo(
    () => ({
      active: beadsIn({ kind: 'active' }, beads, index, ready).length,
      ready: beadsIn({ kind: 'ready' }, beads, index, ready).length,
      mine: beadsIn({ kind: 'mine' }, beads, index, ready, { me }).length,
      due: beadsIn({ kind: 'due' }, beads, index, ready).length,
      all: beadsIn({ kind: 'all' }, beads, index, ready).length,
      epics: index.epics.filter(({ bead }) => bead.status !== CLOSED).length
    }),
    [beads, index, ready, me]
  )

  const epic = view.kind === 'epic' ? index.byId.get(view.id) : undefined
  const ofBeads = !['epics', 'memories', 'syncs'].includes(view.kind)
  const inList = loaded && ofBeads && layout === 'list'

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (useUpdates.getState().state?.status === 'preparing') return
      if (event.key === 'k' && (event.metaKey || event.ctrlKey)) {
        // It would take the place of a bead being written.
        if (dialog === 'new') return
        event.preventDefault()
        setDialog('palette')
        return
      }
      // While typing, it takes back the typing.
      if (event.key === 'z' && (event.metaKey || event.ctrlKey) && !event.shiftKey) {
        if (dialog || isTyping(event.target)) return
        event.preventDefault()
        void undo()
        return
      }
      // The list does it by itself while the focus is on a row.
      if (event.key === 'a' && (event.metaKey || event.ctrlKey) && !event.shiftKey && inList) {
        const inside = event.target instanceof Element && event.target.closest(ASIDE)
        if (dialog || expanded || event.defaultPrevented || inside || isTyping(event.target)) return
        event.preventDefault()
        selectAll()
        return
      }
      if (dialog || event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return
      if (event.key === 'Escape') {
        if (expanded) setExpanded(false)
        else if (opened !== null) openBead(null)
        else select([])
      } else if (event.key === 'c' && !isTyping(event.target)) {
        // With a menu open, a letter looks for an item there.
        if (document.querySelector('[role="menu"]')) return
        event.preventDefault()
        setDialog('new')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [dialog, expanded, inList, opened, openBead, select, selectAll, setExpanded, undo])

  const inEpics = view.kind === 'epic' || view.kind === 'loose'
  const loose = useMemo(() => progressOf(index.loose), [index])
  const title = view.kind === 'epic' ? (epic?.title ?? view.id) : TITLES[view.kind]
  const open = opened ? index.byId.get(opened) : undefined
  const summary = useMemo(() => {
    const done = inView.filter((bead) => bead.status === CLOSED).length
    const startable = inView.filter((bead) => ready.has(bead.id)).length
    if (view.kind === 'memories' || view.kind === 'syncs') return ''
    if (view.kind === 'epics') return `${counts.epics} open`
    if (view.kind === 'ready') return `${startable} ready`
    const progress = inEpics ? `${done} of ${inView.length} closed` : `${inView.length - done} open`
    return `${progress} · ${startable} ready`
  }, [inView, inEpics, ready, view, counts.epics])
  const late = inView.filter((bead) => isOverdue(bead)).length

  return (
    <div
      className="flex h-full"
      onPointerDownCapture={({ target }) => {
        pressed.current = target
      }}
      onClick={({ target, currentTarget }) => {
        // A press let go of somewhere else, as after selecting text, clicks what is around both
        // places. A popup's clicks arrive here from outside this element.
        if (!(target instanceof Element) || target !== pressed.current) return
        if (currentTarget.contains(target) && !target.closest(CONTROLS)) {
          openBead(null)
          select([])
        }
      }}
    >
      <Sidebar
        project={project}
        counts={counts}
        onNew={() => setDialog('new')}
        onSearch={() => setDialog('palette')}
      />
      <div className="relative flex min-w-[620px] flex-1">
        <main
          ref={main}
          inert={open !== undefined && expanded}
          className="relative flex min-w-[300px] flex-1 flex-col"
        >
          <div className="@container shrink-0">
            <header className="flex h-11 items-center gap-2 px-4 app-drag">
              <Breadcrumb project={project} title={title} inEpics={inEpics} />
              {view.kind === 'mine' && <WhoPicker project={project.path} name={me} />}
              {epic && (
                <IconButton
                  label="About this epic"
                  onClick={() => openBead(epic.id)}
                  className="-mx-1 app-no-drag"
                >
                  <InfoIcon />
                </IconButton>
              )}
              {loaded && (
                <span className="ml-1 shrink-[99] truncate text-[12px] text-muted tabular-nums @max-xl:hidden">
                  {summary}
                  {late > 0 && (
                    <>
                      {' · '}
                      <span className="text-danger">{late} overdue</span>
                    </>
                  )}
                </span>
              )}
              <div className="ml-auto flex shrink-0 items-center gap-1 app-no-drag">
                {(view.kind === 'epics' || view.kind === 'memories') && <TextFilter />}
                {ofBeads && (
                  <>
                    <IconButton
                      label="Board"
                      aria-pressed={layout === 'board'}
                      onClick={() => setLayout('board')}
                    >
                      <Columns3Icon />
                    </IconButton>
                    <IconButton
                      label="List"
                      aria-pressed={layout === 'list'}
                      onClick={() => setLayout('list')}
                    >
                      <ListIcon />
                    </IconButton>
                    <IconButton
                      label="Hierarchy"
                      aria-pressed={layout === 'hierarchy'}
                      onClick={() => setLayout('hierarchy')}
                    >
                      <ListTreeIcon />
                    </IconButton>
                  </>
                )}
                <IconButton label="Refresh" onClick={() => void load()}>
                  <RefreshCwIcon
                    className={cn(loading && 'animate-spin motion-reduce:animate-none')}
                  />
                </IconButton>
                <UnsentChanges project={project} />
                <SyncButton project={project} />
              </div>
            </header>
          </div>

          {loaded && ofBeads && (
            <Toolbar beads={listed} withEpics={withEpics} index={index} shown={shown.length} />
          )}

          {error && (
            <div role="alert" className="mx-4 mb-3 flex items-center gap-3 text-danger">
              <span className="min-w-0 flex-1">{error}</span>
              <Button onClick={() => void load()}>Try again</Button>
            </div>
          )}
          {!loaded ? (
            !error && <p className="m-auto text-muted">Reading beads…</p>
          ) : (
            // Mounts once for each project, so changing the view doesn't fade.
            <div className="flex min-h-0 flex-1 flex-col transition-opacity duration-200 ease-out starting:opacity-0">
              {view.kind === 'memories' ? (
                <Memories project={project.path} search={search} />
              ) : view.kind === 'syncs' ? (
                <SyncHistory project={project.path} />
              ) : view.kind === 'epics' ? (
                <Epics
                  epics={index.epics.filter(({ bead }) => matches(bead, search))}
                  loose={index.epics.length > 0 && matchesText(NO_EPIC, search) ? loose : null}
                  searching={search !== ''}
                />
              ) : empty && layout !== 'board' ? (
                <p className="m-auto text-muted">
                  {narrowed ? 'Nothing here matches the filter.' : 'No beads here.'}
                </p>
              ) : layout === 'board' ? (
                <Board
                  key={JSON.stringify(view)}
                  columns={columns}
                  index={index}
                  epicId={epic?.id ?? null}
                  hidesClosed={['active', 'ready', 'mine', 'due'].includes(view.kind)}
                />
              ) : layout === 'hierarchy' ? (
                <Hierarchy
                  key={`${JSON.stringify(view)} ${narrowed}`}
                  nodes={tree}
                  index={index}
                  searching={narrowed}
                />
              ) : (
                <List
                  key={JSON.stringify(view)}
                  columns={columns}
                  unfiltered={withEpics}
                  folded={folded}
                  index={index}
                  chosen={chosen}
                  ticking={ticking}
                  controller={listbox}
                  onFold={(status, fold) => setFolded(view.kind, status, fold)}
                  onSelectAll={selectAll}
                />
              )}
            </div>
          )}
          {ticking && <SelectionBar beads={chosen} index={index} list={listbox} />}
        </main>
        {open && <BeadPanel key={open.id} bead={open} index={index} project={project.path} />}
      </div>
      <NewBeadDialog
        open={dialog === 'new'}
        epics={index.epics}
        epicId={epic?.id ?? null}
        onClose={() => setDialog(null)}
      />
      <Palette open={dialog === 'palette'} onClose={() => setDialog(null)} />
    </div>
  )
}
