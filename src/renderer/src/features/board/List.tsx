import type { Bead } from '@shared/types'
import { Listbox, ListboxGroup, ListboxItem, type ListboxController } from '@ui-sdk/react/listbox'
import { ArrowDownIcon, ArrowUpIcon, CheckIcon } from 'lucide-react'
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
  index,
  chosen,
  controller,
  onSelectAll
}: {
  columns: Column[]
  index: Index
  // The selected beads that are on show.
  chosen: Bead[]
  controller: ListboxController<string, true>
  onSelectAll: () => void
}): React.JSX.Element {
  const select = useWorkspace((s) => s.select)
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
    const all = columns.flatMap(({ beads }) => beads.map((bead) => bead.id))
    // One by itself may have been opened from elsewhere, so it counts before the last one pressed.
    const starts = ids.length === 1 ? ids : ids.length > 1 ? [anchor.current, ids[0]] : []
    const start = starts.find((one) => one && all.includes(one))
    const ends = [all.indexOf(start || id), all.indexOf(id)]
    anchor.current = start || id
    select(all.slice(Math.min(...ends), Math.max(...ends) + 1))
  }
  const press = (event: React.MouseEvent, id: string): void => {
    const onBox = (event.target as Element).closest('[data-tick]') !== null
    if (!event.shiftKey) anchor.current = id
    if (!event.shiftKey && !onBox) return
    // The listbox leaves this one alone, the focus too.
    event.preventDefault()
    ;(event.currentTarget as HTMLElement).focus({ preventScroll: true })
    if (event.shiftKey) extendTo(id)
    else select(ids.includes(id) ? ids.filter((one) => one !== id) : [...ids, id])
  }
  const pick = (next: string[], event: Event | undefined): void => {
    if (!(event instanceof KeyboardEvent)) return select(next)
    if (event.key.toLowerCase() === 'a') return onSelectAll()
    // The focus has moved already.
    const row = document.activeElement?.closest<HTMLElement>('[data-bead]')?.dataset.bead
    if (event.shiftKey && row) return extendTo(row)
    anchor.current = row
    select(next)
  }
  const pickOnly = (id: string): void => {
    anchor.current = id
    select([id])
  }

  return (
    <Listbox
      ref={list}
      controller={controller}
      multiple
      activation="automatic"
      loop={false}
      aria-label="Beads"
      value={ids}
      onValueChange={(next, { event }) => pick(next, event)}
      // It says nothing of a value when its own range comes to what is selected already.
      onHighlight={(id, { event }) => {
        if (id && event instanceof KeyboardEvent && event.shiftKey) extendTo(id)
      }}
      // The room for the bar is there without it, or the rows would move between the two presses of a
      // double-click that leaves one selected.
      className="@container min-h-0 flex-1 scroll-pt-9 scroll-pb-18 overflow-y-auto px-4 pb-18 outline-none"
    >
      {columns
        .filter((column) => column.beads.length > 0)
        .map((column) => (
          <Group
            key={column.status}
            column={column}
            index={index}
            chosen={chosen}
            onPress={press}
            onPickOnly={pickOnly}
          />
        ))}
    </Listbox>
  )
}

function Group({
  column,
  index,
  chosen,
  onPress,
  onPickOnly
}: {
  column: Column
  index: Index
  chosen: Bead[]
  onPress: (event: React.MouseEvent, id: string) => void
  onPickOnly: (id: string) => void
}): React.JSX.Element {
  const openBead = useWorkspace((s) => s.openBead)
  const several = chosen.length > 1
  const picked = new Set(several ? chosen : [])
  const [count, setCount] = useState(PAGE)
  const hidden = useColumns((s) => s.hidden)
  const { status, beads } = column
  return (
    // The margin takes back the room kept for its own heading when a row scrolls into view.
    <ListboxGroup aria-label={statusLabel(status)} className="mb-3 -scroll-mt-9">
      <ColumnsMenu hidden={hidden}>
        <h2 className="flex min-w-0 flex-1 items-center gap-2 font-medium">
          <StatusMark status={status} />
          {statusLabel(status)}
          <span className="font-normal text-muted tabular-nums">{beads.length}</span>
        </h2>
        {HEADINGS.filter(({ column }) => !hidden.includes(column)).map((heading) => (
          <Heading
            key={heading.column}
            {...heading}
            className={cn(heading.className, roomFor(heading.column, hidden))}
          />
        ))}
      </ColumnsMenu>
      {beads.slice(0, count).map((bead) => (
        <BeadMenu
          key={bead.id}
          beads={picked.has(bead) ? chosen : [bead]}
          onOpenChange={(open) => {
            // The menu is for this bead alone, so the others don't look as if it were for them.
            if (open && several && !picked.has(bead)) onPickOnly(bead.id)
          }}
        >
          <ListboxItem
            value={bead.id}
            label={NOTHING_TO_TYPE}
            data-bead={bead.id}
            onClick={(event) => onPress(event, bead.id)}
            onDoubleClick={({ target, metaKey, ctrlKey, shiftKey }) => {
              // Two quick presses there, or with a key held, only select.
              if (metaKey || ctrlKey || shiftKey) return
              if (!(target as Element).closest('[data-tick]')) openBead(bead.id)
            }}
            onKeyDown={(event) => {
              if (event.key !== 'Enter') return
              event.preventDefault()
              openBead(bead.id)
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
                  'flex size-4 items-center justify-center rounded-[4px] border border-muted text-transparent group-data-selected/row:border-accent group-data-selected/row:bg-accent group-data-selected/row:text-on-accent',
                  !several &&
                    'opacity-0 group-hover/row:opacity-100 group-focus-visible/row:opacity-100 group-data-selected/row:opacity-100'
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
    </ListboxGroup>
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
      <MenuContextTrigger
        // With no heading left to have the focus, it has it itself, or no key could open the menu.
        {...(hidden.length === HEADINGS.length && {
          tabIndex: 0,
          role: 'group',
          'aria-label': 'Columns',
          onKeyDown: ownKeys
        })}
        className="focus-ring sticky top-0 z-10 flex h-9 items-center rounded-[6px] bg-sunken px-3 ring-within"
      >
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
