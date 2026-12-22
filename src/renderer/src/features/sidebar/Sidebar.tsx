import type { Project } from '@shared/types'
import {
  ArrowUpDownIcon,
  BrainIcon,
  ChartNoAxesColumnIcon,
  ChevronsUpDownIcon,
  CircleDotIcon,
  FolderOpenIcon,
  HistoryIcon,
  LayersIcon,
  LayoutGridIcon,
  SearchIcon,
  SquarePenIcon,
  ZapIcon,
  type LucideIcon
} from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { ProgressRing } from '@renderer/components/marks'
import { SidePanel } from '@renderer/components/SidePanel'
import { IconButton } from '@renderer/components/ui'
import {
  Menu,
  MenuContent,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuTrigger
} from '@renderer/components/ui-sdk/menu'
import {
  CLOSED,
  NO_EPIC,
  percentOf,
  sortEpics,
  type Epic,
  type EpicSort,
  type Progress,
  type View
} from '@renderer/features/board/model'
import { useSorting } from '@renderer/store/sorting'
import { useWorkspace } from '@renderer/store/workspace'
import { toast } from '@ui-sdk/react/toast'

type Counts = Record<'active' | 'ready' | 'all' | 'epics', number>

const VIEWS: { kind: keyof Counts; label: string; icon: LucideIcon }[] = [
  { kind: 'active', label: 'Active', icon: CircleDotIcon },
  { kind: 'ready', label: 'Ready to start', icon: ZapIcon },
  { kind: 'all', label: 'All beads', icon: LayersIcon },
  { kind: 'epics', label: 'All epics', icon: ChartNoAxesColumnIcon }
]

const SORTS: { value: string; label: string; sort: EpicSort }[] = [
  { value: 'priority', label: 'Priority', sort: { by: 'priority', descending: false } },
  { value: 'title', label: 'Name', sort: { by: 'title', descending: false } },
  { value: 'most', label: 'Most complete', sort: { by: 'completion', descending: true } },
  { value: 'least', label: 'Least complete', sort: { by: 'completion', descending: false } }
]

export function Sidebar({
  project,
  epics,
  loose,
  counts,
  onNew,
  onSearch
}: {
  project: Project
  epics: Epic[]
  loose: Progress
  counts: Counts
  onNew: () => void
  onSearch: () => void
}): React.JSX.Element {
  const view = useWorkspace((s) => s.view)
  const show = useWorkspace((s) => s.show)
  const [withClosed, setWithClosed] = useState(false)
  const sort = useSorting((s) => s.sorts.sidebar)
  const open = epics.filter((epic) => epic.bead.status !== CLOSED)
  const closed = epics.length - open.length
  const isShown = (target: View): boolean =>
    target.kind === view.kind &&
    (target.kind !== 'epic' || view.kind !== 'epic' || target.id === view.id)

  return (
    <SidePanel
      id="sidebar"
      as="nav"
      side="left"
      label="Project"
      resizeLabel="Resize the sidebar"
      className="bg-canvas"
    >
      <div className="h-11 shrink-0 app-drag not-frameless:hidden" />
      <div className="flex items-center gap-1 px-2 pb-3 not-frameless:pt-2">
        <ProjectMenu project={project} />
        <IconButton label="Search" hint="⌘K" onClick={onSearch}>
          <SearchIcon />
        </IconButton>
        <IconButton label="New bead" hint="C" onClick={onNew}>
          <SquarePenIcon />
        </IconButton>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-4">
        {VIEWS.map(({ kind, label, icon: Icon }) => (
          <Row key={kind} current={isShown({ kind })} onClick={() => show({ kind })}>
            <Icon className="size-4 shrink-0 text-muted" />
            <span className="truncate">{label}</span>
            <span className="ml-auto text-[12px] text-muted tabular-nums">{counts[kind]}</span>
          </Row>
        ))}

        <Row current={isShown({ kind: 'memories' })} onClick={() => show({ kind: 'memories' })}>
          <BrainIcon className="size-4 shrink-0 text-muted" />
          <span className="truncate">Memories</span>
        </Row>
        <Row current={isShown({ kind: 'syncs' })} onClick={() => show({ kind: 'syncs' })}>
          <HistoryIcon className="size-4 shrink-0 text-muted" />
          <span className="truncate">Sync history</span>
        </Row>

        <div className="mt-4 mb-1 flex items-center pl-2">
          <h2 className="text-[12px] text-muted">Epics</h2>
          {epics.length > 1 && <SortMenu sort={sort} />}
        </div>
        {sortEpics(withClosed ? epics : open, sort).map(({ bead, done, total }) => (
          <Row
            key={bead.id}
            current={isShown({ kind: 'epic', id: bead.id })}
            onClick={() => show({ kind: 'epic', id: bead.id })}
          >
            <ProgressRing done={done} total={total} />
            <span className="truncate" title={bead.title}>
              {bead.title}
            </span>
            {total > 0 && (
              <span aria-hidden className="ml-auto text-[12px] text-muted tabular-nums">
                {percentOf({ done, total })}%
              </span>
            )}
          </Row>
        ))}
        {epics.length > 0 && loose.total > 0 && (
          <Row current={isShown({ kind: 'loose' })} onClick={() => show({ kind: 'loose' })}>
            <ProgressRing done={loose.done} total={loose.total} />
            <span className="truncate text-muted">{NO_EPIC}</span>
            <span aria-hidden className="ml-auto text-[12px] text-muted tabular-nums">
              {percentOf(loose)}%
            </span>
          </Row>
        )}
        {epics.length === 0 && <p className="px-2 py-1 text-muted">No epics yet.</p>}
        {closed > 0 && (
          <button
            type="button"
            onClick={() => setWithClosed(!withClosed)}
            className="focus-ring mt-1 cursor-pointer rounded-[6px] px-2 py-1 text-[12px] text-muted hover:text-ink"
          >
            {withClosed ? 'Hide closed' : `Show ${closed} closed`}
          </button>
        )}
      </div>
    </SidePanel>
  )
}

function SortMenu({ sort }: { sort: EpicSort }): React.JSX.Element {
  const setSort = useSorting((s) => s.setSort)
  const current = SORTS.find((s) => s.sort.by === sort.by && s.sort.descending === sort.descending)
  return (
    <Menu>
      <MenuTrigger
        aria-label={`Sort epics: ${current?.label ?? 'Priority'}`}
        title="Sort epics"
        className="focus-ring ml-auto flex size-6 cursor-pointer items-center justify-center rounded-[6px] text-muted hover:bg-ink/10 hover:text-ink"
      >
        <ArrowUpDownIcon className="size-3.5" />
      </MenuTrigger>
      <MenuContent align="end">
        <MenuRadioGroup
          value={current?.value ?? null}
          onValueChange={(value) => {
            const next = SORTS.find((s) => s.value === value)
            if (next) setSort('sidebar', next.sort)
          }}
        >
          <MenuGroupLabel>Sort epics by</MenuGroupLabel>
          {SORTS.map(({ value, label }) => (
            <MenuRadioItem key={value} value={value} closeOnSelect>
              {label}
            </MenuRadioItem>
          ))}
        </MenuRadioGroup>
      </MenuContent>
    </Menu>
  )
}

function Row({
  current,
  onClick,
  children
}: {
  current: boolean
  onClick: () => void
  children: ReactNode
}): React.JSX.Element {
  return (
    <button
      type="button"
      aria-current={current ? 'page' : undefined}
      onClick={onClick}
      className="focus-ring flex h-7 w-full cursor-pointer items-center gap-2 rounded-[6px] px-2 text-left ring-within hover:bg-ink/5 aria-[current]:bg-ink/10 aria-[current]:font-medium"
    >
      {children}
    </button>
  )
}

function ProjectMenu({ project }: { project: Project }): React.JSX.Element {
  const open = useWorkspace((s) => s.open)
  const leave = useWorkspace((s) => s.leave)
  const [others, setOthers] = useState<Project[]>([])

  const go = async (find: () => Promise<Project | null>): Promise<void> => {
    try {
      const next = await find()
      if (next) open(next)
    } catch (error) {
      toast.error('Couldn’t open that project', {
        description: error instanceof Error ? error.message : String(error)
      })
    }
  }

  return (
    <Menu
      onOpenChange={(shown) => {
        if (!shown) return
        void window.api.projects
          .list()
          .then((all) => setOthers(all.filter((p) => p.path !== project.path).slice(0, 8)))
      }}
    >
      <MenuTrigger
        aria-label={`Project: ${project.name}`}
        className="focus-ring flex h-7 min-w-0 flex-1 cursor-pointer items-center gap-1.5 rounded-[6px] px-2 font-semibold hover:bg-ink/5"
      >
        <span className="truncate">{project.name}</span>
        <ChevronsUpDownIcon className="size-3.5 shrink-0 text-muted" />
      </MenuTrigger>
      <MenuContent align="start">
        {others.length > 0 && (
          <MenuGroup>
            <MenuGroupLabel>Switch to</MenuGroupLabel>
            {others.map((other) => (
              <MenuItem
                key={other.path}
                value={other.path}
                onSelect={() => void go(() => window.api.projects.open(other.path))}
              >
                <span className="truncate">{other.name}</span>
              </MenuItem>
            ))}
          </MenuGroup>
        )}
        {others.length > 0 && <MenuSeparator />}
        <MenuItem value="open" onSelect={() => void go(() => window.api.projects.choose())}>
          <FolderOpenIcon />
          Open folder…
        </MenuItem>
        <MenuItem value="all" onSelect={leave}>
          <LayoutGridIcon />
          All projects
        </MenuItem>
      </MenuContent>
    </Menu>
  )
}
