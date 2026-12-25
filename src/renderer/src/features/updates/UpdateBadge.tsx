import type { UpdateState } from '@shared/types'
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverTitle,
  PopoverTrigger
} from '@ui-sdk/react/popover'
import { useState, type ComponentProps } from 'react'
import { Button } from '@renderer/components/ui'
import { cn } from '@renderer/lib/utils'
import { notSaved, useUpdates } from '@renderer/store/updates'
import { useWorkspace } from '@renderer/store/workspace'
import { afterDownload } from './words'

// For what arrives on its own.
export const APPEAR =
  'transition-[opacity,scale] duration-[160ms] ease-out starting:scale-[0.97] starting:opacity-0 motion-reduce:starting:scale-100'

const PILL =
  'flex h-6 w-fit items-center rounded-full px-2.5 text-[12px] font-medium whitespace-nowrap app-no-drag'

// Opens in the browser.
export function ReleaseNotes({ version }: { version: string | null }): React.JSX.Element {
  return (
    <a
      href={`https://github.com/susun-tech/untai/releases/tag/v${version}`}
      target="_blank"
      rel="noreferrer"
      className="focus-ring mt-2 inline-block rounded-[3px] text-[12px] underline"
    >
      Release notes
    </a>
  )
}

// Later hides it until the next launch.
export function UpdateActions({
  state,
  onDone
}: {
  state: UpdateState
  onDone?: () => void
}): React.JSX.Element {
  const unsaved = useWorkspace(
    (s) =>
      Object.values(s.drafts).some((text) => text.trim()) || Object.values(s.edits).some(Boolean)
  )
  const act = (action: () => Promise<void>): void => {
    action().catch(notSaved)
    onDone?.()
  }
  const ready = state.status === 'ready'
  return (
    <>
      {ready && unsaved && (
        <p className="mt-2 text-[12px] text-danger">
          You have text you haven’t saved. Quitting or updating loses it.
        </p>
      )}
      <div className="mt-3 flex justify-end gap-2">
        <Button className="mr-auto" onClick={() => act(() => window.api.settings.open('updates'))}>
          Change preferences…
        </Button>
        <Button onClick={() => act(window.api.updates.later)}>Later</Button>
        {ready ? (
          <Button variant="primary" onClick={() => act(window.api.updates.install)}>
            {unsaved ? 'Update anyway' : 'Update now'}
          </Button>
        ) : (
          <Button variant="primary" onClick={() => act(window.api.updates.download)}>
            Download
          </Button>
        )}
      </div>
    </>
  )
}

type PillProps = { className?: string } & Pick<
  ComponentProps<typeof PopoverContent>,
  'side' | 'align'
>

// How far a download is, and then that it is ready. With `offer`, also a version found but not
// downloaded, which the start screen has a card for instead (UpdateCards).
export function UpdateBadge({
  offer = false,
  ...rest
}: { offer?: boolean } & PillProps): React.JSX.Element | null {
  const state = useUpdates((s) => s.state)
  if (!state) return null

  if (state.status === 'downloading')
    return (
      <span role="status" className={cn(PILL, 'bg-ink/10 text-muted tabular-nums', rest.className)}>
        Downloading update… {state.percent}%
      </span>
    )
  const shown = state.status === 'ready' || (state.status === 'available' && offer)
  return shown && !state.dismissed ? <UpdatePill state={state} {...rest} /> : null
}

// Apart from the badge, so that its popover starts closed each time it appears: one left open as a
// download began in Settings would otherwise open by itself once that was done.
function UpdatePill({
  state,
  className,
  ...position
}: { state: UpdateState } & PillProps): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const available = state.status === 'available'
  return (
    <Popover open={open} onOpenChange={setOpen} container={document.body}>
      <PopoverTrigger
        className={cn(
          PILL,
          'focus-ring cursor-pointer',
          APPEAR,
          available
            ? 'bg-ink/10 text-ink hover:bg-ink/15'
            : 'bg-accent text-on-accent hover:brightness-110',
          className
        )}
      >
        {available ? 'Update available' : 'Update ready'}
      </PopoverTrigger>
      <PopoverContent
        {...position}
        sideOffset={6}
        className="w-100 rounded-[8px] border-0 bg-surface p-3 text-ink shadow-md ring-1 ring-line outline-none app-no-drag"
      >
        <PopoverTitle className="font-semibold">
          Untai {state.version} is {available ? 'available' : 'ready to install'}
        </PopoverTitle>
        <PopoverDescription className="mt-1 text-[12px] text-muted">
          {available
            ? afterDownload(state)
            : state.installsOnQuit
              ? 'It installs when you quit Untai. Update now restarts Untai to install it straight away.'
              : 'Update now restarts Untai to install it. Until then, you stay on this version.'}
        </PopoverDescription>
        <ReleaseNotes version={state.version} />
        <UpdateActions state={state} onDone={() => setOpen(false)} />
      </PopoverContent>
    </Popover>
  )
}
