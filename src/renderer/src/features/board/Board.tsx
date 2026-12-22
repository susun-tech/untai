import type { Bead } from '@shared/types'
import { useState } from 'react'
import { StatusMark } from '@renderer/components/marks'
import { startDrag } from '@renderer/lib/drag'
import { statusLabel } from '@renderer/lib/labels'
import { cn } from '@renderer/lib/utils'
import { useWorkspace } from '@renderer/store/workspace'
import { Card } from './Card'
import { CLOSED, openBlockers, type Column, type Index } from './model'

// A backlog can hold thousands of closed beads, so a column draws this many at a time.
const PAGE = 50

const cardOf = (id: string): HTMLElement | null =>
  document.querySelector(`[data-bead="${CSS.escape(id)}"]:not([data-lifted])`)

export function Board({
  columns,
  index,
  epicId,
  hidesClosed
}: {
  columns: Column[]
  index: Index
  // The epic on show, whose name its own cards needn't repeat.
  epicId: string | null
  // The view leaves closed beads out, so the column is only somewhere to drop one that is done.
  hidesClosed: boolean
}): React.JSX.Element {
  const change = useWorkspace((s) => s.change)
  const selected = useWorkspace((s) => s.selected)
  const [drag, setDrag] = useState<{ bead: Bead; over: string | null } | null>(null)
  const [said, setSaid] = useState('')
  // Beside an open bead only whole columns show, or the board looks as if it runs under the panel.
  const whole = selected !== null

  const move = (bead: Bead, status: string): void => {
    if (status === bead.status) return
    setSaid(`${bead.id} moved to ${statusLabel(status)}`)
    void change(bead.id, { field: 'status', value: status })
  }

  const press = (event: React.PointerEvent<HTMLElement>, bead: Bead): void =>
    startDrag(event, event.currentTarget, {
      onStart: () => setDrag({ bead, over: null }),
      onOver: (over) => setDrag({ bead, over }),
      onEnd: (target) => {
        setDrag(null)
        if (target) move(bead, target)
      },
      landing: () => cardOf(bead.id)
    })

  const step = (bead: Bead, by: -1 | 1): void => {
    const at = columns.findIndex((column) => column.status === bead.status)
    const next = columns[at + by]
    if (!next) return
    move(bead, next.status)
    // Its card is drawn again in the other column, so the focus has to follow it there.
    requestAnimationFrame(() => cardOf(bead.id)?.focus())
  }

  return (
    <div className="@container flex min-h-0 flex-1">
      <div
        data-scroll-x
        className={cn(
          'flex min-w-0 flex-1 overflow-x-auto px-4 pb-4',
          whole ? 'scroll-px-4 gap-4' : 'gap-3',
          // Snapping would fight the scrolling a drag does near an edge.
          whole && !drag && 'snap-x snap-mandatory'
        )}
      >
        {columns.map(({ status, beads }) => (
          <section
            key={status}
            aria-label={statusLabel(status)}
            data-drop={status}
            className={cn(
              'flex min-w-[250px] flex-col rounded-[10px] bg-sunken',
              whole ? 'column-fit snap-start' : 'flex-1',
              drag?.over === status &&
                drag.bead.status !== status &&
                'bg-accent/12 outline-2 -outline-offset-2 outline-accent/60'
            )}
          >
            <h2 className="flex h-10 shrink-0 items-center gap-2 px-3 font-medium">
              <StatusMark status={status} />
              {statusLabel(status)}
              {!(hidesClosed && status === CLOSED) && (
                <span className="font-normal text-muted tabular-nums">{beads.length}</span>
              )}
            </h2>
            {hidesClosed && status === CLOSED && (
              <p className="px-3 text-muted">Drop a bead here to close it.</p>
            )}
            <Paged
              beads={beads}
              draw={(bead) => {
                const parent = bead.parent ? index.byId.get(bead.parent) : undefined
                return (
                  <Card
                    key={bead.id}
                    bead={bead}
                    epic={parent && parent.id !== epicId ? parent.title : null}
                    blockers={openBlockers(bead, index.byId).length}
                    selected={bead.id === selected}
                    dragged={bead.id === drag?.bead.id}
                    onPress={press}
                    onStep={step}
                  />
                )
              }}
            />
          </section>
        ))}
        <p role="status" className="sr-only">
          {said}
        </p>
      </div>
    </div>
  )
}

function Paged({
  beads,
  draw
}: {
  beads: Bead[]
  draw: (bead: Bead) => React.JSX.Element
}): React.JSX.Element {
  const [count, setCount] = useState(PAGE)
  return (
    <div
      data-scroll-y
      className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-2 pt-0.5 pb-2"
    >
      {beads.slice(0, count).map(draw)}
      {beads.length > count && (
        <button
          type="button"
          onClick={() => setCount(count + PAGE)}
          className="focus-ring h-8 shrink-0 cursor-pointer rounded-[6px] text-muted hover:bg-ink/5 hover:text-ink"
        >
          Show {Math.min(PAGE, beads.length - count)} more
        </button>
      )}
    </div>
  )
}
