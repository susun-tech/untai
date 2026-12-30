import type { Project } from '@shared/types'
import { FolderOpenIcon, XIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Logo } from '@renderer/components/Logo'
import { Button, IconButton } from '@renderer/components/ui'
import { SettingsButton } from '@renderer/features/settings/SettingsButton'
import { UpdateBadge } from '@renderer/features/updates/UpdateBadge'
import { UpdateCards } from '@renderer/features/updates/UpdateCards'
import { dateLabel } from '@renderer/lib/labels'
import { useWorkspace } from '@renderer/store/workspace'
import { useHasWsl } from './useHasWsl'

export function ProjectPicker(): React.JSX.Element {
  const open = useWorkspace((s) => s.open)
  const [projects, setProjects] = useState<Project[]>([])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const hasWsl = useHasWsl()

  useEffect(() => {
    void window.api.projects.list().then(setProjects)
  }, [])

  const attempt = async (find: () => Promise<Project | null>): Promise<void> => {
    setBusy(true)
    setError(null)
    try {
      const project = await find()
      if (project) return open(project)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    }
    setBusy(false)
  }

  const forget = async (path: string): Promise<void> => {
    await window.api.projects.forget(path)
    setProjects(await window.api.projects.list())
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-11 shrink-0 items-center justify-end px-4 app-drag">
        <UpdateBadge align="end" />
      </div>
      <main className="mx-auto flex w-full max-w-[520px] flex-1 flex-col justify-center px-6 pb-24">
        <Logo className="mb-5 h-12 self-start" />
        <h1 className="text-[22px] font-semibold">Choose a project</h1>
        <p className="mt-1 text-muted">
          Open a folder that uses beads, with a .beads folder in it.
        </p>

        {projects.length > 0 && (
          <ul
            aria-label="Recent projects"
            className="mt-6 max-h-[45vh] divide-y divide-line overflow-y-auto rounded-[8px] border border-line bg-surface"
          >
            {projects.map((project) => (
              <li key={project.path} className="group flex items-center pr-2 hover:bg-ink/5">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void attempt(() => window.api.projects.open(project.path))}
                  className="focus-ring min-w-0 flex-1 cursor-pointer rounded-[8px] px-3 py-2.5 text-left ring-within"
                >
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="truncate font-medium">{project.name}</span>
                    <span className="shrink-0 text-[12px] text-muted">
                      {dateLabel(new Date(project.openedAt).toISOString())}
                    </span>
                  </span>
                  <span className="block truncate text-[12px] text-muted">{project.path}</span>
                </button>
                <IconButton
                  label={`Remove ${project.name} from this list`}
                  onClick={() => void forget(project.path)}
                  className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                >
                  <XIcon />
                </IconButton>
              </li>
            ))}
          </ul>
        )}

        <div className="mt-5 flex gap-2">
          <Button
            variant="primary"
            disabled={busy}
            onClick={() => void attempt(() => window.api.projects.choose())}
            className="h-8"
          >
            <FolderOpenIcon className="size-4" />
            Open folder…
          </Button>
          {hasWsl && (
            <Button
              disabled={busy}
              onClick={() => void attempt(() => window.api.projects.choose(true))}
              className="h-8"
            >
              Open folder in WSL…
            </Button>
          )}
        </div>
        {error && (
          <p role="alert" className="mt-4 text-danger">
            {error}
          </p>
        )}
      </main>
      <SettingsButton className="fixed bottom-2 left-2" />
      <UpdateCards />
    </div>
  )
}
