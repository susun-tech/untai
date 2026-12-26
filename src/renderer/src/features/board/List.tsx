import type { Bead } from '@shared/types'
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from '@ui-sdk/react/collapsible'
import { Listbox, ListboxGroup, ListboxItem, type ListboxController } from '@ui-sdk/react/listbox'
import { ArrowDownIcon, ArrowUpIcon, CheckIcon, ChevronRightIcon } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { PriorityLevel, StatusMark } from '@renderer/components/marks'
import {
  Menu,
  MenuCheckboxItem,
  MenuContent,
  MenuContextTrigger,
  MenuGroup,
  MenuGroupLabel
} from '@renderer/components/ui-sdk/menu'
import { agoLabel, dateLabel, statusLabel } from '@renderer/lib/labels'
import { cn } from '@renderer/lib/utils'
import { useColumns, type ColumnId } from '@renderer/store/columns'
import { useSorting } from '@renderer/store/sorting'
import { useWorkspace } from '@renderer/store/workspace'
import { BeadMenu, Facts, ShortId } from './Card'
import { openBlockers, type BeadSort, type Column, type Index } from './model'

const PAGE = 100

const PERSON = 'w-28 shrink-0 truncate pl-3 text-[12px] text-muted'
const DATE = 'w-28 shrink-0 truncate pl-3 text-right text-[12px] text-muted tabular-nums'

// The board narrows when a bead is open, and the title needs the room more. The columns go one by
// one, Created first, and one that is hidden leaves its room to the others.
const STAYING: ColumnId[] = ['updated', 'assignee', 'author', 'created']
const ROOM = ['@max-xl:hidden', '@max-2xl:hidden', '@max-4xl:hidden', '@max-[960px]:hidden']
const roomFor = (column: ColumnId, hidden: ColumnId[]): string =>
  ROOM[STAYING.filter((one) => !hidden.includes(one)).indexOf(column)]

// What a heading sorts by when chosen, then when chosen again.
const HEADINGS: {
  column: ColumnId
  label: string
  sorts: { sort: BeadSort; says: string; icon: typeof ArrowUpIcon }[]
  className: string
}[] = [
  {
    column: 'author',
    label: 'Author',
    sorts: [
      { sort: 'author', says: 'A to Z', icon: ArrowUpIcon },
      { sort: 'author-z', says: 'Z to A', icon: ArrowDownIcon }
    ],
    className: PERSON
  },
  {
    column: 'assignee',
    label: 'Assignee',
    sorts: [
      { sort: 'assignee', says: 'A to Z', icon: ArrowUpIcon },
      { sort: 'assignee-z', says: 'Z to A', icon: ArrowDownIcon }
    ],
    className: PERSON
  },
  {
    column: 'created',
    label: 'Created',
    sorts: [
      { sort: 'newest', says: 'newest first', icon: ArrowDownIcon },
      { sort: 'oldest', says: 'oldest first', icon: ArrowUpIcon }
    ],
    // The arrow goes before the word, which stays above the ends of the dates.
    className: cn(DATE, 'flex-row-reverse')
  },
  {
    column: 'updated',
    label: 'Updated',
    sorts: [
      { sort: 'updated', says: 'newest first', icon: ArrowDownIcon },
      { sort: 'stalest', says: 'oldest first', icon: ArrowUpIcon }
    ],
    className: cn(DATE, 'flex-row-reverse')
  }
]

// The list would take these for the row that has its place, not the button they are pressed on.
const LIST_KEYS = ['Enter', ' ', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown']
const ownKeys = (event: React.KeyboardEvent): void => {
  if (LIST_KEYS.includes(event.key)) event.stopPropagation()
}

// Typing a letter finds nothing in the list, so C still writes a new bead.
const NOTHING_TO_TYPE = '\u200b'

export function List({
  columns,
  unfiltered,
  folded,
  index,
  chosen,
  ticking,
  controller,
  onFold,
  onSelectAll
}: {
  columns: Column[]
  // Every bead of the view, with those a filter hides.
  unfiltered: Bead[]
  // The statuses whose beads are hidden.
  folded: string[]
  index: Index
  // The selected beads that are on show.
  chosen: Bead[]
  // They are ticked, not just the one that a press or an arrow key went to.
  ticking: boolean
  controller: ListboxController<string, true>
  onFold: (status: string, folded: boolean) => void
  onSelectAll: () => void
}): React.JSX.Element {
  const select = useWorkspace((s) => s.select)
  const openBead = useWorkspace((s) => s.openBead)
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

  const ids = chosen.map((bead) => bead.id)

  // The listbox has ranges of its own, but they leave out the rows not drawn yet, and it loses where
  // one starts when the selection is changed for it, as the boxes do.
  const anchor = useRef<string>(undefined)
  const extendTo = (id: string): void => {
    const all = columns
      .filter(({ status }) => !folded.includes(status))
      .flatMap(({ beads }) => beads.map((bead) => bead.id))
    // One by itself may have been opened from elsewhere, so it counts before the last one pressed.
    const starts = ids.length === 1 ? ids : ids.length > 1 ? [anchor.current, ids[0]] : []
    const start = starts.find((one) => one && all.includes(one))
    const ends = [all.indexOf(start || id), all.indexOf(id)]
    anchor.current = start || id
    select(all.slice(Math.min(...ends), Math.max(...ends) + 1), true)
  }
  const pickOnly = (id: string): void => {
    anchor.current = id
    select([id])
  }
  const tick = (id: string, onBox = false): void => {
    anchor.current = id
    // With the ticked ones that a filter or a folded group hides, which come back with it. One that
    // left the view since it was ticked would come back as a surprise.
    const here = new Set(unfiltered.map((bead) => bead.id))
    const { selected, ticking } = useWorkspace.getState()
    const others = selected.filter((one) => one !== id && here.has(one))
    if (ticking) return select(selected.includes(id) ? others : [...others, id], true)
    // The first one takes along the one selected, unless it was ticked by its own box.
    select(onBox ? [id] : [...ids.filter((one) => one !== id), id], true)
  }
  // When a press last ticked something, or let go of it: a double-click that did opens nothing.
  const tickedAt = useRef(-Infinity)
  const press = (event: React.MouseEvent, id: string): void => {
    const onBox = (event.target as Element).closest('[data-tick]') !== null
    const ticks = ticking || onBox || event.shiftKey || event.metaKey || event.ctrlKey
    if (ticks) tickedAt.current = event.timeStamp
    else if (event.detail === 1) tickedAt.current = -Infinity
    // The listbox leaves every press alone, the focus too: by touch, it would add to the selection.
    event.preventDefault()
    ;(event.currentTarget as HTMLElement).focus({ preventScroll: true })
    if (event.shiftKey) extendTo(id)
    else if (ticks) tick(id, onBox)
    else pickOnly(id)
  }
  const pick = (next: string[], event: Event | undefined): void => {
    if (!(event instanceof KeyboardEvent)) return
    if (event.key.toLowerCase() === 'a') return onSelectAll()
    // The focus has moved already.
    const row = document.activeElement?.closest<HTMLElement>('[data-bead]')?.dataset.bead
    if (event.shiftKey && row) return extendTo(row)
    anchor.current = row
    select(next)
  }

  return (
    <Listbox
      ref={list}
      controller={controller}
      multiple
      // With some ticked, the arrows only move.
      activation={ticking ? 'manual' : 'automatic'}
      loop={false}
      aria-label="Beads"
      value={ids}
      onValueChange={(next, { event }) => pick(next, event)}
      // It says nothing of a value when its own range comes to what is selected already.
      onHighlight={(id, { event }) => {
        if (id && event instanceof KeyboardEvent && event.shiftKey) extendTo(id)
      }}
      // The room for the bar is there without it, or the rows at the end would move from under the
      // pointer as it comes and goes.
      className="@container min-h-0 flex-1 scroll-pt-9 scroll-pb-18 overflow-y-auto px-4 pb-18 outline-none"
    >
      {columns
        .filter((column) => column.beads.length > 0)
        .map((column) => (
          <Group
            key={column.status}
            column={column}
            open={!folded.includes(column.status)}
            index={index}
            chosen={chosen}
            ticking={ticking}
            onOpenChange={(open) => onFold(column.status, !open)}
            onPress={press}
            onDoublePress={({ timeStamp }, id) =>
              timeStamp - tickedAt.current > 1000 && openBead(id)
            }
            onTick={tick}
            onPickOnly={pickOnly}
          />
        ))}
    </Listbox>
  )
}

function Group({
  column,
  open,
  index,
  chosen,
  ticking,
  onOpenChange,
  onPress,
  onDoublePress,
  onTick,
  onPickOnly
}: {
  column: Column
  open: boolean
  index: Index
  chosen: Bead[]
  ticking: boolean
  onOpenChange: (open: boolean) => void
  onPress: (event: React.MouseEvent, id: string) => void
  onDoublePress: (event: React.MouseEvent, id: string) => void
  onTick: (id: string) => void
  onPickOnly: (id: string) => void
}): React.JSX.Element {
  const openBead = useWorkspace((s) => s.openBead)
  const ticked = new Set(ticking ? chosen : [])
  const [count, setCount] = useState(PAGE)
  const hidden = useColumns((s) => s.hidden)
  const { status, beads } = column

  const group = useRef<HTMLDivElement>(null)
  const setOpen = (next: boolean): void => {
    const { top } = group.current!.getBoundingClientRect()
    // Folded from its middle, where its heading stays in view, it would leave the list further down.
    if (!next && top < group.current!.parentElement!.getBoundingClientRect().top)
      group.current!.scrollIntoView()
    onOpenChange(next)
  }

  return (
    <Collapsible
      ref={group}
      open={open}
      onOpenChange={setOpen}
      render={<ListboxGroup aria-label={statusLabel(status)} />}
      // The margin takes back the room kept for its own heading when a row scrolls into view.
      className="mb-3 -scroll-mt-9 data-closed:mb-1"
    >
      <ColumnsMenu hidden={hidden}>
        <h2 className="h-full min-w-0 flex-1 font-medium">
          <CollapsibleTrigger
            onKeyDown={ownKeys}
            className="group/fold focus-ring flex size-full cursor-pointer items-center gap-2 rounded-[6px] ring-within"
          >
            <ChevronRightIcon
              aria-hidden
              className="-mr-0.5 size-3.5 shrink-0 text-muted transition-transform duration-150 group-hover/fold:text-ink group-data-open/fold:rotate-90 motion-reduce:transition-none"
            />
            <StatusMark status={status} />
            {statusLabel(status)}
            <span className="font-normal text-muted tabular-nums">{beads.length}</span>
          </CollapsibleTrigger>
        </h2>
        {open &&
          HEADINGS.filter(({ column }) => !hidden.includes(column)).map((heading) => (
            <Heading
              key={heading.column}
              {...heading}
              className={cn(heading.className, roomFor(heading.column, hidden))}
            />
          ))}
      </ColumnsMenu>
      <CollapsiblePanel>
        {beads.slice(0, count).map((bead) => (
          <BeadMenu
            key={bead.id}
            beads={ticked.has(bead) ? chosen : [bead]}
            onOpenChange={(open) => {
              // The menu is for this bead alone, so the others don't look as if it were for them.
              if (open && ticking && !ticked.has(bead)) onPickOnly(bead.id)
            }}
          >
            <ListboxItem
              value={bead.id}
              label={NOTHING_TO_TYPE}
              data-bead={bead.id}
              aria-checked={ticking ? ticked.has(bead) : undefined}
              onClick={(event) => onPress(event, bead.id)}
              onDoubleClick={(event) => onDoublePress(event, bead.id)}
              onKeyDown={(event) => {
                if (event.key !== 'Enter' && event.key !== ' ') return
                event.preventDefault()
                if (event.key === 'Enter' && !ticking) openBead(bead.id)
                else onTick(bead.id)
              }}
              className="group/row focus-ring flex h-9 w-full cursor-pointer items-center border-b border-line/60 pr-3 text-left ring-within select-none hover:bg-ink/5 data-selected:bg-accent/12"
            >
              <span
                data-tick
                aria-hidden
                className="flex h-full w-9 shrink-0 items-center justify-center"
              >
                <span
                  className={cn(
                    'flex size-4 items-center justify-center rounded-[4px] border border-muted text-transparent',
                    ticking
                      ? 'group-data-selected/row:border-accent group-data-selected/row:bg-accent group-data-selected/row:text-on-accent'
                      : 'opacity-0 group-hover/row:opacity-100 group-focus-visible/row:opacity-100 group-data-selected/row:opacity-100'
                  )}
                >
                  <CheckIcon className="size-3" strokeWidth={3} />
                </span>
              </span>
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
              {!hidden.includes('author') && (
                <span title={bead.created_by} className={cn(PERSON, roomFor('author', hidden))}>
                  {bead.created_by}
                </span>
              )}
              {!hidden.includes('assignee') && (
                <span
                  title={bead.assignee}
                  className={cn(PERSON, roomFor('assignee', hidden), bead.assignee && 'text-ink')}
                >
                  {bead.assignee}
                </span>
              )}
              {!hidden.includes('created') && (
                <span
                  title={dateLabel(bead.created_at)}
                  className={cn(DATE, roomFor('created', hidden))}
                >
                  {agoLabel(bead.created_at)}
                </span>
              )}
              {!hidden.includes('updated') && (
                <span
                  title={dateLabel(bead.updated_at)}
                  className={cn(DATE, roomFor('updated', hidden))}
                >
                  {agoLabel(bead.updated_at)}
                </span>
              )}
            </ListboxItem>
          </BeadMenu>
        ))}
        {beads.length > count && (
          <button
            type="button"
            onKeyDown={ownKeys}
            onClick={() => setCount(count + PAGE)}
            className="focus-ring h-9 w-full cursor-pointer text-muted hover:text-ink"
          >
            Show {Math.min(PAGE, beads.length - count)} more
          </button>
        )}
      </CollapsiblePanel>
    </Collapsible>
  )
}

// The row of headings, where a right-click says which columns to show, in every group.
function ColumnsMenu({
  hidden,
  children
}: {
  hidden: ColumnId[]
  children: React.ReactNode
}): React.JSX.Element {
  const setShown = useColumns((s) => s.setShown)
  return (
    <Menu>
      <MenuContextTrigger className="sticky top-0 z-10 flex h-9 items-center rounded-[6px] bg-sunken pr-3 pl-2">
        {children}
      </MenuContextTrigger>
      <MenuContent className="min-w-44">
        <MenuGroup>
          <MenuGroupLabel>Columns</MenuGroupLabel>
          {HEADINGS.map(({ column, label }) => (
            <MenuCheckboxItem
              key={column}
              value={column}
              checked={!hidden.includes(column)}
              onCheckedChange={(shown) => setShown(column, shown)}
            >
              {label}
            </MenuCheckboxItem>
          ))}
        </MenuGroup>
      </MenuContent>
    </Menu>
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
      onKeyDown={ownKeys}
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
