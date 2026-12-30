import type { Project } from '@shared/types'
import {
  BrainIcon,
  CalendarClockIcon,
  ChartNoAxesColumnIcon,
  ChevronsUpDownIcon,
  CircleDotIcon,
  FolderOpenIcon,
  HistoryIcon,
  LayersIcon,
  LayoutGridIcon,
  SearchIcon,
  SquarePenIcon,
  TerminalIcon,
  UserIcon,
  ZapIcon,
  type LucideIcon
} from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { SidePanel } from '@renderer/components/SidePanel'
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
import { useHasWsl } from '@renderer/features/projects/useHasWsl'
import { SettingsButton } from '@renderer/features/settings/SettingsButton'
import { UpdateBadge } from '@renderer/features/updates/UpdateBadge'
import { MAC } from '@renderer/lib/platform'
import { useWorkspace } from '@renderer/store/workspace'
import { toast } from '@ui-sdk/react/toast'

type Counts = Record<'active' | 'ready' | 'mine' | 'due' | 'all' | 'epics', number>

const VIEWS: { kind: keyof Counts; label: string; icon: LucideIcon }[] = [
  { kind: 'active', label: 'Active', icon: CircleDotIcon },
  { kind: 'ready', label: 'Ready to start', icon: ZapIcon },
  { kind: 'mine', label: 'Mine', icon: UserIcon },
  { kind: 'due', label: 'Due soon', icon: CalendarClockIcon },
  { kind: 'all', label: 'All beads', icon: LayersIcon },
  { kind: 'epics', label: 'All epics', icon: ChartNoAxesColumnIcon }
]

export function Sidebar({
  project,
  counts,
  onNew,
  onSearch
}: {
  project: Project
  counts: Counts
  onNew: () => void
  onSearch: () => void
}): React.JSX.Element {
  const view = useWorkspace((s) => s.view)
  const show = useWorkspace((s) => s.show)
  // An epic, or the beads in none, is opened from All epics.
  const kind = view.kind === 'epic' || view.kind === 'loose' ? 'epics' : view.kind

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
        <IconButton label="Search" hint={MAC ? '⌘K' : 'Ctrl+K'} onClick={onSearch}>
          <SearchIcon />
        </IconButton>
        <IconButton label="New bead" hint="C" onClick={onNew}>
          <SquarePenIcon />
        </IconButton>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-4">
        {VIEWS.map(({ kind: of, label, icon: Icon }) => (
          <Row key={of} current={kind === of} onClick={() => show({ kind: of })}>
            <Icon className="size-4 shrink-0 text-muted" />
            <span className="truncate">{label}</span>
            <span className="ml-auto text-[12px] text-muted tabular-nums">{counts[of]}</span>
          </Row>
        ))}

        <Row current={kind === 'memories'} onClick={() => show({ kind: 'memories' })}>
          <BrainIcon className="size-4 shrink-0 text-muted" />
          <span className="truncate">Memories</span>
        </Row>
        <Row current={kind === 'syncs'} onClick={() => show({ kind: 'syncs' })}>
          <HistoryIcon className="size-4 shrink-0 text-muted" />
          <span className="truncate">Sync history</span>
        </Row>
      </div>
      <UpdateBadge offer side="top" align="start" className="mx-4 mb-2 shrink-0" />
      <SettingsButton className="mx-2 mb-2 shrink-0" />
    </SidePanel>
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
  const hasWsl = useHasWsl()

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

  const showAll = async (): Promise<void> => {
    if (await window.api.projects.mayLeave()) leave()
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
        {hasWsl && (
          <MenuItem value="wsl" onSelect={() => void go(() => window.api.projects.choose(true))}>
            <TerminalIcon />
            Open folder in WSL…
          </MenuItem>
        )}
        <MenuItem value="all" onSelect={() => void showAll()}>
          <LayoutGridIcon />
          All projects
        </MenuItem>
      </MenuContent>
    </Menu>
  )
}
