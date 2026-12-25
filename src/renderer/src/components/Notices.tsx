import {
  Toast,
  ToastAction,
  ToastClose,
  ToastDescription,
  ToastRegion,
  ToastTitle
} from '@ui-sdk/react/toast'
import { XIcon } from 'lucide-react'
import { useUpdates } from '@renderer/store/updates'

export function Notices(): React.JSX.Element {
  // A notice stays above the dialog for an update, but changes nothing while Untai is about to quit.
  const preparing = useUpdates((s) => s.state?.status === 'preparing')
  return (
    <ToastRegion className="fixed right-4 bottom-4 z-50 flex w-80 flex-col gap-2 [body:has([data-selection-bar])_&]:bottom-16">
      {(item) => (
        <Toast className="relative rounded-[8px] border border-line bg-surface p-3 pr-9 shadow-lg transition-[translate,opacity] duration-250 ease-out data-ending-style:translate-y-full data-ending-style:opacity-0 data-ending-style:duration-150 data-starting-style:translate-y-full data-starting-style:opacity-0 data-starting-style:transition-none data-[type=error]:border-danger motion-reduce:translate-y-0!">
          <ToastTitle className="font-medium" />
          <ToastDescription className="mt-0.5 max-h-54 overflow-y-auto text-[12px] wrap-anywhere whitespace-pre-line text-muted" />
          {item.action && !preparing && (
            <ToastAction className="focus-ring -ml-1.5 mt-1 cursor-pointer rounded-[4px] px-1.5 py-0.5 font-medium text-accent hover:bg-accent/12" />
          )}
          <ToastClose
            aria-label="Dismiss"
            className="focus-ring absolute top-2.5 right-2.5 cursor-pointer rounded-[4px] p-0.5 text-muted hover:text-ink"
          >
            <XIcon className="size-3.5" />
          </ToastClose>
        </Toast>
      )}
    </ToastRegion>
  )
}
