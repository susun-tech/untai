import { toast } from '@ui-sdk/react/toast'
import {
  useCallback,
  useEffect,
  useId,
  useImperativeHandle,
  useRef,
  useState,
  type Ref
} from 'react'
import { flushSync } from 'react-dom'
import { Button, Field, INPUT } from '@renderer/components/ui'
import { Dialog, DialogContent, DialogTitle } from '@renderer/components/ui-sdk/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@renderer/components/ui-sdk/select'
import { CLOSED, type Epic } from '@renderer/features/board/model'
import { PRIORITIES, TYPES } from '@renderer/lib/labels'
import { cn } from '@renderer/lib/utils'
import { useTyped, whileSending } from '@renderer/store/unsaved'
import { useWorkspace } from '@renderer/store/workspace'

const NO_EPIC = 'none'

interface Written {
  title: string
  description: string
  type: string
  priority: string
  parent: string
}

// It stays open until the bead is created. Closed before that, it is free for the next one, and what
// bd wouldn't create comes back in it.
export function NewBeadDialog({
  open,
  epics,
  epicId,
  onClose
}: {
  open: boolean
  epics: Epic[]
  epicId: string | null
  onClose: () => void
}): React.JSX.Element {
  const [returned, setReturned] = useState<Written[]>([])
  const many = returned.length > 1
  useTyped(
    useId(),
    returned.length === 0
      ? null
      : many
        ? `${returned.length} beads that weren’t created`
        : 'a bead that wasn’t created'
  )
  const onTaken = useCallback(
    (taken: Written) => setReturned((all) => all.filter((one) => one !== taken)),
    []
  )
  // Not once the project was left, even if it is open again.
  const mounted = useRef(false)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  // What closes the form, asking first.
  const form = useRef<{ leave: () => void }>(null)

  return (
    <Dialog open={open} onOpenChange={(shown) => !shown && form.current?.leave()}>
      {open && (
        <Form
          ref={form}
          epics={epics}
          first={
            returned[0] ?? {
              title: '',
              description: '',
              type: 'task',
              priority: '2',
              parent: epicId ?? NO_EPIC
            }
          }
          epicId={epicId}
          onTaken={onTaken}
          onReturned={(written, why) => {
            toast.error('Couldn’t create the bead', {
              description: mounted.current ? `${why}\nWhat you typed is under New bead.` : why,
              duration: 10_000
            })
            // Before it stops being on its way, or for a moment nothing would count it.
            flushSync(() => setReturned((all) => [...all, written]))
          }}
          onClose={onClose}
        />
      )}
    </Dialog>
  )
}

function Form({
  ref,
  epics,
  first,
  epicId,
  onTaken,
  onReturned,
  onClose
}: {
  ref: Ref<{ leave: () => void }>
  epics: Epic[]
  first: Written
  epicId: string | null
  onTaken: (first: Written) => void
  // Not created, after the form was closed.
  onReturned: (written: Written, why: string) => void
  onClose: () => void
}): React.JSX.Element {
  const [written, setWritten] = useState(first)
  const { title, description, type, priority, parent } = written
  const set = (part: Partial<Written>): void => setWritten((all) => ({ ...all, ...part }))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const field = useRef<HTMLInputElement>(null)
  // The lists render inside the dialog, which makes everything outside itself inert.
  const [content, setContent] = useState<HTMLElement | null>(null)
  const key = useId()
  const typed = title.trim() !== '' || description.trim() !== ''
  useTyped(key, typed ? 'a new bead' : null)

  const [taken] = useState(first)
  useEffect(() => onTaken(taken), [onTaken, taken])

  const closed = useRef(false)
  useEffect(() => {
    closed.current = false
    return () => {
      closed.current = true
    }
  }, [])

  const save = (): void => {
    if (!title.trim() || saving) return
    void whileSending(key, 'a new bead', async () => {
      const adding = useWorkspace.getState().add({
        title: title.trim(),
        description: description.trim(),
        type,
        priority: Number(priority),
        parent: parent === NO_EPIC ? null : parent
      })
      setError(null)
      setSaving(true)
      const why = await adding
      if (closed.current) return why === null ? undefined : onReturned(written, why)
      if (why === null) return flushSync(onClose)
      flushSync(() => {
        setSaving(false)
        setError(why)
      })
      // The button was turned off with the focus on it.
      if (!document.activeElement?.matches('input, textarea')) field.current?.focus()
    })
  }

  const leave = async (): Promise<void> => {
    if (saving || !typed || (await window.api.mayDropBead())) onClose()
  }
  useImperativeHandle(ref, () => ({ leave: () => void leave() }))

  const parents = [
    { value: NO_EPIC, label: 'No epic' },
    ...epics
      .filter(({ bead }) => bead.status !== CLOSED || bead.id === epicId)
      .map(({ bead }) => ({ value: bead.id, label: bead.title }))
  ]

  return (
    <DialogContent ref={setContent} className="w-[min(560px,calc(100vw-48px))]">
      <form
        className="flex flex-col gap-3 p-5"
        onSubmit={(event) => {
          event.preventDefault()
          save()
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) save()
        }}
      >
        <DialogTitle>New bead</DialogTitle>
        <Field label="Title">
          <input
            ref={field}
            autoFocus
            required
            readOnly={saving}
            value={title}
            onChange={(event) => set({ title: event.target.value })}
            className={cn(INPUT, 'h-8')}
          />
        </Field>
        <Field label="Description">
          <textarea
            rows={6}
            placeholder="Markdown works here"
            readOnly={saving}
            value={description}
            onChange={(event) => set({ description: event.target.value })}
            className={cn(INPUT, 'resize-y py-1.5')}
          />
        </Field>
        <div className="flex flex-wrap gap-2">
          <Choice
            label="Type"
            items={TYPES}
            value={type}
            disabled={saving}
            onChange={(next) => set({ type: next })}
            container={content}
          />
          <Choice
            label="Priority"
            items={PRIORITIES}
            value={priority}
            disabled={saving}
            onChange={(next) => set({ priority: next })}
            container={content}
          />
          <Choice
            label="Epic"
            items={parents}
            value={parent}
            disabled={saving}
            onChange={(next) => set({ parent: next })}
            container={content}
          />
        </div>
        {error !== null && (
          <div role="alert" className="max-h-32 overflow-y-auto wrap-anywhere whitespace-pre-line">
            <p className="font-medium text-danger">Couldn’t create the bead</p>
            <p className="text-[12px] text-muted">{error}</p>
          </div>
        )}
        <div className="mt-2 flex justify-end gap-2">
          <Button onClick={() => void leave()}>{saving ? 'Close' : 'Cancel'}</Button>
          <Button type="submit" variant="primary" disabled={!title.trim() || saving}>
            {saving ? 'Creating…' : 'Create bead'}
          </Button>
        </div>
      </form>
    </DialogContent>
  )
}

function Choice({
  label,
  items,
  value,
  disabled,
  onChange,
  container
}: {
  label: string
  items: { value: string; label: string }[]
  value: string
  disabled: boolean
  onChange: (value: string) => void
  container: HTMLElement | null
}): React.JSX.Element {
  return (
    <Select
      items={items}
      value={value}
      disabled={disabled}
      onValueChange={(next) => next && onChange(next)}
      container={container ?? undefined}
    >
      <SelectTrigger aria-label={label} className="max-w-56">
        <SelectValue />
      </SelectTrigger>
      <SelectContent className="max-w-80">
        {items.map((item) => (
          <SelectItem key={item.value} value={item.value}>
            <span className="truncate">{item.label}</span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
