import {
  CircleAlertIcon,
  CircleCheckIcon,
  CircleDashedIcon,
  CircleDotIcon,
  CircleIcon,
  CircleSlashIcon,
  SnowflakeIcon,
  type LucideIcon
} from 'lucide-react'
import { PRIORITIES, statusLabel } from '@renderer/lib/labels'
import { cn } from '@renderer/lib/utils'

const STATUS: Record<string, [LucideIcon, string]> = {
  open: [CircleIcon, 'text-muted'],
  in_progress: [CircleDotIcon, 'text-warm'],
  blocked: [CircleSlashIcon, 'text-danger'],
  deferred: [SnowflakeIcon, 'text-muted'],
  closed: [CircleCheckIcon, 'text-ok']
}

export function StatusMark({
  status,
  className
}: {
  status: string
  className?: string
}): React.JSX.Element {
  const [Icon, colour] = STATUS[status] ?? [CircleDashedIcon, 'text-muted']
  return (
    <Icon
      role="img"
      aria-label={statusLabel(status)}
      className={cn('size-3.5 shrink-0', colour, className)}
    />
  )
}

// P0 is an alert; P1 to P3 fill three, two or one of the bars, and P4 none.
export function PriorityMark({ priority }: { priority: number }): React.JSX.Element {
  const label = PRIORITIES[priority]?.label ?? `P${priority}`
  if (priority === 0)
    return (
      <CircleAlertIcon role="img" aria-label={label} className="size-3.5 shrink-0 text-danger" />
    )
  return (
    <svg role="img" aria-label={label} viewBox="0 0 14 14" className="size-3.5 shrink-0">
      {[0, 1, 2].map((bar) => (
        <rect
          key={bar}
          x={1 + bar * 4.5}
          y={9 - bar * 3.5}
          width="3"
          height={4 + bar * 3.5}
          rx="1"
          fill="currentColor"
          opacity={bar < 4 - priority ? 0.85 : 0.25}
        />
      ))}
    </svg>
  )
}

// The mark's name already says the level to a screen reader.
export function PriorityLevel({ priority }: { priority: number }): React.JSX.Element {
  return (
    <span
      className={cn(
        'flex shrink-0 items-center gap-1 text-[11px] font-semibold tabular-nums',
        priority === 0 ? 'text-danger' : 'text-ink'
      )}
    >
      <PriorityMark priority={priority} />
      <span aria-hidden>P{priority}</span>
    </span>
  )
}

// A ring that fills as the beads under one close.
export function ProgressRing({ done, total }: { done: number; total: number }): React.JSX.Element {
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
