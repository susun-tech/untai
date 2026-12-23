import type { UpdateState } from '@shared/types'
import { toast } from '@ui-sdk/react/toast'
import { create } from 'zustand'

// The app's updater, as the main process last reported it. Null until it has.
export const useUpdates = create<{ state: UpdateState | null }>(() => ({ state: null }))

// Called once, before React renders.
export function followUpdates(): void {
  window.api.updates.onChanged((state) => {
    // A check that fails by itself says nothing, but this one was asked for.
    if (state.status === 'error' && useUpdates.getState().state?.status === 'downloading')
      toast.error('Couldn’t download the update', { description: state.error ?? undefined })
    useUpdates.setState({ state })
  })
  void window.api.updates.state().then((state) => {
    // A change that arrived first is newer.
    if (!useUpdates.getState().state) useUpdates.setState({ state })
  })
}
