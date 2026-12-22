import type { Bead } from '@shared/types'
import { PlusIcon, TagIcon } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Button } from '@renderer/components/ui'
import {
  Combobox,
  ComboboxContent,
  ComboboxCreate,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxTrigger
} from '@renderer/components/ui-sdk/combobox'
import { Chip } from '@renderer/features/board/Card'
import { labelsIn } from '@renderer/features/board/model'
import { useWorkspace } from '@renderer/store/workspace'

// Each label is saved as it is ticked, and stays open for the next.
export function LabelPicker({ bead }: { bead: Bead }): React.JSX.Element {
  const beads = useWorkspace((s) => s.beads)
  const change = useWorkspace((s) => s.change)
  const all = useMemo(() => labelsIn(beads), [beads])
  const [button, setButton] = useState<HTMLButtonElement | null>(null)
  const [query, setQuery] = useState('')
  const labels = bead.labels ?? []

  const put = (value: string, on: boolean): void => {
    if (value && labels.includes(value) !== on) void change(bead.id, { field: 'label', value, on })
  }

  return (
    <div className="mt-3 flex flex-wrap items-center gap-1.5">
      {labels.map((label) => (
        <Chip key={label}>{label}</Chip>
      ))}
      <Combobox<string, true>
        multiple
        keepQuery
        autoHighlight
        container={document.body}
        value={labels}
        onValueChange={(next, { reason }) => {
          // Backspace in an empty search, which would take off a label nobody pointed at.
          if (reason === 'remove-press') return
          for (const label of next) put(label, true)
          for (const label of labels) if (!next.includes(label)) put(label, false)
        }}
        query={query}
        onQueryChange={setQuery}
        onOpenChange={(open) => open && setQuery('')}
        onOpenChangeComplete={(open) => !open && button?.focus()}
      >
        <ComboboxTrigger
          ref={setButton}
          render={<Button />}
          aria-label={`Labels: ${labels.join(', ') || 'none'}`}
          className="h-6 px-2 text-[12px] font-normal text-muted"
        >
          <TagIcon aria-hidden className="size-3" />
          {labels.length > 0 ? 'Edit' : 'Add labels'}
        </ComboboxTrigger>
        <ComboboxContent anchor={button} align="start" aria-label="Labels" className="w-60">
          <ComboboxInput autoFocus aria-label="Search labels" placeholder="Find or add a label…" />
          {all.length === 0 && <ComboboxEmpty>Type a name to add a label.</ComboboxEmpty>}
          <ComboboxList>
            {all.map(({ value, count }) => (
              <ComboboxItem key={value} value={value} label={value}>
                <span className="truncate" title={value}>
                  {value}
                </span>
                <span
                  title={`On ${count} beads`}
                  className="ml-auto pl-4 text-[12px] text-muted tabular-nums"
                >
                  {count}
                </span>
              </ComboboxItem>
            ))}
            <ComboboxCreate
              onCreate={(name) => {
                put(name.trim(), true)
                setQuery('')
              }}
            >
              {(state) => (
                <>
                  <PlusIcon aria-hidden className="absolute left-2 size-3.5 text-muted" />
                  <span className="truncate">Add “{state.query}”</span>
                </>
              )}
            </ComboboxCreate>
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
    </div>
  )
}
