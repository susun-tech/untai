import type { UpdateState } from '@shared/types'
import { toast } from '@ui-sdk/react/toast'
import { create } from 'zustand'

// The app's updater, as the main process last reported it. Null until it has.
export const useUpdates = create<{ state: UpdateState | null }>(() => ({ state: null }))

export const notSaved = (cause: Error): void =>
  void toast.error('Couldn’t save your choice about updates', { description: cause.message })

// Called once, before React renders.
export function followUpdates(): void {
  window.api.updates.onChanged((state) => {
    // What fails by itself says nothing here (Settings says why), but this was asked for.
    const before = useUpdates.getState().state?.status
    const under = before === 'downloading' || before === 'ready' || before === 'preparing'
    if (state.status === 'error' && state.asked && under)
      toast.error(`Couldn’t ${state.failed === 'install' ? 'install' : 'download'} the update`, {
        description: state.error ?? undefined
      })
    useUpdates.setState({ state })
  })
  void window.api.updates.state().then((state) => {
    // A change that arrived first is newer.
    if (!useUpdates.getState().state) useUpdates.setState({ state })
  })
}
