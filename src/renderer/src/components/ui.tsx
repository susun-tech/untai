import type { ComponentProps, ReactNode } from 'react'
import { Tooltip, TooltipContent, TooltipTrigger } from '@renderer/components/ui-sdk/tooltip'
import { cn } from '@renderer/lib/utils'

const BUTTON =
  'focus-ring inline-flex shrink-0 cursor-pointer items-center justify-center transition-[scale] duration-[160ms] ease-out active:scale-[0.97] disabled:pointer-events-none disabled:opacity-50'

const VARIANTS = {
  primary: 'bg-accent text-on-accent hover:brightness-110',
  secondary: 'border border-line bg-surface text-ink hover:bg-sunken'
}

export function Button({
  variant = 'secondary',
  type = 'button',
  className,
  ...props
}: ComponentProps<'button'> & { variant?: keyof typeof VARIANTS }): React.JSX.Element {
  return (
    <button
      type={type}
      className={cn(
        BUTTON,
        'h-7 gap-1.5 rounded-[6px] px-3 font-medium whitespace-nowrap',
        VARIANTS[variant],
        className
      )}
      {...props}
    />
  )
}

// `label` is its accessible name and its tooltip; `hint` adds the shortcut to the tooltip.
export function IconButton({
  label,
  hint,
  className,
  ...props
}: ComponentProps<'button'> & { label: string; hint?: string }): React.JSX.Element {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            type="button"
            aria-label={label}
            className={cn(
              BUTTON,
              'size-7 rounded-[6px] text-muted hover:bg-ink/10 hover:text-ink aria-pressed:bg-ink/10 aria-pressed:text-ink [&_svg]:size-4',
              className
            )}
            {...props}
          />
        }
      />
      <TooltipContent>
        {label}
        {hint && <span className="ml-2 opacity-70">{hint}</span>}
      </TooltipContent>
    </Tooltip>
  )
}

export function Field({
  label,
  className,
  children
}: {
  label: string
  className?: string
  children: ReactNode
}): React.JSX.Element {
  return (
    <label className={cn('flex min-w-0 flex-col gap-1', className)}>
      <span className="text-[12px] text-muted">{label}</span>
      {children}
    </label>
  )
}

export const INPUT =
  'focus-ring w-full min-w-0 rounded-[6px] border border-line bg-surface px-2 text-ink placeholder:text-muted'
