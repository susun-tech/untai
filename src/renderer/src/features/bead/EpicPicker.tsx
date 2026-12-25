import type { Bead } from '@shared/types'
import { PencilIcon, PlusIcon } from 'lucide-react'
import { useMemo, useState, type ComponentProps } from 'react'
import { Button } from '@renderer/components/ui'
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxTrigger
} from '@renderer/components/ui-sdk/combobox'
import { NO_EPIC, parentsFor, shared, type Index } from '@renderer/features/board/model'
import { cn } from '@renderer/lib/utils'
import { useWorkspace } from '@renderer/store/workspace'

const NONE = 'none'

// Beside the link to the epic a bead is in, or alone when it is in none.
export function EpicPicker({
  bead,
  index
}: {
  bead: Bead
  index: Index
}): React.JSX.Element | null {
  const parent = bead.parent ? index.byId.get(bead.parent) : undefined
  return (
    <EpicChoices
      beads={[bead]}
      index={index}
      render={<Button />}
      aria-label={`Epic: ${(parent?.title ?? bead.parent) || 'none'}`}
      title={bead.parent ? 'Change epic' : undefined}
      className={cn(
        'h-6 text-[12px] font-normal text-muted',
        bead.parent ? 'w-6 border-0 bg-transparent px-0 hover:bg-ink/10 hover:text-ink' : 'px-2'
      )}
    >
      {bead.parent ? (
        <PencilIcon aria-hidden className="size-3.5" />
      ) : (
        <>
          <PlusIcon aria-hidden className="size-3" />
          Add to an epic
        </>
      )}
    </EpicChoices>
  )
}

// Nothing when there is no epic to put them in or take them out of. The rest of the props are the
// button's.
export function EpicChoices({
  beads,
  index,
  ...trigger
}: { beads: Bead[]; index: Index } & ComponentProps<
  typeof ComboboxTrigger
>): React.JSX.Element | null {
  const change = useWorkspace((s) => s.change)
  const epics = useMemo(() => parentsFor(beads, index), [beads, index])
  const [button, setButton] = useState<HTMLButtonElement | null>(null)
  const [query, setQuery] = useState('')
  const current = shared(beads.map((bead) => bead.parent ?? ''))
  const inEpics = beads.some((bead) => bead.parent)

  if (!inEpics && epics.length === 0) return null
  return (
    <Combobox
      autoHighlight
      container={document.body}
      // A press outside it only closes it, and leaves the beads selected.
      modal={beads.length > 1 ? 'pointer' : false}
      value={current === undefined ? null : current || NONE}
      onValueChange={(key) => {
        const value = key === NONE ? '' : key
        if (value === null || value === current) return
        const ids = beads.map((bead) => bead.id)
        void change(ids, { field: 'parent', value })
      }}
      itemToLabel={(key) => index.byId.get(key)?.title ?? NO_EPIC}
      query={query}
      onQueryChange={setQuery}
      onOpenChange={(open) => open && setQuery('')}
      onOpenChangeComplete={(open) => !open && button?.focus()}
    >
      <ComboboxTrigger ref={setButton} {...trigger} />
      <ComboboxContent anchor={button} align="start" aria-label="Epics" className="w-80">
        <ComboboxInput autoFocus aria-label="Search epics" placeholder="Find an epic…" />
        <ComboboxEmpty>No epic has that name.</ComboboxEmpty>
        <ComboboxList>
          {inEpics && (
            <ComboboxItem value={NONE} label={NO_EPIC}>
              {NO_EPIC}
            </ComboboxItem>
          )}
          {epics.map(({ id, title }) => (
            <ComboboxItem key={id} value={id} label={title}>
              <span className="truncate" title={title}>
                {title}
              </span>
              <span className="ml-auto shrink-0 pl-4 font-mono text-[11px] text-muted">{id}</span>
            </ComboboxItem>
          ))}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  )
}
