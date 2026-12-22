import type { Project } from '@shared/types'
import { Columns3Icon, InfoIcon, ListIcon, ListTreeIcon, RefreshCwIcon } from 'lucide-react'
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { Button, IconButton, INPUT } from '@renderer/components/ui'
import { BeadPanel } from '@renderer/features/bead/BeadPanel'
import { NewBeadDialog } from '@renderer/features/bead/NewBeadDialog'
import { Board } from '@renderer/features/board/Board'
import { Hierarchy } from '@renderer/features/board/Hierarchy'
import { List } from '@renderer/features/board/List'
import {
  CLOSED,
  beadsIn,
  columnsOf,
  indexBeads,
  matches,
  treeOf
} from '@renderer/features/board/model'
import { Epics } from '@renderer/features/epics/Epics'
import { Palette } from '@renderer/features/palette/Palette'
import { Sidebar } from '@renderer/features/sidebar/Sidebar'
import { cn } from '@renderer/lib/utils'
import { useWorkspace } from '@renderer/store/workspace'

const TITLES = { active: 'Active', ready: 'Ready to start', all: 'All beads', epics: 'All epics' }

// A click on one of these does something of its own, so it leaves the open bead alone.
const CONTROLS = 'button, a, input, [role="treeitem"], aside, [role="alert"], [role="separator"]'

const isTyping = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement && target.closest('input, textarea, select') !== null

export function Workspace({ project }: { project: Project }): React.JSX.Element {
  const { beads, ready, loading, loaded, error, view, layout, query, selected, expanded } =
    useWorkspace()
  const { load, select, setExpanded, setLayout, setQuery } = useWorkspace.getState()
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
      if (event.key === 'k' && (event.metaKey || event.ctrlKey)) {
        event.preventDefault()
        setDialog('palette')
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
  }, [dialog, expanded, select, setExpanded])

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
  const shown = useMemo(
    () => beadsIn(view, beads, index, ready).filter((bead) => matches(bead, search)),
    [view, beads, index, ready, search]
  )
  const columns = useMemo(() => columnsOf(shown), [shown])
  const viewed = view.kind === 'epic' ? view.id : null
  const tree = useMemo(() => {
    if (layout !== 'hierarchy') return []
    const inView = beadsIn(view, beads, index, ready, true)
    return treeOf(
      inView.filter((bead) => matches(bead, search)),
      index,
      viewed
    )
  }, [layout, view, viewed, beads, index, ready, search])
  const empty = layout === 'hierarchy' ? tree.length === 0 : shown.length === 0
  const counts = useMemo(
    () => ({
      active: beadsIn({ kind: 'active' }, beads, index, ready).length,
      ready: beadsIn({ kind: 'ready' }, beads, index, ready).length,
      all: beadsIn({ kind: 'all' }, beads, index, ready).length,
      epics: index.epics.filter(({ bead }) => bead.status !== CLOSED).length
    }),
    [beads, index, ready]
  )

  const epic = view.kind === 'epic' ? index.byId.get(view.id) : undefined
  const title = view.kind === 'epic' ? (epic?.title ?? view.id) : TITLES[view.kind]
  const open = selected ? index.byId.get(selected) : undefined
  const done = shown.filter((bead) => bead.status === CLOSED).length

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
        epics={index.epics}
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
          <header className="flex h-11 shrink-0 items-center gap-2 px-4 app-drag">
            <h1 className="truncate font-semibold">{title}</h1>
            {epic && (
              <>
                <span className="shrink-0 text-muted tabular-nums">
                  {done} of {shown.length} closed
                </span>
                <IconButton
                  label="About this epic"
                  onClick={() => select(epic.id)}
                  className="app-no-drag"
                >
                  <InfoIcon />
                </IconButton>
              </>
            )}
            <div className="ml-auto flex items-center gap-1 app-no-drag">
              <input
                type="search"
                aria-label="Filter"
                placeholder="Filter…"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                className={cn(INPUT, 'mr-1 h-7 w-44')}
              />
              {view.kind !== 'epics' && (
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
            </div>
          </header>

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
              {view.kind === 'epics' ? (
                <Epics
                  epics={index.epics.filter(({ bead }) => matches(bead, search))}
                  searching={search !== ''}
                />
              ) : empty && layout !== 'board' ? (
                <p className="m-auto text-muted">
                  {search ? 'Nothing here matches the filter.' : 'No beads here.'}
                </p>
              ) : layout === 'board' ? (
                <Board
                  key={JSON.stringify(view)}
                  columns={columns}
                  index={index}
                  epicId={epic?.id ?? null}
                  hidesClosed={view.kind === 'active' || view.kind === 'ready'}
                />
              ) : layout === 'hierarchy' ? (
                <Hierarchy
                  key={`${JSON.stringify(view)} ${search !== ''}`}
                  nodes={tree}
                  index={index}
                  searching={search !== ''}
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
