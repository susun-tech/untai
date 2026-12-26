import { useState } from 'react'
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
import { useTyped } from '@renderer/store/unsaved'
import { useWorkspace } from '@renderer/store/workspace'

const NO_EPIC = 'none'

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
  return (
    <Dialog open={open} onOpenChange={(shown) => !shown && onClose()}>
      {open && <Form epics={epics} epicId={epicId} onClose={onClose} />}
    </Dialog>
  )
}

function Form({
  epics,
  epicId,
  onClose
}: {
  epics: Epic[]
  epicId: string | null
  onClose: () => void
}): React.JSX.Element {
  const add = useWorkspace((s) => s.add)
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [type, setType] = useState('task')
  const [priority, setPriority] = useState('2')
  const [parent, setParent] = useState(epicId ?? NO_EPIC)
  // The lists render inside the dialog, which makes everything outside itself inert.
  const [content, setContent] = useState<HTMLElement | null>(null)
  useTyped(title.trim() || description.trim() ? 'a new bead' : null)

  const save = (): void => {
    if (!title.trim()) return
    void add({
      title: title.trim(),
      description: description.trim(),
      type,
      priority: Number(priority),
      parent: parent === NO_EPIC ? null : parent
    })
    onClose()
  }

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
            autoFocus
            required
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            className={cn(INPUT, 'h-8')}
          />
        </Field>
        <Field label="Description">
          <textarea
            rows={6}
            placeholder="Markdown works here"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            className={cn(INPUT, 'resize-y py-1.5')}
          />
        </Field>
        <div className="flex flex-wrap gap-2">
          <Choice label="Type" items={TYPES} value={type} onChange={setType} container={content} />
          <Choice
            label="Priority"
            items={PRIORITIES}
            value={priority}
            onChange={setPriority}
            container={content}
          />
          <Choice
            label="Epic"
            items={parents}
            value={parent}
            onChange={setParent}
            container={content}
          />
        </div>
        <div className="mt-2 flex justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={!title.trim()}>
            Create bead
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
  onChange,
  container
}: {
  label: string
  items: { value: string; label: string }[]
  value: string
  onChange: (value: string) => void
  container: HTMLElement | null
}): React.JSX.Element {
  return (
    <Select
      items={items}
      value={value}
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
