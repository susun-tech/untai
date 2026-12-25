import type { UpdateState } from '@shared/types'
import { useState, type ReactNode } from 'react'
import { Button } from '@renderer/components/ui'
import { notSaved, useUpdates } from '@renderer/store/updates'
import { APPEAR, ReleaseNotes, UpdateActions } from './UpdateBadge'
import { afterDownload } from './words'

// The start screen's corner, where nothing is under way to interrupt: may Untai check for updates,
// until that is answered, and then any version found.
export function UpdateCards(): React.JSX.Element | null {
  const state = useUpdates((s) => s.state)
  if (!state?.supported) return null
  if (state.status === 'available' && !state.dismissed)
    return (
      <Card title={`Untai ${state.version} is available`} className="w-100">
        <p className="mt-1 text-[12px] text-muted">
          You have {state.current}. {afterDownload(state)}
        </p>
        <ReleaseNotes version={state.version} />
        <UpdateActions state={state} />
      </Card>
    )
  return state.automatic === null ? <Question state={state} /> : null
}

function Question({ state }: { state: UpdateState }): React.JSX.Element {
  // Until the box is clicked here it shows what Settings has, which can change while this is up.
  const [ticked, setTicked] = useState<boolean | null>(null)
  const downloads = ticked ?? state.downloads
  return (
    <Card title="Check for updates automatically?">
      <p className="mt-1 text-[12px] text-muted">
        Untai would ask GitHub for the latest version now and then, and tell you when there is a new
        one. Nothing about your beads is sent, and nothing downloads until you say so, unless you
        tick the box. You can change this in Settings.
      </p>
      <label className="mt-2 flex items-center gap-1.5 text-[12px]">
        <input
          type="checkbox"
          className="focus-ring size-3.5 accent-accent"
          checked={downloads}
          onChange={(event) => setTicked(event.target.checked)}
        />
        Download updates automatically
      </label>
      <div className="mt-3 flex justify-end gap-2">
        {/* A no to checking leaves the box out of it. */}
        <Button onClick={() => window.api.updates.allow(false).catch(notSaved)}>No</Button>
        <Button
          variant="primary"
          onClick={() => window.api.updates.allow(true, downloads).catch(notSaved)}
        >
          Yes
        </Button>
      </div>
    </Card>
  )
}

function Card({
  title,
  className = 'w-72',
  children
}: {
  title: string
  className?: string
  children: ReactNode
}): React.JSX.Element {
  return (
    <section
      aria-label={title}
      className={`fixed right-4 bottom-4 z-10 rounded-[8px] bg-surface p-3 shadow-md ring-1 ring-line ${APPEAR} ${className}`}
    >
      <h2 className="font-semibold">{title}</h2>
      {children}
    </section>
  )
}
