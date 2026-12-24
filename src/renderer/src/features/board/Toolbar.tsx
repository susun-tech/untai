import type { Bead } from '@shared/types'
import {
  ArrowUpDownIcon,
  CalendarIcon,
  ShapesIcon,
  SignalHighIcon,
  SlidersHorizontalIcon,
  TagIcon,
  UserIcon,
  XIcon,
  type LucideIcon
} from 'lucide-react'
import { useState, type ReactNode } from 'react'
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
  type BeadSort,
  type FilterField,
  type Filters
} from './model'

const FIELDS: Record<FilterField, { label: string; icon: LucideIcon }> = {
  priority: { label: 'Priority', icon: SignalHighIcon },
  type: { label: 'Type', icon: ShapesIcon },
  label: { label: 'Label', icon: TagIcon },
  assignee: { label: 'Assignee', icon: UserIcon }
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
  shown
}: {
  beads: Bead[]
  withEpics: Bead[]
  shown: number
}): React.JSX.Element {
  const query = useWorkspace((s) => s.query)
  const filters = useWorkspace((s) => s.filters)
  const { setQuery, setFilters } = useWorkspace.getState()
  const sort = useSorting((s) => s.beads)
  const setSort = useSorting((s) => s.setBeadSort)
  const filtering = isFiltering(filters)

  return (
    <div className="flex shrink-0 flex-wrap items-center gap-2 px-4 pb-3">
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
          icon={FIELDS[field].icon}
          label={FIELDS[field].label}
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
  )
}

const OVERDUE = 'overdue'
const keyOf = (field: FilterField, value: string): string => `${field}:${value}`

const keysOf = (filters: Filters): string[] => [
  ...(filters.overdue ? [OVERDUE] : []),
  ...FILTER_FIELDS.flatMap((field) => filters[field].map((value) => keyOf(field, value)))
]

function filtersOf(keys: string[]): Filters {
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

// Every value of every field in one list, so a search finds a label or a person without first
// saying which it is.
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
  return (
    <Combobox<string, true>
      multiple
      keepQuery
      autoHighlight
      container={document.body}
      value={keysOf(filters)}
      onValueChange={(keys, { reason }) => {
        // Backspace in an empty search, which would drop a filter that may be scrolled out of sight.
        if (reason !== 'remove-press') setFilters(filtersOf(keys))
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
      <ComboboxContent anchor={button} align="start" aria-label="Filters">
        <ComboboxInput autoFocus aria-label="Search filters" placeholder="Search filters…" />
        <ComboboxEmpty>Nothing to filter by.</ComboboxEmpty>
        <ComboboxList>
          <ComboboxItem value={OVERDUE} label="Overdue" keywords={['due date']}>
            Overdue
            <Count>{beads.filter((bead) => isOverdue(bead)).length}</Count>
          </ComboboxItem>
          {FILTER_FIELDS.map((field) => (
            <ComboboxGroup key={field}>
              <ComboboxGroupLabel>{FIELDS[field].label}</ComboboxGroupLabel>
              {choicesOf(field === 'type' ? withEpics : beads, field, filters[field]).map(
                ({ value, count }) => {
                  const name = nameOf(field, value)
                  return (
                    <ComboboxItem
                      key={value}
                      value={keyOf(field, value)}
                      label={name}
                      keywords={[FIELDS[field].label]}
                    >
                      <span className="truncate" title={name}>
                        {name}
                      </span>
                      <Count>{count}</Count>
                    </ComboboxItem>
                  )
                }
              )}
            </ComboboxGroup>
          ))}
        </ComboboxList>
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
