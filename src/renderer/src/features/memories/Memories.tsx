import type { Memory } from '@shared/types'
import { toast } from '@ui-sdk/react/toast'
import { CheckIcon, ChevronRightIcon, CopyIcon } from 'lucide-react'
import { useEffect, useId, useState } from 'react'
import { IconButton } from '@renderer/components/ui'
import { matchesText } from '@renderer/features/board/model'
import { useWorkspace } from '@renderer/store/workspace'

export function Memories({
  project,
  search
}: {
  project: string
  search: string
}): React.JSX.Element {
  const revision = useWorkspace((s) => s.revision)
  const [memories, setMemories] = useState<Memory[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let current = true
    window.api.beads.memories(project).then(
      (found) => {
        if (!current) return
        setMemories(found)
        setError(null)
      },
      (cause: unknown) =>
        current && setError(cause instanceof Error ? cause.message : String(cause))
    )
    return () => {
      current = false
    }
  }, [project, revision])

  if (error)
    return (
      <p role="alert" className="px-4 wrap-anywhere text-danger">
        {error}
      </p>
    )
  if (!memories) return <p className="m-auto text-muted">Reading memories…</p>
  if (memories.length === 0)
    return (
      <p className="m-auto max-w-sm text-center text-balance text-muted">
        No memories yet. What you or an agent saves with bd remember shows here.
      </p>
    )

  const shown = memories.filter(({ key, text }) => matchesText(`${key} ${text}`, search))
  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
      <p className="px-2 pb-2 text-[12px] text-muted tabular-nums">
        {search ? `${shown.length} of ${memories.length}` : memories.length}{' '}
        {memories.length === 1 ? 'memory' : 'memories'}
      </p>
      <ul>
        {shown.map((memory) => (
          <Row key={memory.key} memory={memory} />
        ))}
      </ul>
      {shown.length === 0 && <p className="px-2 py-4 text-muted">No memory matches the filter.</p>}
    </div>
  )
}

function Row({ memory: { key, text } }: { memory: Memory }): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const id = useId()
  return (
    <li className="group/row relative border-t border-line/60">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen(!open)}
        className="focus-ring group flex w-full cursor-pointer items-start gap-2 py-2.5 pr-11 pl-2 text-left ring-within hover:bg-ink/5"
      >
        <ChevronRightIcon
          aria-hidden
          className="mt-0.5 size-4 shrink-0 text-muted group-aria-expanded:rotate-90"
        />
        <span className="min-w-0 flex-1">
          <span className="block font-medium wrap-anywhere">{key}</span>
          {!open && <span className="block truncate text-[12px] text-muted">{text}</span>}
        </span>
      </button>
      <CopyTitle title={key} />
      {open && (
        // As it was saved: read as Markdown, a path like app/** would lose its stars.
        <p
          id={id}
          className="max-w-3xl pt-1 pr-4 pb-4 pl-8 leading-relaxed wrap-anywhere whitespace-pre-wrap select-text"
        >
          {text}
        </p>
      )}
    </li>
  )
}

function CopyTitle({ title }: { title: string }): React.JSX.Element {
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), 1500)
    return () => clearTimeout(timer)
  }, [copied])

  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(title)
      setCopied(true)
    } catch (error) {
      toast.error('Couldn’t copy the title', {
        description: error instanceof Error ? error.message : String(error)
      })
    }
  }

  return (
    <IconButton
      label={copied ? 'Copied' : 'Copy title'}
      onClick={() => void copy()}
      className={`absolute top-3 right-2 focus-visible:opacity-100 group-hover/row:opacity-100 ${copied ? 'text-accent' : 'opacity-0'}`}
    >
      {copied ? <CheckIcon /> : <CopyIcon />}
    </IconButton>
  )
}
