import type { BeadDetail, LongText } from '@shared/types'
import { PencilIcon, PlusIcon } from 'lucide-react'
import { useRef, useState } from 'react'
import { Button, IconButton, INPUT } from '@renderer/components/ui'
import { fieldLabel } from '@renderer/lib/labels'
import { cn } from '@renderer/lib/utils'
import { editKey, useSending, whileSending, wording } from '@renderer/store/unsaved'
import { useWorkspace } from '@renderer/store/workspace'
import { Prose } from './Prose'

const FIELDS: LongText[] = ['description', 'acceptance_criteria', 'design', 'notes']

// Where the focus goes next. Nowhere when the panel opens on something half written.
type Focus = { field: LongText; on: 'text' | 'button' } | null

// The bead's long texts, then a button for each it doesn't have.
export function Texts({
  bead,
  onSaved
}: {
  bead: BeadDetail
  onSaved: (field: LongText, text: string) => void
}): React.JSX.Element {
  const edits = useWorkspace((s) => s.edits)
  const [focus, setFocus] = useState<Focus>(null)
  const missing = FIELDS.filter((field) => !bead[field] && !edits[editKey(bead.id, field)])

  return (
    <>
      {FIELDS.filter((field) => !missing.includes(field)).map((field) => (
        <Text
          key={field}
          id={bead.id}
          field={field}
          text={bead[field] ?? ''}
          focus={focus?.field === field ? focus.on : null}
          onFocus={(on) => setFocus(on && { field, on })}
          onSaved={(text) => onSaved(field, text)}
        />
      ))}
      {missing.length > 0 && (
        <div className="mt-6 flex flex-wrap gap-1.5">
          {missing.map((field) => (
            <Button
              key={field}
              aria-label={`Add ${fieldLabel(field).toLowerCase()}`}
              autoFocus={focus?.field === field && focus.on === 'button'}
              onClick={() => {
                setFocus({ field, on: 'text' })
                useWorkspace.getState().setEdit(editKey(bead.id, field), { from: '', text: '' })
              }}
              className="h-6 px-2 text-[12px] font-normal text-muted"
            >
              <PlusIcon aria-hidden className="size-3" />
              {fieldLabel(field)}
            </Button>
          ))}
        </div>
      )}
    </>
  )
}

// What is being written is kept in the store until it is saved or cancelled, so closing the panel,
// or a save that fails, doesn't lose it.
function Text({
  id,
  field,
  text,
  focus,
  onFocus,
  onSaved
}: {
  id: string
  field: LongText
  text: string
  focus: 'text' | 'button' | null
  onFocus: (on: 'text' | 'button' | null) => void
  onSaved: (text: string) => void
}): React.JSX.Element {
  const key = editKey(id, field)
  const label = fieldLabel(field)
  const edit = useWorkspace((s) => s.edits[key])
  const { change, setEdit } = useWorkspace.getState()
  const saving = useSending(key)
  const form = useRef<HTMLFormElement>(null)

  const start = (): void => {
    onFocus('text')
    setEdit(key, { from: text, text })
  }
  const stop = (): void => {
    const at = document.activeElement
    onFocus(at === document.body || form.current?.contains(at) ? 'button' : null)
    setEdit(key, null)
  }
  const save = async (): Promise<void> => {
    if (!edit || saving) return
    const value = edit.text.trimEnd()
    if (edit.text === text || value === text) return stop()
    const { project } = useWorkspace.getState()
    await whileSending(key, wording(field, id), async (saved) => {
      if (!(await change([id], { field, value, from: text }, saved))) return
      // A copy of the project has a bead of the same id, and may be open by now.
      if (useWorkspace.getState().project !== project) return
      onSaved(value)
      stop()
    })
  }

  if (!edit)
    return (
      <section className="mt-6">
        <div className="mb-0.5 flex items-center">
          <h2 className="font-medium">{label}</h2>
          <IconButton
            label={`Edit ${label.toLowerCase()}`}
            autoFocus={focus === 'button'}
            onClick={start}
            className="-mr-2 ml-auto"
          >
            <PencilIcon />
          </IconButton>
        </div>
        <Prose text={text} />
      </section>
    )

  const replaces = !saving && edit.from !== text
  return (
    <form
      ref={form}
      className="mt-6"
      onSubmit={(event) => {
        event.preventDefault()
        void save()
      }}
    >
      <label className="block">
        <span className="mb-1.5 block font-medium">{label}</span>
        <textarea
          autoFocus={focus === 'text'}
          placeholder="Markdown works here"
          readOnly={saving}
          value={edit.text}
          onChange={(event) => setEdit(key, { ...edit, text: event.target.value })}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) void save()
            // With something written, Escape closes the panel, which keeps it.
            if (event.key === 'Escape' && !saving && edit.text === edit.from) {
              event.preventDefault()
              stop()
            }
          }}
          className={cn(
            INPUT,
            'block field-sizing-content max-h-[60vh] min-h-32 resize-y py-1.5 leading-[1.55] ring-on-border'
          )}
        />
      </label>
      {replaces && (
        <div role="alert" className="mt-3 rounded-[6px] border border-line p-3">
          <p className="mb-2 font-medium text-danger">
            This changed while you were editing. Saving replaces it with yours.
          </p>
          {text ? <Prose text={text} /> : <p className="text-muted">It is empty now.</p>}
        </div>
      )}
      <div className="mt-2 flex justify-end gap-2">
        <Button onClick={stop} disabled={saving}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" disabled={saving}>
          {saving ? 'Saving…' : replaces ? 'Replace' : 'Save'}
        </Button>
      </div>
    </form>
  )
}
