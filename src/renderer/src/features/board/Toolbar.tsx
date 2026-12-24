import type { Bead } from '@shared/types'
import { Toggle, ToggleGroup } from '@ui-sdk/react/toggle'
import {
  ArrowUpDownIcon,
  CalendarIcon,
  CheckIcon,
  OctagonMinusIcon,
  ShapesIcon,
  SignalHighIcon,
  SlidersHorizontalIcon,
  TagIcon,
  UserIcon,
  XIcon,
  type LucideIcon
} from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { StatusMark } from '@renderer/components/marks'
import { Button, INPUT } from '@renderer/components/ui'
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxGroup,
  ComboboxGroupLabel,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxTrigger
} from '@renderer/components/ui-sdk/combobox'
import {
  Menu,
  MenuContent,
  MenuGroupLabel,
  MenuRadioGroup,
  MenuRadioItem,
  MenuTrigger
} from '@renderer/components/ui-sdk/menu'
import { PRIORITIES, statusLabel } from '@renderer/lib/labels'
import { cn } from '@renderer/lib/utils'
import { useSorting } from '@renderer/store/sorting'
import { useWorkspace } from '@renderer/store/workspace'
import {
  BEAD_SORTS,
  FILTER_FIELDS,
  NONE,
  NO_FILTERS,
  choicesOf,
  isFiltering,
  isOverdue,
  isWaiting,
  statusesIn,
  type BeadSort,
  type FilterField,
  type Filters,
  type Index
} from './model'

const OVERDUE = 'overdue'
const KINDS = [...FILTER_FIELDS, OVERDUE] as const
type Kind = (typeof KINDS)[number]

const KIND: Record<Kind, { label: string; icon: LucideIcon }> = {
  priority: { label: 'Priority', icon: SignalHighIcon },
  type: { label: 'Type', icon: ShapesIcon },
  label: { label: 'Label', icon: TagIcon },
  assignee: { label: 'Assignee', icon: UserIcon },
  overdue: { label: 'Due date', icon: CalendarIcon }
}

const SORTS: Record<BeadSort, string> = {
  priority: 'Priority',
  updated: 'Recently updated',
  stalest: 'Least recently updated',
  newest: 'Newest',
  oldest: 'Oldest',
  due: 'Due date',
  title: 'Title',
  author: 'Author, A to Z',
  'author-z': 'Author, Z to A',
  assignee: 'Assignee, A to Z',
  'assignee-z': 'Assignee, Z to A'
}

function nameOf(field: FilterField, value: string): string {
  if (field === 'priority') return PRIORITIES[Number(value)]?.label ?? `P${value}`
  if (field === 'type') return statusLabel(value)
  if (value === NONE) return field === 'label' ? 'No label' : 'Unassigned'
  return value
}

// `beads` is what the layout lists before any filter, and `shown` how many of them are left.
// `withEpics` has the top-level epics as well, which filtering by type can bring in.
export function Toolbar({
  beads,
  withEpics,
  index,
  shown
}: {
  beads: Bead[]
  withEpics: Bead[]
  index: Index
  shown: number
}): React.JSX.Element {
  const query = useWorkspace((s) => s.query)
  const filters = useWorkspace((s) => s.filters)
  const { setQuery, setFilters } = useWorkspace.getState()
  const sort = useSorting((s) => s.beads)
  const setSort = useSorting((s) => s.setBeadSort)
  const filtering = isFiltering(filters)

  return (
    <div className="@container flex shrink-0 flex-col gap-2 px-4 pb-3">
      <StatusFilter beads={beads} index={index} />
      <div className="flex flex-wrap items-center gap-2">
        <TextFilter />
        <FilterPicker beads={beads} withEpics={withEpics} />
        <Menu>
          <MenuTrigger render={<Button />}>
            <ArrowUpDownIcon className="size-3.5 text-muted" />
            <span>
              <span className="font-normal text-muted">Sort:</span> {SORTS[sort]}
            </span>
          </MenuTrigger>
          <MenuContent align="start">
            <MenuRadioGroup
              value={sort}
              onValueChange={(value) => {
                const next = BEAD_SORTS.find((s) => s === value)
                if (next) setSort(next)
              }}
            >
              <MenuGroupLabel>Sort beads by</MenuGroupLabel>
              {BEAD_SORTS.map((value) => (
                <MenuRadioItem key={value} value={value} closeOnSelect>
                  {SORTS[value]}
                </MenuRadioItem>
              ))}
            </MenuRadioGroup>
          </MenuContent>
        </Menu>

        {FILTER_FIELDS.filter((field) => filters[field].length > 0).map((field) => (
          <Chosen
            key={field}
            icon={KIND[field].icon}
            label={KIND[field].label}
            onRemove={() => setFilters({ ...filters, [field]: [] })}
          >
            {filters[field].map((value) => nameOf(field, value)).join(', ')}
          </Chosen>
        ))}
        {filters.overdue && (
          <Chosen
            icon={CalendarIcon}
            label="Overdue"
            onRemove={() => setFilters({ ...filters, overdue: false })}
          >
            Overdue
          </Chosen>
        )}
        {(filtering || query.trim() !== '') && (
          <>
            <button
              type="button"
              onClick={() => {
                setQuery('')
                setFilters(NO_FILTERS)
              }}
              className="focus-ring h-7 cursor-pointer rounded-[6px] px-1.5 text-muted hover:text-ink"
            >
              Clear
            </button>
            <span role="status" className="ml-auto text-[12px] text-muted tabular-nums">
              {shown} of {beads.length} shown
            </span>
          </>
        )}
      </div>
    </div>
  )
}

const TOGGLE =
  'focus-ring flex h-7 cursor-pointer items-center gap-1.5 rounded-[6px] border border-line bg-surface px-2.5 whitespace-nowrap hover:bg-sunken data-pressed:border-accent data-pressed:bg-accent/12'

// The statuses in use and what waits on another bead, always in sight.
function StatusFilter({ beads, index }: { beads: Bead[]; index: Index }): React.JSX.Element | null {
  const filters = useWorkspace((s) => s.filters)
  const setFilters = useWorkspace((s) => s.setFilters)
  const statuses = statusesIn(beads, filters.status)
  const waiting = beads.filter((bead) => isWaiting(bead, index.byId)).length
  if (statuses.length === 0 && !filters.waiting) return null
  return (
    <div className="flex flex-wrap gap-1.5">
      <ToggleGroup
        multiple
        aria-label="Status"
        value={filters.status}
        onValueChange={(status) => setFilters({ ...filters, status })}
        className="contents"
      >
        {statuses.map(({ value, count }) => (
          <Toggle key={value} value={value} className={TOGGLE}>
            {filters.status.includes(value) ? (
              <CheckIcon aria-hidden className="size-3.5 shrink-0" />
            ) : (
              <span aria-hidden className="flex">
                <StatusMark status={value} />
              </span>
            )}
            {statusLabel(value)}
            <span className="text-[12px] text-muted tabular-nums">{count}</span>
          </Toggle>
        ))}
      </ToggleGroup>
      {(waiting > 0 || filters.waiting) && (
        <Toggle
          pressed={filters.waiting}
          onPressedChange={(on) => setFilters({ ...filters, waiting: on })}
          title="Waiting on another bead"
          className={cn(TOGGLE, '@3xl:ml-2.5')}
        >
          {filters.waiting ? (
            <CheckIcon aria-hidden className="size-3.5 shrink-0" />
          ) : (
            <OctagonMinusIcon aria-hidden className="size-3.5 shrink-0 text-danger" />
          )}
          Waiting
          <span className="text-[12px] text-muted tabular-nums">{waiting}</span>
        </Toggle>
      )}
    </div>
  )
}

const keyOf = (field: FilterField, value: string): string => `${field}:${value}`

const keysOf = (filters: Filters): string[] => [
  ...(filters.overdue ? [OVERDUE] : []),
  ...FILTER_FIELDS.flatMap((field) => filters[field].map((value) => keyOf(field, value)))
]

function filtersOf(keys: string[]): Pick<Filters, Kind> {
  const valuesOf = (field: FilterField): string[] =>
    keys.filter((key) => key.startsWith(keyOf(field, ''))).map((key) => key.slice(field.length + 1))
  return {
    priority: valuesOf('priority'),
    type: valuesOf('type'),
    label: valuesOf('label'),
    assignee: valuesOf('assignee'),
    overdue: keys.includes(OVERDUE)
  }
}

// One kind at a time, until a search looks through all of them.
function FilterPicker({
  beads,
  withEpics
}: {
  beads: Bead[]
  withEpics: Bead[]
}): React.JSX.Element {
  const filters = useWorkspace((s) => s.filters)
  const setFilters = useWorkspace((s) => s.setFilters)
  const [button, setButton] = useState<HTMLButtonElement | null>(null)
  const [query, setQuery] = useState('')
  const [kind, setKind] = useState<Kind>('priority')
  const searching = query.trim() !== ''

  const step = (by: -1 | 1): void =>
    setKind(KINDS[(KINDS.indexOf(kind) + by + KINDS.length) % KINDS.length])

  return (
    <Combobox<string, true>
      multiple
      keepQuery
      autoHighlight
      container={document.body}
      value={keysOf(filters)}
      onValueChange={(keys, { reason }) => {
        // Backspace in an empty search, which would drop a filter that may be scrolled out of sight.
        if (reason !== 'remove-press') setFilters({ ...filters, ...filtersOf(keys) })
      }}
      query={query}
      onQueryChange={setQuery}
      onOpenChange={(open) => open && setQuery('')}
      onOpenChangeComplete={(open) => !open && button?.focus()}
    >
      <ComboboxTrigger ref={setButton} render={<Button />}>
        <SlidersHorizontalIcon className="size-3.5 text-muted" />
        Filter
      </ComboboxTrigger>
      <ComboboxContent anchor={button} align="start" aria-label="Filters" className="w-96">
        <ComboboxInput
          autoFocus
          aria-label="Search filters"
          aria-description="With nothing typed, the left and right arrows change the kind of filter."
          placeholder="Search all filters…"
          onKeyDown={({ key, altKey, ctrlKey, metaKey, shiftKey }) => {
            if (query !== '' || altKey || ctrlKey || metaKey || shiftKey) return
            if (key === 'ArrowLeft') step(-1)
            if (key === 'ArrowRight') step(1)
          }}
        />
        <div className="flex h-60 min-h-0">
          {!searching && (
            <div
              role="group"
              aria-label="Kind of filter"
              className="flex w-36 shrink-0 flex-col gap-0.5 border-r border-line p-1"
            >
              {KINDS.map((value) => {
                const { label, icon: Icon } = KIND[value]
                const chosen = value === OVERDUE ? Number(filters.overdue) : filters[value].length
                return (
                  <button
                    key={value}
                    type="button"
                    tabIndex={-1}
                    aria-pressed={value === kind}
                    // The search keeps the focus: the menu closes without it.
                    onPointerDown={(event) => event.preventDefault()}
                    onClick={() => setKind(value)}
                    className="flex h-7 shrink-0 items-center gap-2 rounded-[4px] px-2 text-left text-[13px] outline-hidden select-none hover:bg-ink/5 aria-pressed:bg-ink/10"
                  >
                    <Icon aria-hidden className="size-3.5 shrink-0 text-muted" />
                    {label}
                    {chosen > 0 && (
                      <span
                        title={`${chosen} chosen`}
                        className="ml-auto min-w-4 rounded-full bg-accent/20 px-1 text-center text-[11px] tabular-nums"
                      >
                        {chosen}
                      </span>
                    )}
                  </button>
                )
              })}
            </div>
          )}
          <div className="flex min-w-0 flex-1 flex-col">
            <ComboboxEmpty>Nothing to filter by.</ComboboxEmpty>
            <ComboboxList>
              {KINDS.filter((value) => searching || value === kind).map((value) => (
                <ComboboxGroup key={value}>
                  <ComboboxGroupLabel className={cn(!searching && 'sr-only')}>
                    {KIND[value].label}
                  </ComboboxGroupLabel>
                  {value === OVERDUE ? (
                    <ComboboxItem value={OVERDUE} label="Overdue" keywords={[KIND[value].label]}>
                      Overdue
                      <Count>{beads.filter((bead) => isOverdue(bead)).length}</Count>
                    </ComboboxItem>
                  ) : (
                    choicesOf(value === 'type' ? withEpics : beads, value, filters[value]).map(
                      ({ value: choice, count }) => {
                        const name = nameOf(value, choice)
                        return (
                          <ComboboxItem
                            key={choice}
                            value={keyOf(value, choice)}
                            label={name}
                            keywords={[KIND[value].label]}
                          >
                            <span className="truncate" title={name}>
                              {name}
                            </span>
                            <Count>{count}</Count>
                          </ComboboxItem>
                        )
                      }
                    )
                  )}
                </ComboboxGroup>
              ))}
            </ComboboxList>
          </div>
        </div>
      </ComboboxContent>
    </Combobox>
  )
}

export function TextFilter(): React.JSX.Element {
  const query = useWorkspace((s) => s.query)
  const setQuery = useWorkspace((s) => s.setQuery)
  return (
    <input
      type="search"
      aria-label="Filter by text"
      placeholder="Filter by text…"
      value={query}
      onChange={(event) => setQuery(event.target.value)}
      className={cn(INPUT, 'h-7 w-48')}
    />
  )
}

function Count({ children }: { children: number }): React.JSX.Element {
  return <span className="ml-auto pl-4 text-[12px] text-muted tabular-nums">{children}</span>
}

function Chosen({
  icon: Icon,
  label,
  onRemove,
  children
}: {
  icon: LucideIcon
  label: string
  onRemove: () => void
  children: ReactNode
}): React.JSX.Element {
  return (
    <span className="flex h-7 max-w-64 min-w-0 items-center gap-1.5 rounded-[6px] bg-accent/12 pl-2">
      <Icon aria-label={label} className="size-3.5 shrink-0 text-muted" />
      <span className="truncate">{children}</span>
      <button
        type="button"
        aria-label={`Remove the ${label.toLowerCase()} filter`}
        onClick={onRemove}
        className="focus-ring flex h-full w-6 shrink-0 cursor-pointer items-center justify-center rounded-[6px] text-muted ring-within hover:text-ink"
      >
        <XIcon className="size-3.5" />
      </button>
    </span>
  )
}
