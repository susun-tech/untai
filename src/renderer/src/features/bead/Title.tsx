import type { Bead } from '@shared/types'
import { PencilIcon } from 'lucide-react'
import { useRef, useState } from 'react'
import { IconButton, INPUT } from '@renderer/components/ui'
import { cn } from '@renderer/lib/utils'
import { editKey, titleIn, useSending, whileSending, wording } from '@renderer/store/unsaved'
import { useWorkspace } from '@renderer/store/workspace'

const LOOK = 'text-[17px] leading-snug font-semibold'

// Leaving the field saves it, as Enter does: a change can be undone. What is written is kept in the
// store until then, and put back there if bd doesn't save it.
export function Title({ bead }: { bead: Bead }): React.JSX.Element {
  const key = editKey(bead.id, 'title')
  const edit = useWorkspace((s) => s.edits[key])
  const { change, setEdit } = useWorkspace.getState()
  // Where the focus goes next. The keyboard goes back to the button it left, but a click elsewhere
  // keeps its own focus, and so does whatever has it when a title comes back.
  const [focus, setFocus] = useState<'text' | 'button' | null>(null)
  const heading = useRef<HTMLDivElement>(null)

  // Not edited again until then, or a save that fails would have two titles to put back.
  const saving = useSending(key)
  const value = titleIn(edit)
  // Changed by someone else meanwhile, so only Enter replaces it: leaving the field is too easy.
  const replaces = edit && value !== undefined && edit.from !== bead.title && value !== bead.title

  const save = async (value: string, from: string, inBd: () => void): Promise<void> => {
    const { project } = useWorkspace.getState()
    const saved = change([bead.id], { field: 'title', value, from: bead.title }, inBd)
    setEdit(key, null)
    if ((await saved) || useWorkspace.getState().project !== project) return
    if (heading.current?.contains(document.activeElement)) setFocus('text')
    setEdit(key, { text: value, from })
  }

  const finish = (pressed: 'Enter' | 'Escape' | null): void => {
    if (replaces && pressed === null) return
    setFocus(pressed && 'button')
    if (!edit || !value || value === bead.title || pressed === 'Escape') return setEdit(key, null)
    void whileSending(key, wording('title', bead.id), (inBd) => save(value, edit.from, inBd))
  }

  if (!edit)
    return (
      <div ref={heading} className="flex items-start gap-1">
        <h1 className={cn(LOOK, 'min-w-0 flex-1 wrap-anywhere select-text')}>{bead.title}</h1>
        <IconButton
          label="Edit title"
          autoFocus={focus === 'button'}
          // Not `disabled`, which would drop the focus.
          aria-disabled={saving}
          onClick={() => {
            if (saving) return
            setFocus('text')
            setEdit(key, { from: bead.title, text: bead.title })
          }}
          className="-mt-0.5 -mr-2 aria-disabled:opacity-50"
        >
          <PencilIcon />
        </IconButton>
      </div>
    )
  return (
    <>
      <textarea
        autoFocus={focus === 'text'}
        aria-label="Title"
        rows={1}
        maxLength={500}
        value={edit.text}
        onFocus={({ target }) => target.setSelectionRange(target.value.length, target.value.length)}
        onChange={(event) => setEdit(key, { ...edit, text: event.target.value })}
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
      {replaces && (
        <p role="alert" className="mt-3 text-[12px] text-danger">
          The title was changed to “{bead.title}” while you were editing. Enter replaces it with
          yours, and Escape keeps it.
        </p>
      )}
    </>
  )
}
