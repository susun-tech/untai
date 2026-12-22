import type { Bead, BeadDetail } from '@shared/types'
import { Maximize2Icon, Minimize2Icon, XIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { PriorityMark, StatusMark } from '@renderer/components/marks'
import { SidePanel } from '@renderer/components/SidePanel'
import { Button, IconButton, INPUT } from '@renderer/components/ui'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@renderer/components/ui-sdk/select'
import { openBlockers, type Index } from '@renderer/features/board/model'
import { PRIORITIES, STATUSES, dateLabel, statusLabel } from '@renderer/lib/labels'
import { cn } from '@renderer/lib/utils'
import { useWorkspace } from '@renderer/store/workspace'
import { AssigneePicker } from './AssigneePicker'

// Beside the board rather than over it, so the board stays in reach while reading. Expanded, it
// covers the board, which keeps its place underneath.
export function BeadPanel({
  bead,
  index,
  project
}: {
  bead: Bead
  index: Index
  project: string
}): React.JSX.Element {
  const select = useWorkspace((s) => s.select)
  const change = useWorkspace((s) => s.change)
  const expanded = useWorkspace((s) => s.expanded)
  const setExpanded = useWorkspace((s) => s.setExpanded)
  const revision = useWorkspace((s) => s.revision)
  const [detail, setDetail] = useState<BeadDetail | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let current = true
    window.api.beads.show(project, bead.id).then(
      (shown) => {
        if (!current) return
        setDetail(shown)
        setError(null)
      },
      (cause: unknown) =>
        current && setError(cause instanceof Error ? cause.message : String(cause))
    )
    return () => {
      current = false
    }
  }, [project, bead.id, revision])

  const statuses = [...new Set([...STATUSES, bead.status])]
  const parent = bead.parent ? index.byId.get(bead.parent) : undefined

  return (
    <SidePanel
      id="bead"
      as="aside"
      side="right"
      label={bead.id}
      resizeLabel="Resize the open bead"
      fills={expanded}
      className="bg-surface"
    >
      <header className="flex h-11 shrink-0 items-center gap-2 pr-2 pl-5 app-drag">
        <span className="font-mono text-[12px] text-muted select-text app-no-drag">{bead.id}</span>
        <IconButton
          label={expanded ? 'Shrink to the side' : 'Expand'}
          onClick={() => setExpanded(!expanded)}
          className="ml-auto app-no-drag"
        >
          {expanded ? <Minimize2Icon /> : <Maximize2Icon />}
        </IconButton>
        <IconButton label="Close" onClick={() => select(null)} className="app-no-drag">
          <XIcon />
        </IconButton>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-6">
        <div className={cn(expanded && 'mx-auto max-w-[760px] pt-4')}>
          {parent && (
            <BeadLink bead={parent} className="-ml-1.5 text-[12px] text-muted" onOpen={select} />
          )}
          <h1 className="text-[17px] leading-snug font-semibold select-text">{bead.title}</h1>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Select
              value={bead.status}
              items={statuses.map((value) => ({ value, label: statusLabel(value) }))}
              onValueChange={(value) => {
                if (value && value !== bead.status) void change(bead.id, { field: 'status', value })
              }}
            >
              <SelectTrigger aria-label="Status">
                <StatusMark status={bead.status} />
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {statuses.map((status) => (
                  <SelectItem key={status} value={status}>
                    <StatusMark status={status} />
                    {statusLabel(status)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select
              value={String(bead.priority)}
              items={PRIORITIES}
              onValueChange={(value) => {
                if (value && value !== String(bead.priority))
                  void change(bead.id, { field: 'priority', value: Number(value) })
              }}
            >
              <SelectTrigger aria-label="Priority">
                <PriorityMark priority={bead.priority} />
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PRIORITIES.map(({ value, label }) => (
                  <SelectItem key={value} value={value}>
                    <PriorityMark priority={Number(value)} />
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <AssigneePicker bead={bead} />
          </div>
          <p className="mt-3 text-[12px] text-muted">
            {[
              statusLabel(bead.issue_type),
              ...(bead.created_by ? [`by ${bead.created_by}`] : []),
              ...(bead.labels ?? []),
              `updated ${dateLabel(bead.updated_at)}`
            ].join(' · ')}
          </p>

          {error && (
            <p role="alert" className="mt-4 text-danger">
              {error}
            </p>
          )}
          <Links title="Waiting on" beads={openBlockers(bead, index.byId)} onOpen={select} />
          <Links title="Inside" beads={index.children.get(bead.id) ?? []} onOpen={select} />
          {detail && (
            <>
              <Text title="Description" text={detail.description} />
              <Text title="Acceptance criteria" text={detail.acceptance_criteria} />
              <Text title="Design" text={detail.design} />
              <Text title="Notes" text={detail.notes} />
              <Text title="Why it was closed" text={detail.close_reason} />
              <Comments detail={detail} />
            </>
          )}
        </div>
      </div>
    </SidePanel>
  )
}

function BeadLink({
  bead,
  className,
  onOpen
}: {
  bead: Bead
  className?: string
  onOpen: (id: string) => void
}): React.JSX.Element {
  return (
    <button
      type="button"
      onClick={() => onOpen(bead.id)}
      className={cn(
        'focus-ring flex max-w-full cursor-pointer items-center gap-2 rounded-[6px] px-1.5 py-1 text-left hover:bg-ink/5',
        className
      )}
    >
      <StatusMark status={bead.status} />
      <span className="truncate">{bead.title}</span>
    </button>
  )
}

function Links({
  title,
  beads,
  onOpen
}: {
  title: string
  beads: Bead[]
  onOpen: (id: string) => void
}): React.JSX.Element | null {
  if (beads.length === 0) return null
  return (
    <section className="mt-6">
      <h2 className="mb-1 font-medium">{title}</h2>
      {beads.map((bead) => (
        <BeadLink key={bead.id} bead={bead} className="-ml-1.5 w-full" onOpen={onOpen} />
      ))}
    </section>
  )
}

function Prose({ text }: { text: string }): React.JSX.Element {
  return (
    <div className="prose-bead select-text">
      <Markdown
        remarkPlugins={[remarkGfm]}
        components={{
          a: ({ href, children }) => (
            <a href={href} target="_blank" rel="noreferrer">
              {children}
            </a>
          )
        }}
      >
        {text}
      </Markdown>
    </div>
  )
}

function Text({ title, text }: { title: string; text?: string }): React.JSX.Element | null {
  if (!text) return null
  return (
    <section className="mt-6">
      <h2 className="mb-1.5 font-medium">{title}</h2>
      <Prose text={text} />
    </section>
  )
}

function Comments({ detail }: { detail: BeadDetail }): React.JSX.Element {
  const comment = useWorkspace((s) => s.comment)
  const draft = useWorkspace((s) => s.drafts[detail.id] ?? '')
  const setDraft = (text: string): void => useWorkspace.getState().setDraft(detail.id, text)
  const [sending, setSending] = useState(false)

  const send = async (): Promise<void> => {
    if (!draft.trim() || sending) return
    setSending(true)
    if (await comment(detail.id, draft.trim())) setDraft('')
    setSending(false)
  }

  return (
    <section className="mt-6">
      <h2 className="mb-1.5 font-medium">Comments</h2>
      {detail.comments?.map(({ id, author, text, created_at }) => (
        <article key={id} className="border-t border-line py-3">
          <p className="mb-1 text-[12px] text-muted">
            {author} · {dateLabel(created_at)}
          </p>
          <Prose text={text} />
        </article>
      ))}
      <form
        className="mt-1 flex flex-col items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault()
          void send()
        }}
      >
        <textarea
          aria-label="Add a comment"
          placeholder="Add a comment…"
          rows={3}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) void send()
          }}
          className={cn(INPUT, 'resize-y py-1.5')}
        />
        <Button type="submit" disabled={!draft.trim() || sending}>
          {sending ? 'Adding…' : 'Comment'}
        </Button>
      </form>
    </section>
  )
}
