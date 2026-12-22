import type { Project } from '@shared/types'
import { Columns3Icon, InfoIcon, ListIcon, RefreshCwIcon } from 'lucide-react'
import { useDeferredValue, useEffect, useMemo, useState } from 'react'
import { Button, IconButton, INPUT } from '@renderer/components/ui'
import { BeadPanel } from '@renderer/features/bead/BeadPanel'
import { NewBeadDialog } from '@renderer/features/bead/NewBeadDialog'
import { Board } from '@renderer/features/board/Board'
import { List } from '@renderer/features/board/List'
import { CLOSED, beadsIn, columnsOf, indexBeads, matches } from '@renderer/features/board/model'
import { Palette } from '@renderer/features/palette/Palette'
import { Sidebar } from '@renderer/features/sidebar/Sidebar'
import { cn } from '@renderer/lib/utils'
import { useWorkspace } from '@renderer/store/workspace'

const TITLES = { active: 'Active', ready: 'Ready to start', all: 'All beads' }

const isTyping = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement && target.closest('input, textarea, select') !== null

export function Workspace({ project }: { project: Project }): React.JSX.Element {
  const { beads, ready, loading, loaded, error, view, layout, query, selected } = useWorkspace()
  const { load, select, setLayout, setQuery } = useWorkspace.getState()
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
      if (event.key === 'Escape') select(null)
      else if (event.key === 'c' && !isTyping(event.target)) {
        event.preventDefault()
        setDialog('new')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [dialog, select])

  const index = useMemo(() => indexBeads(beads), [beads])
  const search = useDeferredValue(query.trim())
  const shown = useMemo(
    () => beadsIn(view, beads, index, ready).filter((bead) => matches(bead, search)),
    [view, beads, index, ready, search]
  )
  const columns = useMemo(() => columnsOf(shown), [shown])
  const counts = useMemo(
    () => ({
      active: beadsIn({ kind: 'active' }, beads, index, ready).length,
      ready: beadsIn({ kind: 'ready' }, beads, index, ready).length,
      all: beadsIn({ kind: 'all' }, beads, index, ready).length
    }),
    [beads, index, ready]
  )

  const epic = view.kind === 'epic' ? index.byId.get(view.id) : undefined
  const title = view.kind === 'epic' ? (epic?.title ?? view.id) : TITLES[view.kind]
  const open = selected ? index.byId.get(selected) : undefined
  const done = shown.filter((bead) => bead.status === CLOSED).length

  return (
    <div className="flex h-full">
      <Sidebar
        project={project}
        epics={index.epics}
        counts={counts}
        onNew={() => setDialog('new')}
        onSearch={() => setDialog('palette')}
      />
      <main className="flex min-w-0 flex-1 flex-col">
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
            <IconButton label="Refresh" onClick={() => void load()}>
              <RefreshCwIcon className={cn(loading && 'animate-spin motion-reduce:animate-none')} />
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
        ) : shown.length === 0 && layout === 'list' ? (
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
        ) : (
          <List key={JSON.stringify(view)} columns={columns} index={index} />
        )}
      </main>
      {open && <BeadPanel key={open.id} bead={open} index={index} project={project.path} />}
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
