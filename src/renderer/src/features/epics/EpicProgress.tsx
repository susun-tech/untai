import type { Bead } from '@shared/types'
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from '@ui-sdk/react/collapsible'
import { ChevronDownIcon } from 'lucide-react'
import { useId, useMemo, useState, type ReactNode } from 'react'
import { ProgressRing } from '@renderer/components/marks'
import { Tabs, TabsList, TabsPanel, TabsTab } from '@renderer/components/ui-sdk/tabs'
import { NONE, percentOf } from '@renderer/features/board/model'
import { momentsLabel } from '@renderer/lib/labels'
import { cn } from '@renderer/lib/utils'
import { usePanels } from '@renderer/store/panels'
import { historyOf, sharesOf, type History, type Moment, type Share } from './progress'

const SHARES = [
  { field: 'assignee', title: 'Assignees', none: 'No assignee' },
  { field: 'label', title: 'Labels', none: 'No label' }
] as const

// How the beads in an epic have come along: over time, and by whose they are or their labels.
export function EpicProgress({ beads }: { beads: Bead[] }): React.JSX.Element | null {
  const open = usePanels((s) => s.progress)
  const setOpen = usePanels((s) => s.setProgress)
  const history = useMemo(() => historyOf(beads), [beads])
  if (!history) return null
  return (
    <Collapsible open={open} onOpenChange={setOpen} className="mt-6">
      <h2 className="flex">
        <CollapsibleTrigger className="focus-ring group -mx-1 flex cursor-pointer items-center gap-1 rounded-[4px] px-1 font-medium">
          Progress
          <ChevronDownIcon
            aria-hidden
            className="size-3.5 text-muted group-aria-[expanded=false]:-rotate-90"
          />
        </CollapsibleTrigger>
      </h2>
      <CollapsiblePanel>
        <Chart history={history} />
        <Tabs defaultValue="assignee" className="mt-4">
          <TabsList aria-label="Progress by" className="flex-row gap-1.5">
            {SHARES.map(({ field, title }) => (
              <TabsTab key={field} value={field} className="flex-1 justify-center">
                {title}
              </TabsTab>
            ))}
          </TabsList>
          {SHARES.map(({ field, none }) => (
            <TabsPanel key={field} value={field} className="mt-1.5">
              <Shares shares={sharesOf(beads, field)} none={none} />
            </TabsPanel>
          ))}
        </Tabs>
      </CollapsiblePanel>
    </Collapsible>
  )
}

const HEIGHT = 120

// A smooth line through the values, which never goes past one of them.
function curve(values: number[], total: number): string {
  const points = [0, ...values].map((value, i) => [i, HEIGHT * (1 - value / total)])
  return points
    .map(([x, y], i) => {
      if (i === 0) return `M0,${y}`
      const middle = x - 0.5
      return `C${middle},${points[i - 1][1]} ${middle},${y} ${x},${y}`
    })
    .join('')
}

// Pointing at the chart, or the arrow keys on it, shows an earlier moment in the numbers above it.
function Chart({ history: { unit, moments } }: { history: History }): React.JSX.Element {
  const fill = useId()
  const [pointed, setPointed] = useState<number | null>(null)
  const last = moments.length - 1
  // It can have got shorter while it was pointed at.
  const shown = Math.min(pointed ?? last, last)
  const moment = moments[shown]
  const most = Math.max(...moments.map(({ total }) => total))
  // The line starts from nothing at the left edge, and each moment is where it ends.
  const across = (index: number): string => `${(100 * (index + 1)) / moments.length}%`
  const labels = useMemo(() => momentsLabel(unit, moments), [unit, moments])
  const lines = useMemo(() => {
    const line = (of: (moment: Moment) => number): string => curve(moments.map(of), most)
    return {
      total: line((m) => m.total),
      started: line((m) => m.started + m.closed),
      closed: line((m) => m.closed)
    }
  }, [moments, most])
  const under = `L${moments.length},${HEIGHT}Z`

  return (
    <div className="select-none">
      <dl className="mt-2 grid grid-cols-3">
        <Figure
          name="Total"
          value={moment.total}
          mark="h-0.5 bg-[repeating-linear-gradient(90deg,var(--muted)_0_3px,transparent_3px_5px)]"
        />
        <Figure name="Started" value={moment.started} mark="h-0.5 bg-chart-started" />
        <Figure name="Closed" value={moment.closed} mark="h-2 rounded-[2px] bg-chart-closed" />
      </dl>
      <div
        onPointerMove={(event) => {
          const { left, width } = event.currentTarget.getBoundingClientRect()
          const at = Math.round(((event.clientX - left) / width) * moments.length) - 1
          setPointed(Math.max(0, Math.min(last, at)))
        }}
        onPointerLeave={() => setPointed(null)}
        className="relative mt-3 rounded-[4px] outline-accent has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-4"
      >
        <input
          type="range"
          aria-label="Progress over time"
          aria-valuetext={`${labels[shown]}: ${moment.total} in total, ${moment.started} started, ${moment.closed} closed, ${moment.closedThen} of them then`}
          min={0}
          max={last}
          value={shown}
          onChange={(event) => setPointed(event.target.valueAsNumber)}
          onBlur={() => setPointed(null)}
          className="pointer-events-none absolute inset-0 opacity-0"
        />
        <div aria-hidden className="relative border-b border-line" style={{ height: HEIGHT }}>
          <svg
            viewBox={`0 0 ${moments.length} ${HEIGHT}`}
            preserveAspectRatio="none"
            className="absolute inset-0 size-full overflow-visible"
          >
            <linearGradient id={fill} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="var(--chart-closed)" stopOpacity="0.35" />
              <stop offset="1" stopColor="var(--chart-closed)" stopOpacity="0.04" />
            </linearGradient>
            <path d={lines.total + under} fill="var(--ink)" fillOpacity="0.03" />
            <path d={lines.closed + under} fill={`url(#${fill})`} />
            {(
              [
                [lines.total, 'var(--muted)', '4 3'],
                [lines.started, 'var(--chart-started)', undefined],
                [lines.closed, 'var(--chart-closed)', undefined]
              ] as const
            ).map(([path, colour, dashes]) => (
              <path
                key={colour}
                d={path}
                fill="none"
                stroke={colour}
                strokeWidth="1.75"
                strokeDasharray={dashes}
                vectorEffect="non-scaling-stroke"
              />
            ))}
          </svg>
          {moments.map(
            ({ at, closedThen }, index) =>
              closedThen > 0 && (
                <span
                  key={at.getTime()}
                  style={{ left: across(index), height: `${(100 * closedThen) / most}%` }}
                  className={cn(
                    'absolute bottom-0 min-h-0.5 w-1 -translate-x-1/2 rounded-t-[2px] bg-chart-closed',
                    pointed !== null && index !== shown && 'opacity-40'
                  )}
                />
              )
          )}
          {pointed !== null && (
            <span
              style={{ left: across(shown) }}
              className="absolute inset-y-0 border-l border-dashed border-muted"
            />
          )}
          <span
            style={{ left: across(shown), top: `${100 * (1 - moment.closed / most)}%` }}
            className="absolute size-2 -translate-1/2 rounded-full bg-chart-closed ring-2 ring-surface"
          />
        </div>
        <div
          aria-hidden
          className="relative mt-1.5 flex h-6 items-center justify-between text-[12px] text-muted"
        >
          <span className={cn(pointed !== null && 'invisible')}>{labels[0]}</span>
          {last > 0 && <span className={cn(pointed !== null && 'invisible')}>{labels[last]}</span>}
          {pointed !== null && (
            <span
              // Under its moment, and never past either end.
              style={{ left: across(shown), translate: `-${across(shown)}` }}
              className="absolute flex h-6 items-center rounded-[6px] border border-line bg-surface px-2 whitespace-nowrap text-ink shadow-sm tabular-nums"
            >
              {labels[shown]}
              <span className="ml-2 border-l border-line pl-2">{moment.closedThen} closed</span>
            </span>
          )}
        </div>
      </div>
    </div>
  )
}

function Figure({
  name,
  value,
  mark
}: {
  name: string
  value: number
  mark: string
}): React.JSX.Element {
  return (
    <div>
      <dt className="flex items-center gap-1.5 text-[12px] text-muted">
        <span aria-hidden className={cn('w-3', mark)} />
        {name}
      </dt>
      <dd className="pl-4.5 tabular-nums">{value}</dd>
    </div>
  )
}

const FEW = 5

function Shares({ shares, none }: { shares: Share[]; none: string }): React.JSX.Element {
  const [all, setAll] = useState(false)
  // A button that shows one more would take the room that one needs.
  const few = shares.length > FEW + 1
  return (
    <>
      <ul>
        {(few && !all ? shares.slice(0, FEW) : shares).map((share) => (
          <Row key={share.value} share={share}>
            {share.value === NONE ? <span className="text-muted">{none}</span> : share.value}
          </Row>
        ))}
      </ul>
      {few && (
        <button
          type="button"
          onClick={() => setAll(!all)}
          className="focus-ring cursor-pointer rounded-[6px] px-2 py-1 text-[12px] text-muted hover:text-ink"
        >
          {all ? 'Show fewer' : `Show all ${shares.length}`}
        </button>
      )}
    </>
  )
}

function Row({ share, children }: { share: Share; children: ReactNode }): React.JSX.Element {
  return (
    <li className="flex min-h-7 items-center gap-2 px-2">
      <span title={share.value || undefined} className="truncate-in-bead min-w-0 flex-1">
        {children}
      </span>
      <ProgressRing done={share.done} total={share.total} />
      <span
        aria-hidden
        className="min-w-20 shrink-0 text-right text-[12px] text-muted tabular-nums"
      >
        {percentOf(share)}% of {share.total}
      </span>
    </li>
  )
}
