import type { ChangedBead } from '@shared/types'
import { ChevronRightIcon } from 'lucide-react'
import { useId, useMemo, useState, type ReactNode } from 'react'
import { KINDS, momentLabel, replacedLabel, reportLabel } from '@renderer/lib/labels'
import { useSyncing, type PastSync } from '@renderer/store/syncing'
import { useWorkspace } from '@renderer/store/workspace'
import { ChangeRow } from './ChangeRow'

export function SyncHistory({ project }: { project: string }): React.JSX.Element {
  const past = useSyncing((s) => s.past[project])
  if (!past?.length)
    return (
      <p className="m-auto max-w-sm text-center text-balance text-muted">
        No syncs to show yet. When you press Sync, what it brought in and sent is listed here.
      </p>
    )
  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
      <p className="px-2 pb-2 text-[12px] text-muted">
        Syncs made from Untai on this computer that changed something.
      </p>
      <ul>
        {past.map((sync, i) => (
          <Sync key={sync.at} sync={sync} startsOpen={i === 0} />
        ))}
      </ul>
    </div>
  )
}

function Sync({
  sync: { at, report },
  startsOpen
}: {
  sync: PastSync
  startsOpen: boolean
}): React.JSX.Element {
  const [open, setOpen] = useState(startsOpen)
  const id = useId()
  const { received, receivedMemories, sent, replaced } = report
  return (
    <li className="border-t border-line/60">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen(!open)}
        className="focus-ring group flex w-full cursor-pointer items-start gap-2 px-2 py-2.5 text-left ring-within hover:bg-ink/5"
      >
        <ChevronRightIcon
          aria-hidden
          className="mt-0.5 size-4 shrink-0 text-muted group-aria-expanded:rotate-90"
        />
        <span className="font-medium">{momentLabel(at)}</span>
        <span className="text-muted tabular-nums">{reportLabel(report)}</span>
      </button>
      {open && (
        <div id={id} className="flex max-w-3xl flex-col gap-4 pt-1 pb-4 pl-6">
          {replaced.length > 0 && (
            <Section title="Changed on both sides, newer change kept">
              {replaced.map((one) => (
                <li key={one.id} className="px-2 py-1">
                  {replacedLabel(one)}
                </li>
              ))}
            </Section>
          )}
          {received.length > 0 && <Beads title="Brought in" beads={received} />}
          {receivedMemories.length > 0 && (
            <Section title="Memories brought in">
              {receivedMemories.map(({ key, kind }) => (
                <li key={key} className="px-2 py-1.5">
                  <span className="block wrap-anywhere">{key}</span>
                  <span className="block text-[12px] text-muted">{KINDS[kind]}</span>
                </li>
              ))}
            </Section>
          )}
          {sent === null ? (
            <p className="px-2 text-muted">bd couldn’t say what this sync sent.</p>
          ) : (
            sent.length > 0 && <Beads title="Sent" beads={sent} />
          )}
          <p className="px-2 text-[12px] text-muted">
            bd doesn’t report the new comments, labels, parents or memories that were sent.
          </p>
        </div>
      )}
    </li>
  )
}

function Beads({ title, beads }: { title: string; beads: ChangedBead[] }): React.JSX.Element {
  const all = useWorkspace((s) => s.beads)
  const openBead = useWorkspace((s) => s.openBead)
  const here = useMemo(() => new Set(all.map((bead) => bead.id)), [all])
  return (
    <Section title={title}>
      {beads.map((bead) => (
        <li key={bead.id}>
          <ChangeRow bead={bead} onOpen={here.has(bead.id) ? () => openBead(bead.id) : undefined} />
        </li>
      ))}
    </Section>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }): React.JSX.Element {
  const id = useId()
  return (
    <section aria-labelledby={id}>
      <h2 id={id} className="px-2 pb-1 text-[12px] font-medium text-muted">
        {title}
      </h2>
      <ul>{children}</ul>
    </section>
  )
}
