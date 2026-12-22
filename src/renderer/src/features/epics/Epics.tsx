import { ArrowDownIcon, ArrowUpIcon } from 'lucide-react'
import { useState } from 'react'
import { PriorityLevel, StatusMark } from '@renderer/components/marks'
import { ShortId } from '@renderer/features/board/Card'
import {
  CLOSED,
  percentOf,
  sortEpics,
  type Epic,
  type EpicSort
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
  searching
}: {
  epics: Epic[]
  searching: boolean
}): React.JSX.Element {
  const sort = useSorting((s) => s.sorts.overview)
  const setSort = useSorting((s) => s.setSort)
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
                      setSort('overview', {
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
  const { bead, done, total } = epic
  const { show, setQuery } = useWorkspace.getState()
  const percent = percentOf(epic)
  return (
    <tr className="relative hover:bg-ink/5">
      <td className={CELL}>
        <span className="flex items-center gap-2">
          <ShortId id={bead.id} className="w-14 shrink-0 truncate text-muted @max-xl:hidden" />
          <button
            type="button"
            title={bead.title}
            onClick={() => {
              // The filter found the epic; it would hide most of what is inside.
              setQuery('')
              show({ kind: 'epic', id: bead.id })
            }}
            className="min-w-0 cursor-pointer truncate text-left outline-none after:absolute after:inset-0 focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-accent"
          >
            {bead.title}
          </button>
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
        {percent === null ? (
          <span className="text-muted">No beads</span>
        ) : (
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
        )}
      </td>
    </tr>
  )
}
