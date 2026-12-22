import type { Project } from '@shared/types'
import {
  ChevronsUpDownIcon,
  CircleDotIcon,
  FolderOpenIcon,
  LayersIcon,
  LayoutGridIcon,
  SearchIcon,
  SquarePenIcon,
  ZapIcon,
  type LucideIcon
} from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { IconButton } from '@renderer/components/ui'
import {
  Menu,
  MenuContent,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuSeparator,
  MenuTrigger
} from '@renderer/components/ui-sdk/menu'
import { CLOSED, type Epic, type View } from '@renderer/features/board/model'
import { useWorkspace } from '@renderer/store/workspace'
import { toast } from '@ui-sdk/react/toast'

const VIEWS: { kind: 'active' | 'ready' | 'all'; label: string; icon: LucideIcon }[] = [
  { kind: 'active', label: 'Active', icon: CircleDotIcon },
  { kind: 'ready', label: 'Ready to start', icon: ZapIcon },
  { kind: 'all', label: 'All beads', icon: LayersIcon }
]

export function Sidebar({
  project,
  epics,
  counts,
  onNew,
  onSearch
}: {
  project: Project
  epics: Epic[]
  counts: Record<'active' | 'ready' | 'all', number>
  onNew: () => void
  onSearch: () => void
}): React.JSX.Element {
  const view = useWorkspace((s) => s.view)
  const show = useWorkspace((s) => s.show)
  const [withClosed, setWithClosed] = useState(false)
  const open = epics.filter((epic) => epic.bead.status !== CLOSED)
  const closed = epics.length - open.length
  const isShown = (target: View): boolean =>
    target.kind === view.kind &&
    (target.kind !== 'epic' || view.kind !== 'epic' || target.id === view.id)

  return (
    <nav
      aria-label="Project"
      className="flex w-60 shrink-0 flex-col border-r border-line bg-canvas"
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

        <h2 className="mt-5 mb-1 px-2 text-[12px] text-muted">Epics</h2>
        {(withClosed ? epics : open).map(({ bead, done, total }) => (
          <Row
            key={bead.id}
            current={isShown({ kind: 'epic', id: bead.id })}
            onClick={() => show({ kind: 'epic', id: bead.id })}
          >
            <Progress done={done} total={total} />
            <span className="truncate" title={bead.title}>
              {bead.title}
            </span>
          </Row>
        ))}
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
    </nav>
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
      className="focus-ring flex h-7 w-full cursor-pointer items-center gap-2 rounded-[6px] px-2 text-left -outline-offset-2 hover:bg-ink/5 aria-[current]:bg-ink/10 aria-[current]:font-medium"
    >
      {children}
    </button>
  )
}

// A ring that fills as the epic's beads close.
function Progress({ done, total }: { done: number; total: number }): React.JSX.Element {
  const around = 2 * Math.PI * 5
  return (
    <svg
      role="img"
      aria-label={`${done} of ${total} closed`}
      viewBox="0 0 16 16"
      className="size-4 shrink-0 -rotate-90"
    >
      <title>{`${done} of ${total} closed`}</title>
      <circle cx="8" cy="8" r="5" fill="none" stroke="var(--line)" strokeWidth="2.5" />
      <circle
        cx="8"
        cy="8"
        r="5"
        fill="none"
        stroke="var(--accent)"
        strokeWidth="2.5"
        strokeDasharray={`${total ? (around * done) / total : 0} ${around}`}
      />
    </svg>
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
