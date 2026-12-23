import type { ReactNode } from 'react'
import { Button } from '@renderer/components/ui'
import { useUpdates } from '@renderer/store/updates'
import { APPEAR, ReleaseNotes, UpdateActions } from './UpdateBadge'

// The start screen's corner, where nothing is under way to interrupt: may Untai check for updates,
// until that is answered, and then any version found.
export function UpdateCards(): React.JSX.Element | null {
  const state = useUpdates((s) => s.state)
  if (!state?.supported) return null
  if (state.status === 'available' && !state.dismissed)
    return (
      <Card title={`Untai ${state.version} is available`}>
        <p className="mt-1 text-[12px] text-muted">
          You have {state.current}. Download it now, and it installs when you quit Untai.
        </p>
        <ReleaseNotes version={state.version} />
        <UpdateActions state={state} />
      </Card>
    )
  if (state.automatic !== null) return null
  return (
    <Card title="Check for updates automatically?">
      <p className="mt-1 text-[12px] text-muted">
        Untai would ask GitHub for the latest version now and then, and tell you when there is a new
        one. Nothing downloads until you say so, and nothing about your beads is sent. You can
        change this in the menu.
      </p>
      <div className="mt-3 flex justify-end gap-2">
        <Button onClick={() => void window.api.updates.allow(false)}>No</Button>
        <Button variant="primary" onClick={() => void window.api.updates.allow(true)}>
          Yes
        </Button>
      </div>
    </Card>
  )
}

function Card({ title, children }: { title: string; children: ReactNode }): React.JSX.Element {
  return (
    <section
      aria-label={title}
      className={`fixed right-4 bottom-4 z-10 w-72 rounded-[8px] bg-surface p-3 shadow-md ring-1 ring-line ${APPEAR}`}
    >
      <h2 className="font-semibold">{title}</h2>
      {children}
    </section>
  )
}
