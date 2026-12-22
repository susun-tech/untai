import { ChevronDownIcon } from 'lucide-react'
import { useMemo, useState } from 'react'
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
import { peopleIn } from '@renderer/features/board/model'
import { useIdentity } from '@renderer/store/identity'
import { useWorkspace } from '@renderer/store/workspace'

// Whose beads Mine shows. bd has only names, so the one it goes by here can be spelled another way
// than on the beads.
export function WhoPicker({ project, name }: { project: string; name: string }): React.JSX.Element {
  const beads = useWorkspace((s) => s.beads)
  const setName = useIdentity((s) => s.setName)
  const people = useMemo(() => {
    const known = peopleIn(beads)
    return !name || known.some(({ value }) => value === name)
      ? known
      : [{ value: name, count: 0 }, ...known]
  }, [beads, name])
  const [button, setButton] = useState<HTMLButtonElement | null>(null)
  const [query, setQuery] = useState('')

  return (
    <Combobox
      autoHighlight
      container={document.body}
      value={name || null}
      onValueChange={(next) => next && setName(project, next)}
      query={query}
      onQueryChange={setQuery}
      onOpenChange={(open) => open && setQuery('')}
      onOpenChangeComplete={(open) => !open && button?.focus()}
    >
      <ComboboxTrigger
        ref={setButton}
        render={<Button />}
        aria-label={`Your name here: ${name || 'not set'}`}
        title="Whose beads are shown"
        className="h-6 max-w-36 gap-1 px-2 text-[12px] font-normal app-no-drag"
      >
        <span className="truncate">{name || 'Pick your name'}</span>
        <ChevronDownIcon aria-hidden className="size-3.5 shrink-0 text-muted" />
      </ComboboxTrigger>
      <ComboboxContent anchor={button} align="start" aria-label="People" className="w-60">
        <ComboboxInput autoFocus aria-label="Search people" placeholder="Which one is you?" />
        <ComboboxEmpty>Nobody has that name here.</ComboboxEmpty>
        <ComboboxList>
          {people.map(({ value, count }) => (
            <ComboboxItem key={value} value={value} label={value}>
              <span className="truncate" title={value}>
                {value}
              </span>
              <span
                title={`Has ${count} beads`}
                className="ml-auto pl-4 text-[12px] text-muted tabular-nums"
              >
                {count}
              </span>
            </ComboboxItem>
          ))}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  )
}
