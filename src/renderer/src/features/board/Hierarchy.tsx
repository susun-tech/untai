import { Tree, TreeGroup, TreeItem, TreeItemIndicator, TreeItemLabel } from '@ui-sdk/react/tree'
import { ChevronRightIcon } from 'lucide-react'
import { useMemo, useState } from 'react'
import { PriorityLevel, ProgressRing, StatusMark } from '@renderer/components/marks'
import { openOnKey } from '@renderer/lib/contextKey'
import { cn } from '@renderer/lib/utils'
import { useWorkspace } from '@renderer/store/workspace'
import { BeadMenu, Facts, ShortId } from './Card'
import { branchesOf, openBlockers, type Index, type TreeNode } from './model'

// Up to this many branches start open. A bigger project starts as a list of what is at the top.
const FEW = 25

export function Hierarchy({
  nodes,
  index,
  searching
}: {
  nodes: TreeNode[]
  index: Index
  searching: boolean
}): React.JSX.Element {
  const select = useWorkspace((s) => s.select)
  const openBead = useWorkspace((s) => s.openBead)
  const selected = useWorkspace((s) => s.selected)
  const branches = useMemo(() => branchesOf(nodes), [nodes])
  const [startOpen, setStartOpen] = useState(searching || branches.length <= FEW)
  // The branches that aren't as they started, so one that arrives later starts like the rest.
  const [flipped, setFlipped] = useState<ReadonlySet<string>>(new Set())
  const expanded = branches.filter((id) => startOpen !== flipped.has(id))

  const setAll = (open: boolean): void => {
    setStartOpen(open)
    setFlipped(new Set())
  }

  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
      {branches.length > 0 && (
        <div className="flex h-8 items-center gap-3 px-1 text-[12px]">
          <FoldButton label="Expand all" onClick={() => setAll(true)} />
          <FoldButton label="Collapse all" onClick={() => setAll(false)} />
        </div>
      )}
      <Tree
        aria-label="Hierarchy"
        activation="automatic"
        value={selected[0] ?? null}
        onValueChange={(id, { event }) => {
          // Typing a letter finds a row, and leaves the open bead as it is.
          const typed = event instanceof KeyboardEvent && /^\S$/.test(event.key)
          if (id && !typed) select([id])
        }}
        // It runs for a press as well, which only selects.
        onAction={(id, { event }) => event instanceof KeyboardEvent && openBead(id)}
        expandOnPress={false}
        expanded={expanded}
        onExpandedChange={(next) => {
          const open = new Set(next)
          setFlipped(new Set(branches.filter((id) => open.has(id) !== startOpen)))
        }}
      >
        <Nodes nodes={nodes} index={index} />
      </Tree>
    </div>
  )
}

function FoldButton({ label, onClick }: { label: string; onClick: () => void }): React.JSX.Element {
  return (
    <button
      type="button"
      onClick={onClick}
      className="focus-ring cursor-pointer rounded-[4px] text-muted hover:text-ink"
    >
      {label}
    </button>
  )
}

function Nodes({ nodes, index }: { nodes: TreeNode[]; index: Index }): React.JSX.Element[] {
  const openBead = useWorkspace((s) => s.openBead)
  return nodes.map(({ bead, context, children }) => {
    const progress = index.progress.get(bead.id)
    return (
      <TreeItem
        key={bead.id}
        value={bead.id}
        // The focus is on the item, but the menu is on the row inside it.
        onKeyDown={(event) => {
          const { target, currentTarget } = event
          if (target === currentTarget) openOnKey(event, currentTarget.querySelector('[data-bead]'))
        }}
        className="outline-none [&:focus-visible>[data-bead]]:outline-2 [&:focus-visible>[data-bead]]:-outline-offset-2 [&:focus-visible>[data-bead]]:outline-accent"
      >
        <BeadMenu beads={[bead]}>
          <TreeItemLabel
            data-bead={bead.id}
            onDoubleClick={({ target }) => {
              if (!(target as Element).closest('[data-fold]')) openBead(bead.id)
            }}
            className={cn(
              'flex h-8 cursor-pointer items-center gap-2 rounded-[6px] pr-2 pl-1 select-none hover:bg-ink/5 data-highlighted:bg-ink/5 data-selected:bg-accent/12',
              context && 'text-muted'
            )}
          >
            {children.length > 0 ? (
              <TreeItemIndicator
                data-fold
                className="group/fold flex size-5 shrink-0 items-center justify-center rounded-[4px] text-muted hover:bg-ink/10 hover:text-ink"
              >
                <ChevronRightIcon
                  aria-hidden
                  className="size-3.5 transition-transform duration-150 group-data-expanded/fold:rotate-90 motion-reduce:transition-none"
                />
              </TreeItemIndicator>
            ) : (
              <span className="size-5 shrink-0" />
            )}
            <StatusMark status={bead.status} />
            <PriorityLevel priority={bead.priority} />
            <ShortId id={bead.id} className="shrink-0 text-muted" />
            <span className={cn('min-w-0 truncate', children.length > 0 && 'font-medium')}>
              {bead.title}
            </span>
            {progress && (
              <span className="flex shrink-0 items-center gap-1 text-[12px] text-muted tabular-nums">
                <ProgressRing {...progress} />
                <span aria-hidden>
                  {progress.done}/{progress.total}
                </span>
              </span>
            )}
            <Facts bead={bead} blockers={openBlockers(bead, index.byId).length} />
          </TreeItemLabel>
        </BeadMenu>
        {children.length > 0 && (
          <TreeGroup className="ml-[13px] border-l border-line pl-2">
            <Nodes nodes={children} index={index} />
          </TreeGroup>
        )}
      </TreeItem>
    )
  })
}
