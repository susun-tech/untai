import type { Bead } from '@shared/types'
import { CalendarIcon, MessageSquareIcon, OctagonMinusIcon, PanelRightIcon } from 'lucide-react'
import { PriorityLevel, StatusMark } from '@renderer/components/marks'
import {
  Menu,
  MenuContent,
  MenuContextTrigger,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuSeparator
} from '@renderer/components/ui-sdk/menu'
import {
  STATUSES,
  counted,
  dateLabel,
  initials,
  shortDateLabel,
  statusLabel
} from '@renderer/lib/labels'
import { cn } from '@renderer/lib/utils'
import { useWorkspace } from '@renderer/store/workspace'
import { CLOSED, isOverdue, shared } from './model'

export function Facts({
  bead,
  blockers,
  withAssignee = true
}: {
  bead: Bead
  blockers: number
  withAssignee?: boolean
}): React.JSX.Element | null {
  const assignee = withAssignee ? bead.assignee : undefined
  // Many projects label a bug `bug` as well.
  const chips = new Set([
    ...(bead.issue_type === 'task' ? [] : [bead.issue_type]),
    ...(bead.labels ?? [])
  ])
  const due = bead.status === CLOSED ? undefined : bead.due_at
  const late = isOverdue(bead)
  if (chips.size === 0 && blockers === 0 && !bead.comment_count && !assignee && !due) return null
  return (
    <>
      {[...chips].slice(0, 3).map((label) => (
        <Chip key={label}>{label}</Chip>
      ))}
      <span className="ml-auto flex shrink-0 items-center gap-2 text-[12px] text-muted">
        {due && (
          <span
            title={`${late ? 'Overdue: ' : 'Due '}${dateLabel(due)}`}
            className={cn('flex items-center gap-1', late && 'text-danger')}
          >
            <CalendarIcon aria-label={late ? 'Overdue' : 'Due'} className="size-3.5" />
            {shortDateLabel(due)}
          </span>
        )}
        {blockers > 0 && (
          <span title={`Waiting on ${blockers}`} className="flex items-center gap-1 text-danger">
            <OctagonMinusIcon aria-label="Waiting on" className="size-3.5" />
            {blockers}
          </span>
        )}
        {!!bead.comment_count && (
          <span className="flex items-center gap-1">
            <MessageSquareIcon aria-label="Comments" className="size-3.5" />
            {bead.comment_count}
          </span>
        )}
        {assignee && (
          <span
            title={assignee}
            className="flex size-5 items-center justify-center rounded-full bg-accent/20 text-[10px] font-semibold text-ink"
          >
            {initials(assignee)}
          </span>
        )}
      </span>
    </>
  )
}

export function Chip({ children }: { children: string }): React.JSX.Element {
  return (
    <span className="max-w-28 truncate rounded-[4px] bg-ink/7 px-1.5 text-[11px] leading-[18px] text-muted">
      {children}
    </span>
  )
}

// Without the project's prefix, which every bead shares and can be long.
export function ShortId({ id, className }: { id: string; className?: string }): React.JSX.Element {
  const prefix = useWorkspace((s) => s.project?.prefix)
  return (
    <span title={id} className={cn('font-mono text-[11px]', className)}>
      {prefix && id.startsWith(`${prefix}-`) ? id.slice(prefix.length + 1) : id}
    </span>
  )
}

// A right-click opens a bead, or moves it without dragging it.
export function StatusMenu({
  beads,
  onOpenChange,
  children
}: {
  beads: Bead[]
  onOpenChange?: (open: boolean) => void
  children: React.JSX.Element
}): React.JSX.Element {
  const openBead = useWorkspace((s) => s.openBead)
  const several = beads.length > 1
  return (
    <Menu onOpenChange={onOpenChange}>
      <MenuContextTrigger render={children} />
      <MenuContent className="min-w-44">
        {!several && (
          <>
            <MenuItem value="open-bead" onSelect={() => openBead(beads[0].id)}>
              <PanelRightIcon aria-hidden className="text-muted" />
              Open
            </MenuItem>
            <MenuSeparator />
          </>
        )}
        <MenuGroup>
          <MenuGroupLabel>
            {several ? `Move ${counted(beads.length, 'bead')} to` : 'Move to'}
          </MenuGroupLabel>
          <StatusItems beads={beads} />
        </MenuGroup>
      </MenuContent>
    </Menu>
  )
}

// Beads are closed one at a time.
export function StatusItems({ beads }: { beads: Bead[] }): React.JSX.Element[] {
  const change = useWorkspace((s) => s.change)
  const current = shared(beads.map((bead) => bead.status))
  return STATUSES.filter(
    (status) => status !== current && !(status === CLOSED && beads.length > 1)
  ).map((status) => (
    <MenuItem
      key={status}
      value={status}
      onSelect={() => {
        const ids = beads.map((bead) => bead.id)
        void change(ids, { field: 'status', value: status })
      }}
    >
      <StatusMark status={status} />
      {statusLabel(status)}
    </MenuItem>
  ))
}

export function Card({
  bead,
  epic,
  blockers,
  selected,
  dragged,
  onPress,
  onStep
}: {
  bead: Bead
  epic: string | null
  blockers: number
  selected: boolean
  dragged: boolean
  onPress: (event: React.PointerEvent<HTMLElement>, bead: Bead) => void
  onStep: (bead: Bead, by: -1 | 1) => void
}): React.JSX.Element {
  const select = useWorkspace((s) => s.select)
  const openBead = useWorkspace((s) => s.openBead)
  return (
    <StatusMenu beads={[bead]}>
      <button
        type="button"
        data-bead={bead.id}
        aria-current={selected || undefined}
        aria-keyshortcuts="Shift+ArrowLeft Shift+ArrowRight"
        onPointerDown={(event) => onPress(event, bead)}
        // A click with no pointer, from a key or a screen reader, opens it.
        onClick={({ detail }) => (detail === 0 ? openBead(bead.id) : select([bead.id]))}
        onDoubleClick={() => openBead(bead.id)}
        onKeyDown={(event) => {
          if (!event.shiftKey || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return
          event.preventDefault()
          onStep(bead, event.key === 'ArrowLeft' ? -1 : 1)
        }}
        className={cn(
          'focus-ring ring-on-border block w-full shrink-0 scroll-mx-6 cursor-pointer rounded-[8px] border border-line bg-surface px-3 py-2.5 text-left select-none hover:border-muted/60 aria-[current]:border-accent data-lifted:shadow-xl',
          dragged && 'opacity-35'
        )}
      >
        <span className="flex items-center gap-1.5 text-[12px] text-muted">
          <PriorityLevel priority={bead.priority} />
          <ShortId id={bead.id} className="shrink-0" />
          {epic && <span className="ml-auto truncate pl-2">{epic}</span>}
        </span>
        <span className="mt-1.5 line-clamp-3 leading-[1.45]">{bead.title}</span>
        <span className="mt-2 flex items-center gap-1.5 empty:hidden">
          <Facts bead={bead} blockers={blockers} />
        </span>
      </button>
    </StatusMenu>
  )
}
