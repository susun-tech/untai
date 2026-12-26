import type { Bead } from '@shared/types'
import { ChevronDownIcon, UserIcon, UserPlusIcon } from 'lucide-react'
import { useMemo, useState, type ComponentProps } from 'react'
import {
  Combobox,
  ComboboxContent,
  ComboboxCreate,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxTrigger
} from '@renderer/components/ui-sdk/combobox'
import { MenuRadioGroup, MenuRadioItem } from '@renderer/components/ui-sdk/menu'
import { peopleIn, shared, type Choice } from '@renderer/features/board/model'
import { cn } from '@renderer/lib/utils'
import { useMe } from '@renderer/store/identity'
import { useWorkspace } from '@renderer/store/workspace'

const NOBODY = 'nobody'
const keyOf = (name: string | undefined): string => (name ? `person:${name}` : NOBODY)
const nameOf = (key: string): string => (key === NOBODY ? '' : key.slice('person:'.length))

// Oneself first.
function usePeople(): Choice[] {
  const beads = useWorkspace((s) => s.beads)
  const me = useMe()
  return useMemo(() => {
    const all = peopleIn(beads)
    const mine = me ? [all.find(({ value }) => value === me) ?? { value: me, count: 0 }] : []
    return [...mine, ...all.filter(({ value }) => value !== me)]
  }, [beads, me])
}

export function AssigneePicker({ bead }: { bead: Bead }): React.JSX.Element {
  return (
    <AssigneeChoices
      beads={[bead]}
      aria-label={`Assignee: ${bead.assignee || 'Unassigned'}`}
      className="focus-ring flex min-h-7 max-w-56 finding:max-w-full cursor-default items-center gap-1.5 rounded-[5px] border border-line bg-surface pr-1.5 pl-2 text-[13px] whitespace-nowrap select-none"
    >
      <UserIcon className="size-3.5 shrink-0 text-muted" />
      <span className={cn('truncate-in-bead text-left', !bead.assignee && 'text-muted')}>
        {bead.assignee || 'Unassigned'}
      </span>
      <ChevronDownIcon className="size-4 shrink-0 text-muted" />
    </AssigneeChoices>
  )
}

// The rest of the props are the button's.
export function AssigneeChoices({
  beads: chosen,
  modal = false,
  ...trigger
}: { beads: Bead[]; modal?: 'pointer' | false } & ComponentProps<
  typeof ComboboxTrigger
>): React.JSX.Element {
  const change = useWorkspace((s) => s.change)
  const me = useMe()
  const people = usePeople()
  const current = shared(chosen.map((bead) => bead.assignee ?? ''))
  const [button, setButton] = useState<HTMLButtonElement | null>(null)
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)

  const assign = (name: string): void => {
    if (name === current) return
    const ids = chosen.map((bead) => bead.id)
    void change(ids, { field: 'assignee', value: name })
  }

  return (
    <Combobox
      autoHighlight
      container={document.body}
      modal={modal}
      value={current === undefined ? null : keyOf(current)}
      onValueChange={(key) => key && assign(nameOf(key))}
      itemToLabel={(key) => nameOf(key) || 'Unassigned'}
      query={query}
      onQueryChange={setQuery}
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (next) setQuery('')
      }}
      onOpenChangeComplete={(shown) => !shown && button?.focus()}
    >
      <ComboboxTrigger ref={setButton} {...trigger} />
      <ComboboxContent anchor={button} align="start" aria-label="People" className="w-60">
        <ComboboxInput autoFocus aria-label="Search people" placeholder="Assign to…" />
        <ComboboxList>
          <ComboboxItem value={NOBODY} label="Unassigned">
            Unassigned
          </ComboboxItem>
          {people.map(({ value, count }) => (
            <ComboboxItem key={value} value={keyOf(value)} label={value}>
              <span className="truncate" title={value}>
                {value}
              </span>
              {value === me && <span className="ml-1.5 shrink-0 text-muted">you</span>}
              <span
                title={`Has ${count} beads`}
                className="ml-auto pl-4 text-[12px] text-muted tabular-nums"
              >
                {count}
              </span>
            </ComboboxItem>
          ))}
          <ComboboxCreate
            onCreate={(name) => {
              assign(name.trim())
              setOpen(false)
            }}
          >
            {(state) => (
              <>
                <UserPlusIcon aria-hidden className="absolute left-2 size-3.5 text-muted" />
                <span className="truncate">Assign to “{state.query}”</span>
              </>
            )}
          </ComboboxCreate>
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  )
}

// The same people as a menu, which has no room for typing: a new name goes in the picker.
export function AssigneeItems({ beads }: { beads: Bead[] }): React.JSX.Element {
  const change = useWorkspace((s) => s.change)
  const me = useMe()
  const people = usePeople()
  const current = shared(beads.map((bead) => bead.assignee ?? ''))
  return (
    <MenuRadioGroup
      value={current === undefined ? null : keyOf(current)}
      onValueChange={(key) => {
        const ids = beads.map((bead) => bead.id)
        void change(ids, { field: 'assignee', value: nameOf(key) })
      }}
    >
      <MenuRadioItem closeOnSelect value={NOBODY}>
        Unassigned
      </MenuRadioItem>
      {people.map(({ value }) => (
        <MenuRadioItem closeOnSelect key={value} value={keyOf(value)} label={value}>
          <span className="truncate" title={value}>
            {value}
          </span>
          {value === me && <span className="shrink-0 text-muted">you</span>}
        </MenuRadioItem>
      ))}
    </MenuRadioGroup>
  )
}
