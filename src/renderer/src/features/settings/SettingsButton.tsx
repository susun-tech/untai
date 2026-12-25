import { SettingsIcon } from 'lucide-react'
import { cn } from '@renderer/lib/utils'

// In the bottom left corner. Off macOS the menu with Settings in it is hidden until Alt is pressed.
export function SettingsButton({ className }: { className?: string }): React.JSX.Element {
  return (
    <button
      type="button"
      onClick={() => void window.api.settings.open()}
      className={cn(
        'focus-ring flex h-7 cursor-pointer items-center gap-2 rounded-[6px] px-2 text-left ring-within hover:bg-ink/5',
        className
      )}
    >
      <SettingsIcon className="size-4 shrink-0 text-muted" />
      Settings
    </button>
  )
}
