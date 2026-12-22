import { useState } from 'react'
import { PriorityLevel, StatusMark } from '@renderer/components/marks'
import { statusLabel } from '@renderer/lib/labels'
import { useWorkspace } from '@renderer/store/workspace'
import { Facts, ShortId, StatusMenu } from './Card'
import { openBlockers, type Column, type Index } from './model'

const PAGE = 100

export function List({ columns, index }: { columns: Column[]; index: Index }): React.JSX.Element {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
      {columns
        .filter((column) => column.beads.length > 0)
        .map((column) => (
          <Group key={column.status} column={column} index={index} />
        ))}
    </div>
  )
}

function Group({ column, index }: { column: Column; index: Index }): React.JSX.Element {
  const select = useWorkspace((s) => s.select)
  const selected = useWorkspace((s) => s.selected)
  const [count, setCount] = useState(PAGE)
  const { status, beads } = column
  return (
    <section aria-label={statusLabel(status)} className="mb-3">
      <h2 className="sticky top-0 z-10 flex h-9 items-center gap-2 rounded-[6px] bg-sunken px-3 font-medium">
        <StatusMark status={status} />
        {statusLabel(status)}
        <span className="font-normal text-muted tabular-nums">{beads.length}</span>
      </h2>
      {beads.slice(0, count).map((bead) => (
        <StatusMenu key={bead.id} bead={bead}>
          <button
            type="button"
            data-bead={bead.id}
            aria-current={bead.id === selected || undefined}
            onClick={() => select(bead.id)}
            className="focus-ring flex h-9 w-full cursor-pointer items-center gap-2 border-b border-line/60 px-3 text-left -outline-offset-2 hover:bg-ink/5 aria-[current]:bg-accent/12"
          >
            <PriorityLevel priority={bead.priority} />
            <ShortId id={bead.id} className="w-20 shrink-0 truncate text-muted" />
            <span className="min-w-0 truncate">{bead.title}</span>
            <Facts bead={bead} blockers={openBlockers(bead, index.byId).length} />
          </button>
        </StatusMenu>
      ))}
      {beads.length > count && (
        <button
          type="button"
          onClick={() => setCount(count + PAGE)}
          className="focus-ring h-9 w-full cursor-pointer text-muted hover:text-ink"
        >
          Show {Math.min(PAGE, beads.length - count)} more
        </button>
      )}
    </section>
  )
}
