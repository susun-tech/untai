import type { Bead } from '@shared/types'
import { SearchIcon } from 'lucide-react'
import { useMemo, useState } from 'react'
import { StatusMark } from '@renderer/components/marks'
import {
  Command,
  CommandInput,
  CommandItem,
  CommandList
} from '@renderer/components/ui-sdk/command'
import { Dialog, DialogContent, DialogTitle } from '@renderer/components/ui-sdk/dialog'
import { CLOSED, matches } from '@renderer/features/board/model'
import { useWorkspace } from '@renderer/store/workspace'

const MOST = 50

export function Palette({
  open,
  onClose
}: {
  open: boolean
  onClose: () => void
}): React.JSX.Element {
  return (
    <Dialog open={open} onOpenChange={(shown) => !shown && onClose()}>
      {open && <Content onClose={onClose} />}
    </Dialog>
  )
}

const closedLast = (a: Bead, b: Bead): number =>
  Number(a.status === CLOSED) - Number(b.status === CLOSED) ||
  b.updated_at.localeCompare(a.updated_at)

function Content({ onClose }: { onClose: () => void }): React.JSX.Element {
  const beads = useWorkspace((s) => s.beads)
  const openBead = useWorkspace((s) => s.openBead)
  const [query, setQuery] = useState('')
  const [picked, setPicked] = useState<string | null>(null)
  const sorted = useMemo(() => beads.toSorted(closedLast), [beads])
  const found = useMemo(
    () => sorted.filter((bead) => matches(bead, query.trim())).slice(0, MOST),
    [sorted, query]
  )
  // Enter opens the first until an arrow key or the pointer picks another.
  const value = found.some((bead) => bead.id === picked) ? picked : (found[0]?.id ?? null)

  return (
    <DialogContent className="top-[12vh] w-[min(600px,calc(100vw-48px))] translate-y-0 overflow-hidden">
      <DialogTitle className="sr-only">Find a bead</DialogTitle>
      <Command
        filter={false}
        query={query}
        onQueryChange={(text) => {
          setQuery(text)
          setPicked(null)
        }}
        value={value}
        onValueChange={setPicked}
        onAction={(id) => {
          onClose()
          openBead(id)
        }}
      >
        <div className="flex h-11 items-center gap-2 border-b border-line px-3 text-muted">
          <SearchIcon className="size-4" />
          <CommandInput
            autoFocus
            aria-label="Find a bead"
            placeholder="Find a bead by title, id, label or assignee…"
          />
        </div>
        {found.length === 0 && (
          <p role="status" className="px-3 py-6 text-center text-muted">
            Nothing matches.
          </p>
        )}
        <CommandList>
          {found.map((bead) => (
            <CommandItem key={bead.id} value={bead.id}>
              <StatusMark status={bead.status} />
              <span className="min-w-0 flex-1 truncate">{bead.title}</span>
              <span className="shrink-0 font-mono text-[11px] text-muted">{bead.id}</span>
            </CommandItem>
          ))}
        </CommandList>
      </Command>
    </DialogContent>
  )
}
