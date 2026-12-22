import type { Project, Unsent, UnsentBead } from '@shared/types'
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from '@ui-sdk/react/popover'
import { CloudSyncIcon, FileDiffIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button, IconButton } from '@renderer/components/ui'
import { agoLabel, fieldChangeLabel } from '@renderer/lib/labels'
import { cn } from '@renderer/lib/utils'
import { useSyncing } from '@renderer/store/syncing'
import { useWorkspace } from '@renderer/store/workspace'

export function SyncButton({ project }: { project: Project }): React.JSX.Element {
  const running = useSyncing((s) => s.running.includes(project.path))
  const last = useSyncing((s) => s.last[project.path])
  const sync = useSyncing((s) => s.sync)
  return (
    <IconButton
      label={running ? 'Syncing…' : 'Sync'}
      hint={running ? undefined : last ? `Last from here ${agoLabel(last)}` : 'Pull, then push'}
      aria-disabled={running}
      onClick={() => void sync(project)}
    >
      <CloudSyncIcon className={cn(running && 'animate-pulse text-accent')} />
    </IconButton>
  )
}

export function UnsentChanges({ project }: { project: Project }): React.JSX.Element {
  const [open, setOpen] = useState(false)
  return (
    <Popover open={open} onOpenChange={setOpen} container={document.body}>
      <PopoverTrigger
        render={
          <IconButton label="Unsent changes">
            <FileDiffIcon />
          </IconButton>
        }
      />
      <PopoverContent
        align="end"
        sideOffset={4}
        // Not on Sync now, which a stray Enter would press.
        initialFocus="[data-autofocus]"
        className="w-96 rounded-[8px] border-0 bg-surface text-ink shadow-md ring-1 ring-line outline-none app-no-drag"
      >
        <Changes project={project} onClose={() => setOpen(false)} />
      </PopoverContent>
    </Popover>
  )
}

function Changes({
  project,
  onClose
}: {
  project: Project
  onClose: () => void
}): React.JSX.Element {
  // Goes up once a write or a sync has been read back.
  const revision = useWorkspace((s) => s.revision)
  const select = useWorkspace((s) => s.select)
  const sync = useSyncing((s) => s.sync)
  const [unsent, setUnsent] = useState<Unsent | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let current = true
    window.api.beads.unsent(project.path).then(
      (found) => {
        if (!current) return
        setUnsent(found)
        setError(null)
      },
      (reason: unknown) =>
        current && setError(reason instanceof Error ? reason.message : String(reason))
    )
    return () => {
      current = false
    }
  }, [project.path, revision])

  const beads = unsent?.status === 'compared' ? unsent.beads : []
  return (
    <div className="flex max-h-[min(28rem,var(--available-height))] flex-col">
      <div className="flex items-center gap-2 px-3 pt-3 pb-2">
        <PopoverTitle data-autofocus tabIndex={-1} className="font-medium outline-none">
          Unsent changes
        </PopoverTitle>
        {beads.length > 0 && <span className="text-muted tabular-nums">{beads.length}</span>}
      </div>
      {error ? (
        <p role="alert" className="px-3 pb-2 wrap-anywhere text-danger">
          {error}
        </p>
      ) : beads.length > 0 ? (
        <ul className="min-h-0 overflow-y-auto px-1">
          {beads.map((bead) => (
            <li key={bead.id}>
              <Change
                bead={bead}
                onOpen={() => {
                  select(bead.id)
                  onClose()
                }}
              />
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-3 pb-2 text-muted">
          {!unsent
            ? 'Comparing with the last sync…'
            : unsent.status === 'no-remote'
              ? 'This project’s beads are only on this computer. It has no remote to send them to.'
              : unsent.status === 'never'
                ? 'This project has never been synced, so none of its beads have been sent.'
                : 'No bead was added, edited or deleted since the last sync.'}
        </p>
      )}
      <div className="mt-1 flex items-center gap-3 border-t border-line p-3">
        <p className="flex-1 text-[12px] text-muted">
          bd doesn’t report new comments, labels or parents here. Sync sends them too.
        </p>
        <Button
          disabled={unsent?.status === 'no-remote'}
          onClick={() => {
            onClose()
            void sync(project)
          }}
        >
          Sync now
        </Button>
      </div>
    </div>
  )
}

const KINDS = { added: 'New', removed: 'Deleted', modified: 'Edited' }

function Change({ bead, onOpen }: { bead: UnsentBead; onOpen: () => void }): React.JSX.Element {
  const { id, title, kind, changes } = bead
  const text = (
    <>
      <span className="flex gap-2">
        <span className="truncate" title={title}>
          {title}
        </span>
        <span className="ml-auto shrink-0 font-mono text-[11px] leading-5 text-muted">{id}</span>
      </span>
      {(changes.length > 0 ? changes.map(fieldChangeLabel) : [KINDS[kind]]).map((line) => (
        <span key={line} className="block text-[12px] wrap-anywhere text-muted">
          {line}
        </span>
      ))}
    </>
  )
  return kind === 'removed' ? (
    <div className="px-2 py-1.5">{text}</div>
  ) : (
    <button
      type="button"
      onClick={onOpen}
      className="focus-ring block w-full cursor-pointer rounded-[6px] px-2 py-1.5 text-left ring-within hover:bg-ink/5"
    >
      {text}
    </button>
  )
}
