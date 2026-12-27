import type { Bead, BeadDetail } from '@shared/types'
import { Maximize2Icon, Minimize2Icon, SearchIcon, XIcon } from 'lucide-react'
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps
} from 'react'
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
import { Tabs, TabsList, TabsPanel, TabsTab } from '@renderer/components/ui-sdk/tabs'
import { ShortId } from '@renderer/features/board/Card'
import {
  blockedBy,
  choicesOf,
  CLOSED,
  dependsOn,
  descendants,
  openBlockers,
  type Index
} from '@renderer/features/board/model'
import { EpicProgress } from '@renderer/features/epics/EpicProgress'
import {
  PRIORITIES,
  STATUSES,
  TYPES,
  dateLabel,
  initials,
  momentLabel,
  statusLabel
} from '@renderer/lib/labels'
import { MAC, withCommand } from '@renderer/lib/platform'
import { isShown } from '@renderer/lib/find'
import { cn } from '@renderer/lib/utils'
import { commentKey, commentWording, useSending, whileSending } from '@renderer/store/unsaved'
import { useWorkspace } from '@renderer/store/workspace'
import { AssigneePicker } from './AssigneePicker'
import { EpicPicker } from './EpicPicker'
import { Find } from './Find'
import { LabelPicker } from './LabelPicker'
import { Prose } from './Prose'
import { Texts } from './Texts'
import { Title } from './Title'

const TAB =
  '-mb-px h-9 rounded-none border-b-2 border-transparent px-0 font-medium text-muted ring-within hover:bg-transparent hover:text-ink data-selected:border-accent data-selected:bg-transparent data-selected:text-ink'

// What closes before anything is looked for under it.
const OVER =
  '[role="menu"], [role="dialog"], [role="alertdialog"], :popover-open:is([role="listbox"], :has([role="listbox"]))'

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
  const openBead = useWorkspace((s) => s.openBead)
  const hasPage =
    useWorkspace(({ view }) => view.kind !== 'epic' || view.id !== bead.id) &&
    index.epics.some((epic) => epic.bead.id === bead.id)
  const change = useWorkspace((s) => s.change)
  const expanded = useWorkspace((s) => s.expanded)
  const setExpanded = useWorkspace((s) => s.setExpanded)
  const revision = useWorkspace((s) => s.revision)
  const [detail, setDetail] = useState<BeadDetail | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [finding, setFinding] = useState(false)
  const body = useRef<HTMLDivElement>(null)
  const field = useRef<HTMLInputElement>(null)
  // On the comments if one is being written, or it would be out of sight.
  const [tab, setTab] = useState(() =>
    useWorkspace.getState().drafts[bead.id]?.trim() ? 'comments' : 'overview'
  )
  const tabsAt = useRef<HTMLDivElement>(null)
  const tabs = useRef<HTMLDivElement>(null)
  const overview = useRef<HTMLDivElement>(null)
  const comments = useRef<HTMLDivElement>(null)

  // What finding leaves behind: something to keep where it is on the screen, and where the focus goes.
  const left = useRef<{ topOf?: () => number; top: number; focus: Element | null }>(undefined)
  // The other tab starts at its top, with the tabs left where they are.
  useLayoutEffect(() => {
    if (left.current?.topOf) return
    const box = body.current!
    const above = tabsAt.current!.getBoundingClientRect().top - box.getBoundingClientRect().top
    if (above < 0) box.scrollTop += above
  }, [tab])

  const from = useRef<Element>(null)
  const find = useCallback((): void => {
    const at = document.activeElement
    if (!field.current?.form?.contains(at)) from.current = at
    setFinding(true)
    // It takes the focus itself when it appears.
    field.current?.focus()
    field.current?.select()
  }, [])
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== 'f' || !withCommand(event) || event.defaultPrevented) return
      if (document.querySelector(OVER)) return
      event.preventDefault()
      find()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [find])
  const toEnd = useCallback((): void => {
    body.current!.scrollTop = body.current!.scrollHeight
  }, [])

  // Both tabs show while finding. After that, only the one with what is being written, or else with
  // what was found, or what was read on to from there.
  const stopFinding = useCallback((): void => {
    const box = body.current!
    const active = document.activeElement
    const within = field.current?.form?.contains(active)
    const back = within ? from.current : active
    const writing = back instanceof HTMLTextAreaElement && box.parentElement!.contains(back)
    const now = { top: 0, focus: within ? back : null }
    left.current = now
    setFinding(false)

    const [found] = (CSS.highlights.get('found-current') ?? []) as Iterable<StaticRange>
    if (!found) return
    const { left: x, top, width, height } = box.getBoundingClientRect()
    const read = isShown(found, box)
      ? found.startContainer
      : document.elementFromPoint(x + width / 2, top + height / 2)
    if (!read || !box.contains(read)) return
    const next = comments.current!.contains(read)
      ? 'comments'
      : overview.current!.contains(read)
        ? 'overview'
        : null
    const kept = !writing
      ? null
      : overview.current!.contains(back)
        ? 'overview'
        : box.contains(back)
          ? null
          : 'comments'
    if (next && kept && next !== kept) return setTab(kept)
    if (next) setTab(next)
    const topOf = (): number => {
      const range = new Range()
      range.selectNodeContents(read)
      if (read === found.startContainer) range.setStart(read, found.startOffset)
      return range.getBoundingClientRect().top
    }
    left.current = { ...now, topOf, top: topOf() }
  }, [])
  useLayoutEffect(() => {
    const was = left.current
    left.current = undefined
    if (finding || !was) return
    const box = body.current!
    if (was.topOf) {
      box.scrollTop += was.topOf() - was.top
      // Not behind the tabs, which are back.
      const list = tabs.current!.getBoundingClientRect()
      const at = was.topOf()
      if (at >= list.top && at < list.bottom) box.scrollTop -= list.bottom + 8 - at
    }
    if (!(was.focus instanceof HTMLElement)) return
    was.focus.focus({ preventScroll: was.topOf !== undefined || !box.contains(was.focus) })
    // It was in the other tab, or has gone.
    if (document.activeElement !== was.focus) box.focus({ preventScroll: true })
  }, [finding])

  useEffect(() => {
    let current = true
    const read = (): void => {
      window.api.beads.show(project, bead.id).then(
        (shown) => {
          if (!current) return
          setDetail(shown)
          setError(null)
        },
        (cause: unknown) =>
          current && setError(cause instanceof Error ? cause.message : String(cause))
      )
    }
    // An arrow key held down in the list goes past beads that nobody will read, and bd answers one
    // at a time.
    const soon = setTimeout(read, 100)
    return () => {
      current = false
      clearTimeout(soon)
    }
  }, [project, bead.id, revision])

  const statuses = [...new Set([...STATUSES, bead.status])]
  // A project's own types are offered once something has them.
  const types = [
    ...new Set([
      ...TYPES.map(({ value }) => value),
      ...choicesOf([...index.byId.values()], 'type', []).map(({ value }) => value)
    ])
  ]
  const inside = useMemo(
    () => (bead.issue_type === 'epic' ? descendants(bead.id, index.children) : []),
    [bead, index]
  )
  const blocked = useMemo(() => blockedBy(bead.id, index.byId.values()), [bead.id, index])
  const loading = !detail && !error
  const count = detail?.comments?.length ?? bead.comment_count ?? 0
  const parent = bead.parent ? index.byId.get(bead.parent) : undefined

  // While finding, neither is hidden.
  const panel = (props: ComponentProps<'div'>): React.JSX.Element => (
    <div {...props} hidden={!finding && props.hidden} />
  )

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
          label="Find in this bead"
          hint={MAC ? '⌘F' : 'Ctrl+F'}
          onClick={() => {
            // Where the focus goes back to: on the button, its tooltip would take the next Escape.
            body.current?.focus({ preventScroll: true })
            find()
          }}
          className="ml-auto app-no-drag"
        >
          <SearchIcon />
        </IconButton>
        <IconButton
          label={expanded ? 'Shrink to the side' : 'Expand'}
          onClick={() => setExpanded(!expanded)}
          className="app-no-drag"
        >
          {expanded ? <Minimize2Icon /> : <Maximize2Icon />}
        </IconButton>
        <IconButton label="Close" onClick={() => openBead(null)} className="app-no-drag">
          <XIcon />
        </IconButton>
      </header>

      {finding && (
        <div className="shrink-0 px-5 pb-3">
          <div className={cn(expanded && 'mx-auto max-w-[760px]')}>
            <Find body={body} field={field} expanded={expanded} onClose={stopFinding} />
          </div>
        </div>
      )}

      {/* Reaches a little under the header, or it would cut off the title field's ring. */}
      <div
        ref={body}
        tabIndex={-1}
        data-finding={finding || undefined}
        className="-mt-1.5 min-h-0 flex-1 scroll-pt-12 overflow-y-auto px-5 pt-1.5 pb-6 outline-none"
      >
        <div className={cn(expanded && 'mx-auto max-w-[760px] pt-4')}>
          <div className="mb-1.5 flex min-h-6 items-center gap-0.5 empty:hidden">
            {parent && (
              <>
                <span className="mr-1 shrink-0 text-[12px] text-muted">Parent</span>
                {/* Any bead can have others inside it. */}
                {parent.issue_type === 'epic' && (
                  <span className="shrink-0 rounded-[4px] bg-accent/12 px-1.5 text-[11px] leading-[18px] font-medium text-accent">
                    Epic
                  </span>
                )}
                <BeadLink
                  bead={parent}
                  className="min-w-0 text-[12px] text-muted"
                  onOpen={openBead}
                />
              </>
            )}
            <EpicPicker bead={bead} index={index} />
          </div>
          <Title bead={bead} />

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Select
              value={bead.status}
              items={statuses.map((value) => ({ value, label: statusLabel(value) }))}
              onValueChange={(value) => {
                if (value && value !== bead.status)
                  void change([bead.id], { field: 'status', value })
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
                  void change([bead.id], { field: 'priority', value: Number(value) })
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
            <Select
              value={bead.issue_type}
              items={types.map((value) => ({ value, label: statusLabel(value) }))}
              onValueChange={(value) => {
                if (value && value !== bead.issue_type)
                  void change([bead.id], { field: 'issue_type', value })
              }}
            >
              <SelectTrigger aria-label="Type">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {types.map((type) => (
                  <SelectItem key={type} value={type}>
                    {statusLabel(type)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <AssigneePicker bead={bead} />
          </div>
          <LabelPicker bead={bead} />

          {error && (
            <p role="alert" className="mt-4 text-danger">
              {error}
            </p>
          )}
          {loading && <p className="sr-only">Loading…</p>}
          <div ref={tabsAt} />
          <Tabs value={tab} onValueChange={(next) => next && setTab(next)}>
            <TabsList
              ref={tabs}
              aria-label="Bead"
              className={cn(
                'sticky top-0 z-10 mt-4 flex-row gap-5 border-b border-line bg-surface',
                finding && 'hidden'
              )}
            >
              <TabsTab value="overview" className={TAB}>
                Overview
              </TabsTab>
              <TabsTab value="comments" className={TAB}>
                Comments
                {count > 0 && (
                  <span className="rounded-[4px] bg-ink/7 px-1.5 text-[11px] leading-[18px] text-muted tabular-nums">
                    {count}
                  </span>
                )}
              </TabsTab>
            </TabsList>
            <TabsPanel ref={overview} value="overview" keepMounted render={panel}>
              <Dates bead={bead} />
              <EpicProgress beads={inside} />

              {/* A closed one no longer waits for anything. */}
              {bead.status === CLOSED ? (
                <Links title="Depends on" beads={dependsOn(bead, index.byId)} onOpen={openBead} />
              ) : (
                <Links
                  title="Waiting on"
                  beads={openBlockers(bead, index.byId)}
                  onOpen={openBead}
                />
              )}
              <Links title="Blocks" beads={blocked} onOpen={openBead} />
              <Links
                title="Children"
                beads={index.children.get(bead.id) ?? []}
                onOpen={openBead}
                action={hasPage && <ShowInside id={bead.id} />}
              />
              {loading && <LoadingTexts />}
              {detail && (
                <>
                  <Texts
                    bead={detail}
                    onSaved={(field, text) =>
                      setDetail((shown) => shown && { ...shown, [field]: text })
                    }
                  />
                  {detail.close_reason && (
                    <section className="mt-6">
                      <h2 className="mb-1.5 font-medium">Why it was closed</h2>
                      <Prose text={detail.close_reason} />
                    </section>
                  )}
                </>
              )}
            </TabsPanel>
            <TabsPanel ref={comments} value="comments" keepMounted render={panel}>
              {finding && <h2 className="mt-6 mb-1.5 font-medium">Comments</h2>}
              {loading && <LoadingComments count={count} />}
              {detail && <Comments detail={detail} />}
            </TabsPanel>
          </Tabs>
        </div>
      </div>
      {detail && tab === 'comments' && (
        <div className="shrink-0 border-t border-line px-5 py-3">
          <div className={cn(expanded && 'mx-auto max-w-[760px]')}>
            <NewComment detail={detail} toEnd={toEnd} />
          </div>
        </div>
      )}
    </SidePanel>
  )
}

// In the place of the long texts and the comments, which the list comes without. Not seen at all for
// a bead that is passed by, or read at once.
const APPEARS =
  'flex flex-col transition-opacity delay-100 duration-200 starting:opacity-0 motion-reduce:duration-0'

function LoadingTexts(): React.JSX.Element {
  return (
    <div aria-hidden className={cn(APPEARS, 'mt-7 gap-2')}>
      <div className="shimmer mb-1 h-3 w-24" />
      <div className="shimmer h-3" />
      <div className="shimmer h-3 w-[94%]" />
      <div className="shimmer h-3 w-[97%]" />
      <div className="shimmer h-3 w-3/5" />
    </div>
  )
}

function LoadingComments({ count }: { count: number }): React.JSX.Element {
  return (
    <div aria-hidden className={APPEARS}>
      {Array.from({ length: Math.min(count, 3) }, (_, i) => (
        <div key={i} className="flex flex-col gap-2 border-line py-4 not-first:border-t">
          <div className="shimmer mb-1 h-2.5 w-32" />
          <div className="shimmer h-3" />
          <div className="shimmer h-3 w-2/3" />
        </div>
      ))}
    </div>
  )
}

function Dates({ bead }: { bead: Bead }): React.JSX.Element {
  const dates = [
    { label: 'Created', at: bead.created_at, by: bead.created_by },
    { label: 'Started', at: bead.started_at },
    { label: 'Updated', at: bead.updated_at }
  ]
  return (
    <dl className="mt-3 grid w-fit grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[12px] text-muted">
      {dates.map(
        ({ label, at, by }) =>
          at && (
            <div key={label} title={momentLabel(at)} className="contents">
              <dt>{label}</dt>
              <dd className="text-ink">
                {dateLabel(at)}
                {by && <span className="text-muted"> by {by}</span>}
              </dd>
            </div>
          )
      )}
    </dl>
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
      <ShortId id={bead.id} className="truncate-in-bead max-w-40 shrink-0 text-muted" />
      <span className="truncate-in-bead">{bead.title}</span>
    </button>
  )
}

function Links({
  title,
  beads,
  onOpen,
  action
}: {
  title: string
  beads: Bead[]
  onOpen: (id: string) => void
  action?: React.ReactNode
}): React.JSX.Element | null {
  if (beads.length === 0) return null
  return (
    <section className="mt-6">
      <div className="mb-1 flex items-center justify-between gap-2">
        <h2 className="font-medium">{title}</h2>
        {action}
      </div>
      {beads.map((bead) => (
        <BeadLink
          key={bead.id}
          bead={bead}
          className={cn('-ml-1.5 w-full', bead.status === CLOSED && 'text-muted')}
          onOpen={onOpen}
        />
      ))}
    </section>
  )
}

// To the epic's own board, list or hierarchy.
function ShowInside({ id }: { id: string }): React.JSX.Element {
  return (
    <button
      type="button"
      onClick={() => {
        const { show, setQuery } = useWorkspace.getState()
        setQuery('')
        show({ kind: 'epic', id })
      }}
      className="focus-ring cursor-pointer rounded-[6px] px-1.5 text-[12px] text-muted hover:text-ink"
    >
      Show only these
    </button>
  )
}

function Comments({ detail }: { detail: BeadDetail }): React.JSX.Element {
  if (!detail.comments?.length) return <p className="py-4 text-muted">No comments yet.</p>
  return (
    <>
      {detail.comments.map(({ id, author, text, created_at }) => (
        <article key={id} className="flex gap-3 border-line py-4 not-first-of-type:border-t">
          <span
            aria-hidden
            className="flex size-7 shrink-0 items-center justify-center rounded-full bg-accent/20 text-[11px] font-semibold select-none"
          >
            {initials(author)}
          </span>
          <div className="min-w-0 flex-1">
            <p className="mb-1 flex min-h-7 flex-wrap items-center gap-x-2 select-text">
              <span className="font-semibold wrap-anywhere">{author}</span>
              <time dateTime={created_at} className="text-[12px] text-muted">
                {momentLabel(created_at)}
              </time>
            </p>
            <Prose text={text} />
          </div>
        </article>
      ))}
    </>
  )
}

function NewComment({
  detail,
  toEnd
}: {
  detail: BeadDetail
  // Scrolls to the last comment.
  toEnd: () => void
}): React.JSX.Element {
  const comment = useWorkspace((s) => s.comment)
  const draft = useWorkspace((s) => s.drafts[detail.id] ?? '')
  const setDraft = (text: string): void => useWorkspace.getState().setDraft(detail.id, text)
  const sending = useSending(commentKey(detail.id))

  // A new one goes last, so it is scrolled to once it is read back.
  const count = detail.comments?.length ?? 0
  const sentAt = useRef<number>(undefined)
  useLayoutEffect(() => {
    if (sentAt.current === undefined || count <= sentAt.current) return
    sentAt.current = undefined
    toEnd()
  }, [count, toEnd])

  const send = async (): Promise<void> => {
    if (!draft.trim() || sending) return
    const { project } = useWorkspace.getState()
    sentAt.current = count
    await whileSending(commentKey(detail.id), commentWording(detail.id), async (saved) => {
      const worked = await comment(detail.id, draft.trim(), saved)
      if (!worked) sentAt.current = undefined
      // A copy of the project has a bead of the same id, and may be open by now.
      if (worked && useWorkspace.getState().project === project) setDraft('')
    })
  }

  return (
    <form
      className="flex items-end gap-2"
      onSubmit={(event) => {
        event.preventDefault()
        void send()
      }}
    >
      <textarea
        aria-label="Add a comment"
        placeholder="Add a comment…"
        readOnly={sending}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) void send()
        }}
        className={cn(
          INPUT,
          'block field-sizing-content max-h-[30vh] min-h-14 flex-1 resize-none py-1.5 leading-[1.55] ring-on-border'
        )}
      />
      <Button type="submit" disabled={!draft.trim() || sending}>
        {sending ? 'Adding…' : 'Comment'}
      </Button>
    </form>
  )
}
