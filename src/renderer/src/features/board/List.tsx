import { ArrowDownIcon, ArrowUpIcon } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { PriorityLevel, StatusMark } from '@renderer/components/marks'
import { agoLabel, dateLabel, statusLabel } from '@renderer/lib/labels'
import { cn } from '@renderer/lib/utils'
import { useSorting } from '@renderer/store/sorting'
import { useWorkspace } from '@renderer/store/workspace'
import { Facts, ShortId, StatusMenu } from './Card'
import { openBlockers, type BeadSort, type Column, type Index } from './model'

const PAGE = 100

// The board narrows when a bead is open, and the title needs the room more.
const PERSON = 'w-28 shrink-0 truncate pl-3 text-[12px] text-muted'
const AUTHOR = `${PERSON} @max-4xl:hidden`
const ASSIGNEE = `${PERSON} @max-2xl:hidden`
const DATE = 'w-28 shrink-0 truncate pl-3 text-right text-[12px] text-muted tabular-nums'
const CREATED = `${DATE} @max-[960px]:hidden`
const UPDATED = `${DATE} @max-xl:hidden`

// What a heading sorts by when chosen, then when chosen again.
const HEADINGS: {
  label: string
  sorts: { sort: BeadSort; says: string; icon: typeof ArrowUpIcon }[]
  className: string
}[] = [
  {
    label: 'Author',
    sorts: [
      { sort: 'author', says: 'A to Z', icon: ArrowUpIcon },
      { sort: 'author-z', says: 'Z to A', icon: ArrowDownIcon }
    ],
    className: AUTHOR
  },
  {
    label: 'Assignee',
    sorts: [
      { sort: 'assignee', says: 'A to Z', icon: ArrowUpIcon },
      { sort: 'assignee-z', says: 'Z to A', icon: ArrowDownIcon }
    ],
    className: ASSIGNEE
  },
  {
    label: 'Created',
    sorts: [
      { sort: 'newest', says: 'newest first', icon: ArrowDownIcon },
      { sort: 'oldest', says: 'oldest first', icon: ArrowUpIcon }
    ],
    // The arrow goes before the word, which stays above the ends of the dates.
    className: cn(CREATED, 'flex-row-reverse')
  },
  {
    label: 'Updated',
    sorts: [
      { sort: 'updated', says: 'newest first', icon: ArrowDownIcon },
      { sort: 'stalest', says: 'oldest first', icon: ArrowUpIcon }
    ],
    className: cn(UPDATED, 'flex-row-reverse')
  }
]

export function List({ columns, index }: { columns: Column[]; index: Index }): React.JSX.Element {
  const list = useRef<HTMLDivElement>(null)
  const inView = useRef<Element>(undefined)
  const sort = useSorting((s) => s.beads)

  // Sorting goes back to the start of the group in view. Which one that is gets read before the
  // rows move, because the browser scrolls after a row that does.
  useEffect(
    () =>
      useSorting.subscribe((now, before) => {
        if (now.beads === before.beads || !list.current) return
        const { top } = list.current.getBoundingClientRect()
        inView.current = [...list.current.children].find(
          (group) => group.getBoundingClientRect().bottom > top
        )
      }),
    []
  )
  useLayoutEffect(() => {
    inView.current?.scrollIntoView()
    inView.current = undefined
  }, [sort])

  return (
    <div ref={list} className="@container min-h-0 flex-1 overflow-y-auto px-4 pb-4">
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
      <div className="sticky top-0 z-10 flex h-9 items-center rounded-[6px] bg-sunken px-3">
        <h2 className="flex min-w-0 flex-1 items-center gap-2 font-medium">
          <StatusMark status={status} />
          {statusLabel(status)}
          <span className="font-normal text-muted tabular-nums">{beads.length}</span>
        </h2>
        {HEADINGS.map((heading) => (
          <Heading key={heading.label} {...heading} />
        ))}
      </div>
      {beads.slice(0, count).map((bead) => (
        <StatusMenu key={bead.id} bead={bead}>
          <button
            type="button"
            data-bead={bead.id}
            aria-current={bead.id === selected || undefined}
            onClick={() => select(bead.id)}
            className="focus-ring flex h-9 w-full cursor-pointer items-center border-b border-line/60 px-3 text-left ring-within hover:bg-ink/5 aria-[current]:bg-accent/12"
          >
            <span className="flex min-w-0 flex-1 items-center gap-2">
              <PriorityLevel priority={bead.priority} />
              <ShortId id={bead.id} className="w-20 shrink-0 truncate text-muted" />
              <span className="min-w-0 truncate">{bead.title}</span>
              <Facts
                bead={bead}
                blockers={openBlockers(bead, index.byId).length}
                withAssignee={false}
              />
            </span>
            <span title={bead.created_by} className={AUTHOR}>
              {bead.created_by}
            </span>
            <span title={bead.assignee} className={cn(ASSIGNEE, bead.assignee && 'text-ink')}>
              {bead.assignee}
            </span>
            <span title={dateLabel(bead.created_at)} className={CREATED}>
              {agoLabel(bead.created_at)}
            </span>
            <span title={dateLabel(bead.updated_at)} className={UPDATED}>
              {agoLabel(bead.updated_at)}
            </span>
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

function Heading({ label, sorts, className }: (typeof HEADINGS)[number]): React.JSX.Element {
  const sort = useSorting((s) => s.beads)
  const setSort = useSorting((s) => s.setBeadSort)
  const current = sorts.find((s) => s.sort === sort)
  const next = sorts.find((s) => s !== current)!
  return (
    <button
      type="button"
      aria-label={current && `${label}, sorted ${current.says}`}
      onClick={() => setSort(next.sort)}
      className={cn(
        className,
        'focus-ring flex h-full cursor-pointer items-center gap-1 rounded-[6px] ring-within hover:text-ink',
        current && 'text-ink'
      )}
    >
      {label}
      {current && <current.icon aria-hidden className="size-3.5 shrink-0" />}
    </button>
  )
}
