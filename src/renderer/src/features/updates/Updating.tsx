import { Dialog, DialogContent, DialogTitle } from '@renderer/components/ui-sdk/dialog'
import { useUpdates } from '@renderer/store/updates'

// Over the page from Update now until Untai quits, which can take some seconds: anything typed
// meanwhile would be lost. Nothing closes it but the update failing or being stopped.
export function Updating(): React.JSX.Element {
  const state = useUpdates((s) => s.state)
  return (
    <Dialog open={state?.status === 'preparing'}>
      <DialogContent className="w-92 p-4">
        <DialogTitle>Preparing update…</DialogTitle>
        <p role="status" className="mt-1 text-[12px] text-muted">
          Untai restarts to install {state?.version} when it is ready.
        </p>
      </DialogContent>
    </Dialog>
  )
}
