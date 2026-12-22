import type { Project } from '@shared/types'
import { ChevronRightIcon } from 'lucide-react'
import { useWorkspace } from '@renderer/store/workspace'

const CRUMB =
  'focus-ring flex min-w-0 cursor-pointer items-center gap-2 rounded-[4px] text-muted app-no-drag hover:text-ink'

export function Breadcrumb({
  project,
  title,
  inEpics
}: {
  project: Project
  title: string
  inEpics: boolean
}): React.JSX.Element {
  const show = useWorkspace((s) => s.show)
  return (
    <nav aria-label="Breadcrumb" className="min-w-0">
      <ol className="flex min-w-0 items-center gap-1.5">
        <li className="flex min-w-7 shrink-[3]">
          <button type="button" onClick={() => show({ kind: 'active' })} className={CRUMB}>
            <span
              aria-hidden
              className="flex size-5 shrink-0 items-center justify-center rounded-[5px] bg-accent text-[11px] font-semibold text-on-accent"
            >
              {project.name.charAt(0).toUpperCase()}
            </span>
            <span className="truncate @max-md:sr-only">{project.name}</span>
          </button>
        </li>
        {inEpics && (
          <li className="flex shrink-0 items-center gap-1.5 @max-md:hidden">
            <ChevronRightIcon aria-hidden className="size-3.5 text-muted" />
            <button type="button" onClick={() => show({ kind: 'epics' })} className={CRUMB}>
              All epics
            </button>
          </li>
        )}
        <li className="flex min-w-0 items-center gap-1.5">
          <ChevronRightIcon aria-hidden className="size-3.5 shrink-0 text-muted" />
          <h1 aria-current="page" title={title} className="truncate font-semibold">
            {title}
          </h1>
        </li>
      </ol>
    </nav>
  )
}
