import type { Bead } from '@shared/types'
import type { ListboxController } from '@ui-sdk/react/listbox'
import { toast } from '@ui-sdk/react/toast'
import { Toolbar, ToolbarButton, ToolbarSeparator } from '@ui-sdk/react/toolbar'
import { CircleDotIcon, CopyIcon, FolderIcon, TagIcon, UserIcon, XIcon } from 'lucide-react'
import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { PriorityMark } from '@renderer/components/marks'
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@renderer/components/ui-sdk/menu'
import { AssigneeChoices } from '@renderer/features/bead/AssigneePicker'
import { EpicChoices } from '@renderer/features/bead/EpicPicker'
import { LabelChoices } from '@renderer/features/bead/LabelPicker'
import { PRIORITIES, counted } from '@renderer/lib/labels'
import { useWorkspace } from '@renderer/store/workspace'
import { StatusItems } from './Card'
import { shared, type Index } from './model'

const BUTTON =
  'focus-ring flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-[6px] px-2 whitespace-nowrap hover:bg-ink/10 data-open:bg-ink/10 [&_svg]:size-3.5 [&_svg]:shrink-0'

// A press outside a popup only closes it, and leaves the beads as they are ticked.
const MODAL = 'pointer'

// What can be done to the ticked beads together, over the foot of the list. Closing is here only for
// one: it goes one at a time.
export function SelectionBar({
  beads,
  index,
  list
}: {
  beads: Bead[]
  index: Index
  list: ListboxController<string, true>
}): React.JSX.Element {
  const change = useWorkspace((s) => s.change)
  const select = useWorkspace((s) => s.select)
  const ids = beads.map((bead) => bead.id)
  const priority = shared(beads.map((bead) => bead.priority))

  // The focus goes back to the list with the bar, not to nothing. Its popups are outside it on the
  // page, but React tells it of their focus as well.
  const focused = useRef(false)
  useLayoutEffect(
    () => () => {
      // Once the list knows which rows are left: the beads may have gone from it too.
      if (focused.current) setTimeout(() => list.focus())
    },
    [list]
  )

  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(ids.join(' '))
      toast(`Copied ${counted(ids.length, 'id')}`, { id: 'copied' })
    } catch {
      toast.error('Couldn’t copy the ids')
    }
  }

  return (
    <div
      data-selection-bar
      onFocus={() => (focused.current = true)}
      onBlur={() => (focused.current = false)}
      className="pointer-events-none @container absolute inset-x-4 bottom-4 z-20 flex justify-center"
    >
      <Toolbar
        aria-label="Change the selected beads"
        className="pointer-events-auto flex items-center gap-0.5 rounded-[10px] border border-line bg-surface p-1 shadow-lg transition-[translate,opacity] duration-200 ease-out starting:translate-y-2 starting:opacity-0 motion-reduce:transition-none"
      >
        <span role="status" className="px-2 font-medium whitespace-nowrap tabular-nums">
          {beads.length} <span className="@max-md:sr-only">selected</span>
        </span>
        <ToolbarSeparator className="mx-1 h-4 w-px bg-line" />
        <AssigneeChoices
          beads={beads}
          modal={MODAL}
          render={<ToolbarButton />}
          title="Assign"
          className={BUTTON}
        >
          <UserIcon aria-hidden />
          <Word>Assign</Word>
        </AssigneeChoices>
        <Menu>
          <ToolbarButton
            render={<MenuTrigger />}
            aria-label="Priority"
            title="Priority"
            className={BUTTON}
          >
            <PriorityMark priority={1} />
            <Word>Priority</Word>
          </ToolbarButton>
          <MenuContent className="min-w-44">
            {PRIORITIES.filter(({ value }) => Number(value) !== priority).map(
              ({ value, label }) => (
                <MenuItem
                  key={value}
                  value={value}
                  onSelect={() => void change(ids, { field: 'priority', value: Number(value) })}
                >
                  <PriorityMark priority={Number(value)} />
                  {label}
                </MenuItem>
              )
            )}
          </MenuContent>
        </Menu>
        <LabelChoices
          beads={beads}
          modal={MODAL}
          render={<ToolbarButton />}
          title="Labels"
          className={BUTTON}
        >
          <TagIcon aria-hidden />
          <Word>Labels</Word>
        </LabelChoices>
        <EpicChoices
          beads={beads}
          index={index}
          modal={MODAL}
          render={<ToolbarButton />}
          title="Epic"
          className={BUTTON}
        >
          <FolderIcon aria-hidden />
          <Word>Epic</Word>
        </EpicChoices>
        <Menu>
          <ToolbarButton render={<MenuTrigger />} title="Status" className={BUTTON}>
            <CircleDotIcon aria-hidden />
            <Word>Status</Word>
          </ToolbarButton>
          <MenuContent className="min-w-44">
            <StatusItems beads={beads} />
          </MenuContent>
        </Menu>
        <ToolbarButton title="Copy ids" className={BUTTON} onClick={() => void copy()}>
          <CopyIcon aria-hidden />
          <Word>Copy ids</Word>
        </ToolbarButton>
        <ToolbarSeparator className="mx-1 h-4 w-px bg-line" />
        <ToolbarButton
          aria-label="Unselect all"
          title="Unselect all"
          className={BUTTON}
          onClick={() => select([])}
        >
          <XIcon aria-hidden />
        </ToolbarButton>
      </Toolbar>
    </div>
  )
}

// Only its icon shows where the list is narrow.
function Word({ children }: { children: ReactNode }): React.JSX.Element {
  return <span className="@max-[600px]:sr-only">{children}</span>
}
