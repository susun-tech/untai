import type { Project } from '@shared/types'
import { Columns3Icon, InfoIcon, ListIcon, ListTreeIcon, RefreshCwIcon } from 'lucide-react'
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { Button, IconButton } from '@renderer/components/ui'
import { BeadPanel } from '@renderer/features/bead/BeadPanel'
import { NewBeadDialog } from '@renderer/features/bead/NewBeadDialog'
import { Board } from '@renderer/features/board/Board'
import { Hierarchy } from '@renderer/features/board/Hierarchy'
import { List } from '@renderer/features/board/List'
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
import { useIdentity } from '@renderer/store/identity'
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

// A click on one of these does something of its own, so it leaves the open bead alone.
const CONTROLS = 'button, a, input, [role="treeitem"], aside, [role="alert"], [role="separator"]'

const isTyping = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement &&
  target.closest('input:not([type="range"]), textarea, select') !== null

export function Workspace({ project }: { project: Project }): React.JSX.Element {
  const { beads, ready, loading, loaded, error, view, layout, query, filters, selected, expanded } =
    useWorkspace()
  const sort = useSorting((s) => s.beads)
  const own = useWorkspace((s) => s.me)
  const me = useIdentity((s) => s.names[project.path]) ?? own
  const { load, select, setExpanded, setLayout, undo } = useWorkspace.getState()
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

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (useUpdates.getState().state?.status === 'preparing') return
      if (event.key === 'k' && (event.metaKey || event.ctrlKey)) {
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
      if (dialog || event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return
      if (event.key === 'Escape') {
        if (expanded) setExpanded(false)
        else select(null)
      } else if (event.key === 'c' && !isTyping(event.target)) {
        event.preventDefault()
        setDialog('new')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [dialog, expanded, select, setExpanded, undo])

  // Opening or widening the panel narrows the board, which can push the bead's own card out of
  // sight. Done once here as well, since the observer's first report comes a frame late.
  const main = useRef<HTMLElement>(null)
  useEffect(() => {
    if (!main.current || !selected || expanded) return
    const reveal = (): void =>
      document
        .querySelector(`[data-bead="${CSS.escape(selected)}"]`)
        ?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    reveal()
    const observer = new ResizeObserver(reveal)
    observer.observe(main.current)
    return () => observer.disconnect()
  }, [selected, expanded, layout])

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
  const inEpics = view.kind === 'epic' || view.kind === 'loose'
  const loose = useMemo(() => progressOf(index.loose), [index])
  const title = view.kind === 'epic' ? (epic?.title ?? view.id) : TITLES[view.kind]
  const open = selected ? index.byId.get(selected) : undefined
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
      onClick={({ target, currentTarget }) => {
        // Selecting text from the panel outwards ends in a click on this element itself, and a
        // popup's clicks arrive here from outside it.
        if (!(target instanceof Element) || target === currentTarget) return
        if (currentTarget.contains(target) && !target.closest(CONTROLS)) select(null)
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
          className="flex min-w-[300px] flex-1 flex-col"
        >
          <div className="@container shrink-0">
            <header className="flex h-11 items-center gap-2 px-4 app-drag">
              <Breadcrumb project={project} title={title} inEpics={inEpics} />
              {view.kind === 'mine' && <WhoPicker project={project.path} name={me} />}
              {epic && (
                <IconButton
                  label="About this epic"
                  onClick={() => select(epic.id)}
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
                <List key={JSON.stringify(view)} columns={columns} index={index} />
              )}
            </div>
          )}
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
