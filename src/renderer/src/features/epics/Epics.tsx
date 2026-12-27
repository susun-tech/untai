import { ArrowDownIcon, ArrowUpIcon } from 'lucide-react'
import { useState } from 'react'
import { PriorityLevel, StatusMark } from '@renderer/components/marks'
import { ShortId } from '@renderer/features/board/Card'
import {
  CLOSED,
  NO_EPIC,
  percentOf,
  sortEpics,
  type Epic,
  type EpicSort,
  type Progress
} from '@renderer/features/board/model'
import { statusLabel } from '@renderer/lib/labels'
import { cn } from '@renderer/lib/utils'
import { useSorting } from '@renderer/store/sorting'
import { useWorkspace } from '@renderer/store/workspace'

// The narrower columns go when an open bead leaves little room.
const COLUMNS: { by: EpicSort['by']; label: string; className?: string }[] = [
  { by: 'title', label: 'Epic' },
  { by: 'priority', label: 'Priority', className: 'w-24 @max-xl:hidden' },
  { by: 'status', label: 'Status', className: 'w-32 @max-2xl:hidden' },
  { by: 'completion', label: 'Completion', className: 'w-64 @max-xl:w-36' }
]

export function Epics({
  epics,
  loose,
  searching
}: {
  epics: Epic[]
  // The beads in none of them, unless the filter leaves those out.
  loose: Progress | null
  searching: boolean
}): React.JSX.Element {
  const sort = useSorting((s) => s.epics)
  const setSort = useSorting((s) => s.setEpicSort)
  const [withClosed, setWithClosed] = useState(false)
  const open = epics.filter((epic) => epic.bead.status !== CLOSED)
  const closed = epics.length - open.length
  const shown = sortEpics(withClosed || searching ? epics : open, sort)

  return (
    <div className="@container min-h-0 flex-1 overflow-y-auto px-4 pb-4">
      <table className="w-full table-fixed border-separate border-spacing-0">
        <thead>
          <tr>
            {COLUMNS.map(({ by, label, className }) => {
              const current = sort.by === by
              const Arrow = sort.descending ? ArrowDownIcon : ArrowUpIcon
              return (
                <th
                  key={by}
                  scope="col"
                  aria-sort={current ? (sort.descending ? 'descending' : 'ascending') : undefined}
                  className={cn('sticky top-0 z-10 bg-canvas p-0 text-left', className)}
                >
                  <button
                    type="button"
                    onClick={() =>
                      setSort({
                        by,
                        descending: current ? !sort.descending : by === 'completion'
                      })
                    }
                    className={cn(
                      'focus-ring flex h-9 w-full cursor-pointer items-center gap-1 px-3 text-[12px] font-normal ring-within hover:text-ink',
                      current ? 'text-ink' : 'text-muted'
                    )}
                  >
                    {label}
                    {current && <Arrow aria-hidden className="size-3.5" />}
                  </button>
                </th>
              )
            })}
          </tr>
        </thead>
        <tbody>
          {shown.map((epic) => (
            <Row key={epic.bead.id} epic={epic} />
          ))}
          {loose && loose.total > 0 && <LooseRow progress={loose} />}
        </tbody>
      </table>
      {shown.length === 0 && (
        <p className="px-3 py-6 text-muted">
          {searching
            ? 'No epic matches the filter.'
            : closed > 0
              ? 'Every epic is closed.'
              : 'No epics yet.'}
        </p>
      )}
      {closed > 0 && !searching && (
        <button
          type="button"
          onClick={() => setWithClosed(!withClosed)}
          className="focus-ring mt-2 cursor-pointer rounded-[6px] px-3 py-1 text-[12px] text-muted hover:text-ink"
        >
          {withClosed ? 'Hide closed' : `Show ${closed} closed`}
        </button>
      )}
    </div>
  )
}

const CELL = 'h-11 border-t border-line/60 px-3'

function Row({ epic }: { epic: Epic }): React.JSX.Element {
  const { bead } = epic
  const open = useWorkspace((s) => s.opened === bead.id)
  return (
    <tr
      data-bead={bead.id}
      className={cn('relative scroll-mt-9', open ? 'bg-accent/12' : 'hover:bg-ink/5')}
    >
      <td className={CELL}>
        <span className="flex items-center gap-2">
          <ShortId id={bead.id} className="w-14 shrink-0 truncate text-muted @max-xl:hidden" />
          <Open
            title={bead.title}
            current={open}
            onOpen={() => useWorkspace.getState().openBead(bead.id)}
          />
        </span>
      </td>
      <td className={cn(CELL, '@max-xl:hidden')}>
        <PriorityLevel priority={bead.priority} />
      </td>
      <td className={cn(CELL, '@max-2xl:hidden')}>
        <span className="flex items-center gap-1.5">
          <span aria-hidden className="flex">
            <StatusMark status={bead.status} />
          </span>
          <span className="truncate">{statusLabel(bead.status)}</span>
        </span>
      </td>
      <td className={CELL}>
        <Completion progress={epic} />
      </td>
    </tr>
  )
}

// Always last, whatever the order: it isn't an epic, and has no priority or status.
function LooseRow({ progress }: { progress: Progress }): React.JSX.Element {
  return (
    <tr className="relative hover:bg-ink/5">
      <td className={CELL}>
        <span className="flex items-center gap-2">
          <span className="w-14 shrink-0 @max-xl:hidden" />
          <Open
            title={NO_EPIC}
            onOpen={() => {
              const { show, setQuery } = useWorkspace.getState()
              // The filter found this row; it would hide most of what is inside.
              setQuery('')
              show({ kind: 'loose' })
            }}
            className="text-muted"
          />
        </span>
      </td>
      <td className={cn(CELL, '@max-xl:hidden')} />
      <td className={cn(CELL, '@max-2xl:hidden')} />
      <td className={CELL}>
        <Completion progress={progress} />
      </td>
    </tr>
  )
}

function Open({
  title,
  current = false,
  onOpen,
  className
}: {
  title: string
  current?: boolean
  onOpen: () => void
  className?: string
}): React.JSX.Element {
  return (
    <button
      type="button"
      title={title}
      aria-current={current || undefined}
      onClick={onOpen}
      className={cn(
        'min-w-0 cursor-pointer truncate text-left outline-none after:absolute after:inset-0 focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-accent',
        className
      )}
    >
      {title}
    </button>
  )
}

function Completion({ progress }: { progress: Progress }): React.JSX.Element {
  const { done, total } = progress
  const percent = percentOf(progress)
  if (percent === null) return <span className="text-muted">No beads</span>
  return (
    <span className="flex items-center gap-2 tabular-nums">
      <span aria-hidden className="h-1.5 min-w-0 flex-1 rounded-full bg-line @max-xl:hidden">
        <span
          className="block h-full rounded-full bg-accent"
          style={{ width: `${(100 * done) / total}%` }}
        />
      </span>
      <span className="w-9 shrink-0 text-right">{percent}%</span>
      <span className="w-16 shrink-0 text-right text-[12px] text-muted">
        {done} of {total}
      </span>
    </span>
  )
}
