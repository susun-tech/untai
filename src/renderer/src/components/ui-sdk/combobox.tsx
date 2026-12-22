// UI SDK's Combobox, styled for Untai as a button that opens a searchable list of choices.
import {
  Combobox as ComboboxRoot,
  ComboboxContent as ComboboxContentPart,
  ComboboxCreate as ComboboxCreatePart,
  ComboboxEmpty as ComboboxEmptyPart,
  ComboboxGroup,
  ComboboxGroupLabel as ComboboxGroupLabelPart,
  ComboboxInput as ComboboxInputPart,
  ComboboxItem as ComboboxItemPart,
  ComboboxItemIndicator,
  ComboboxList as ComboboxListPart,
  ComboboxTrigger as ComboboxTriggerPart
} from '@ui-sdk/react/combobox'
import { CheckIcon, SearchIcon } from 'lucide-react'
import type { ComponentProps, ReactNode } from 'react'
import { cn } from '@renderer/lib/utils'

// A press doesn't focus the trigger by itself, and closing gives the focus back to whatever had it
// before: the last card, say, rather than this button.
function ComboboxTrigger(props: ComponentProps<typeof ComboboxTriggerPart>): React.JSX.Element {
  return (
    <ComboboxTriggerPart onPointerDownCapture={(event) => event.currentTarget.focus()} {...props} />
  )
}

function ComboboxContent({
  className,
  sideOffset = 4,
  ...props
}: ComponentProps<typeof ComboboxContentPart>): React.JSX.Element {
  return (
    <ComboboxContentPart
      sideOffset={sideOffset}
      className={cn(
        'max-h-[min(440px,var(--available-height))] w-72 flex-col overflow-hidden rounded-[6px] border-0 bg-surface p-0 text-ink shadow-md ring-1 ring-line outline-none app-no-drag data-open:flex',
        className
      )}
      {...props}
    />
  )
}

function ComboboxInput({
  className,
  ...props
}: ComponentProps<typeof ComboboxInputPart>): React.JSX.Element {
  return (
    <div className="flex h-9 shrink-0 items-center gap-2 border-b border-line px-3 text-muted">
      <SearchIcon aria-hidden className="size-3.5 shrink-0" />
      <ComboboxInputPart
        spellCheck={false}
        className={cn(
          'h-full min-w-0 flex-1 bg-transparent text-ink outline-hidden placeholder:text-muted',
          className
        )}
        {...props}
      />
    </div>
  )
}

function ComboboxList({
  className,
  ...props
}: ComponentProps<typeof ComboboxListPart>): React.JSX.Element {
  return (
    <ComboboxListPart
      className={cn('min-h-0 flex-1 overflow-x-hidden overflow-y-auto p-1', className)}
      {...props}
    />
  )
}

function ComboboxEmpty({
  className,
  ...props
}: ComponentProps<typeof ComboboxEmptyPart>): React.JSX.Element | null {
  return (
    <ComboboxEmptyPart
      className={cn('text-center text-muted data-empty:px-3 data-empty:py-4', className)}
      {...props}
    />
  )
}

function ComboboxGroupLabel({
  className,
  ...props
}: ComponentProps<typeof ComboboxGroupLabelPart>): React.JSX.Element | null {
  return (
    <ComboboxGroupLabelPart
      className={cn('px-2 pt-2 pb-1 text-[11px] text-muted select-none', className)}
      {...props}
    />
  )
}

// Flex only while it shows: a display class would override `hidden` on one the search leaves out.
const ITEM =
  'relative h-7 items-center rounded-[4px] pr-2 pl-7 text-[13px] outline-hidden select-none data-highlighted:bg-ink/10 [&:not([hidden])]:flex'

function ComboboxItem({
  className,
  children,
  ...props
}: Omit<ComponentProps<typeof ComboboxItemPart>, 'children'> & {
  children?: ReactNode
}): React.JSX.Element {
  return (
    <ComboboxItemPart className={cn(ITEM, className)} {...props}>
      <ComboboxItemIndicator className="pointer-events-none absolute left-2 flex">
        <CheckIcon aria-hidden className="size-4" />
      </ComboboxItemIndicator>
      {children}
    </ComboboxItemPart>
  )
}

// Offers what was typed when nothing has that name.
function ComboboxCreate({
  className,
  ...props
}: ComponentProps<typeof ComboboxCreatePart>): React.JSX.Element | null {
  return <ComboboxCreatePart className={cn(ITEM, className)} {...props} />
}

export {
  ComboboxRoot as Combobox,
  ComboboxContent,
  ComboboxCreate,
  ComboboxEmpty,
  ComboboxGroup,
  ComboboxGroupLabel,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxTrigger
}
