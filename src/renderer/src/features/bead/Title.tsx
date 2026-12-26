import type { Bead } from '@shared/types'
import { PencilIcon } from 'lucide-react'
import { useState } from 'react'
import { IconButton, INPUT } from '@renderer/components/ui'
import { cn } from '@renderer/lib/utils'
import { useTyped } from '@renderer/store/unsaved'
import { useWorkspace, type Edit } from '@renderer/store/workspace'

const LOOK = 'text-[17px] leading-snug font-semibold'

// Leaving the field saves it, as Enter does: a change can be undone.
export function Title({ bead }: { bead: Bead }): React.JSX.Element {
  const change = useWorkspace((s) => s.change)
  const [edit, setEdit] = useState<Edit | null>(null)
  // The keyboard goes back to the button it left, but a click elsewhere keeps its own focus.
  const [byKey, setByKey] = useState(false)

  const value = edit?.text.replace(/\s*\n\s*/g, ' ').trim()
  const changed = edit && value && value !== edit.from
  useTyped(changed ? `the title of ${bead.id}` : null)

  const finish = (key: 'Enter' | 'Escape' | null): void => {
    if (changed && key !== 'Escape')
      void change([bead.id], { field: 'title', value, from: edit.from })
    setByKey(key !== null)
    setEdit(null)
  }

  if (!edit)
    return (
      <div className="flex items-start gap-1">
        <h1 className={cn(LOOK, 'min-w-0 flex-1 wrap-anywhere select-text')}>{bead.title}</h1>
        <IconButton
          label="Edit title"
          autoFocus={byKey}
          onClick={() => setEdit({ from: bead.title, text: bead.title })}
          className="-mt-0.5 -mr-2"
        >
          <PencilIcon />
        </IconButton>
      </div>
    )
  return (
    <textarea
      autoFocus
      aria-label="Title"
      rows={1}
      maxLength={500}
      value={edit.text}
      onFocus={({ target }) => target.setSelectionRange(target.value.length, target.value.length)}
      onChange={(event) => setEdit({ ...edit, text: event.target.value })}
      onKeyDown={(event) => {
        if ((event.key !== 'Enter' && event.key !== 'Escape') || event.nativeEvent.isComposing)
          return
        event.preventDefault()
        finish(event.key)
      }}
      // The window losing the focus blurs it too, and that isn't leaving it.
      onBlur={() => document.hasFocus() && finish(null)}
      className={cn(
        INPUT,
        LOOK,
        '-mx-2 -my-[5px] block field-sizing-content w-[calc(100%+16px)] resize-none py-1 ring-on-border'
      )}
    />
  )
}
