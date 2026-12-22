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
import type { ReactNode } from 'react'
import { Button, INPUT } from '@renderer/components/ui'
import {
  Menu,
  MenuCheckboxItem,
  MenuContent,
  MenuGroupLabel,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuSub,
  MenuSubContent,
  MenuSubTrigger,
  MenuTrigger
} from '@renderer/components/ui-sdk/menu'
import { PRIORITIES, TYPES } from '@renderer/lib/labels'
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
  type FilterField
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
  newest: 'Newest',
  oldest: 'Oldest',
  due: 'Due date',
  title: 'Title'
}

function nameOf(field: FilterField, value: string): string {
  if (field === 'priority') return PRIORITIES[Number(value)]?.label ?? `P${value}`
  if (field === 'type') return TYPES.find((type) => type.value === value)?.label ?? value
  if (value === NONE) return field === 'label' ? 'No label' : 'Unassigned'
  return value
}

// `beads` is the whole view, before any filter, and `shown` how many of them are left.
export function Toolbar({ beads, shown }: { beads: Bead[]; shown: number }): React.JSX.Element {
  const query = useWorkspace((s) => s.query)
  const filters = useWorkspace((s) => s.filters)
  const { setQuery, setFilters } = useWorkspace.getState()
  const sort = useSorting((s) => s.beads)
  const setSort = useSorting((s) => s.setBeadSort)
  const filtering = isFiltering(filters)
  const late = beads.filter((bead) => isOverdue(bead)).length

  return (
    <div className="flex shrink-0 flex-wrap items-center gap-2 px-4 pb-3">
      <TextFilter />
      <Menu>
        <MenuTrigger render={<Button />}>
          <SlidersHorizontalIcon className="size-3.5 text-muted" />
          Filter
        </MenuTrigger>
        <MenuContent align="start">
          {FILTER_FIELDS.map((field) => {
            const { label, icon: Icon } = FIELDS[field]
            const chosen = filters[field]
            return (
              <MenuSub key={field}>
                <MenuSubTrigger>
                  <Icon />
                  {label}
                </MenuSubTrigger>
                <MenuSubContent className="max-w-80">
                  {choicesOf(beads, field, chosen).map(({ value, count }) => (
                    <MenuCheckboxItem
                      key={value}
                      value={`${field}:${value}`}
                      checked={chosen.includes(value)}
                      onCheckedChange={(on) =>
                        setFilters({
                          ...filters,
                          [field]: on ? [...chosen, value] : chosen.filter((v) => v !== value)
                        })
                      }
                    >
                      <span className="truncate">{nameOf(field, value)}</span>
                      <Count>{count}</Count>
                    </MenuCheckboxItem>
                  ))}
                </MenuSubContent>
              </MenuSub>
            )
          })}
          <MenuSeparator />
          <MenuCheckboxItem
            value="overdue"
            checked={filters.overdue}
            onCheckedChange={(overdue) => setFilters({ ...filters, overdue })}
          >
            Overdue
            <Count>{late}</Count>
          </MenuCheckboxItem>
        </MenuContent>
      </Menu>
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
