import type { Project, SyncReport, SyncResult } from '@shared/types'
import { toast } from '@ui-sdk/react/toast'
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { replacedLabel, reportLabel } from '@renderer/lib/labels'
import { useWorkspace } from './workspace'

export interface PastSync {
  at: string
  report: SyncReport
}

interface SyncingState {
  // The paths of the projects syncing now.
  running: string[]
  // When each project last synced from here. A git hook or a terminal can sync it too.
  last: Record<string, string>
  // The latest syncs that changed something, by project, newest first.
  past: Record<string, PastSync[]>
  sync: (project: Project, anyway?: boolean) => Promise<void>
}

const SHOWN = 5
const KEPT = 20

const isEmpty = ({ received, receivedMemories, sent, replaced }: SyncReport): boolean =>
  [received, receivedMemories, sent ?? [], replaced].every((part) => part.length === 0)

const listed = (lines: string[]): string =>
  [
    ...lines.slice(0, SHOWN),
    ...(lines.length > SHOWN ? [`and ${lines.length - SHOWN} more`] : [])
  ].join('\n')

const STOPPED = {
  conflict: {
    title: 'Not synced: a change clashes',
    description:
      'bd couldn’t tell which side to keep, as when a bead edited here was deleted elsewhere. Nothing was sent, and your changes are safe on this computer. Run bd dolt pull in a terminal to sort it out.'
  },
  busy: {
    title: 'Not synced: somebody else is syncing',
    description: 'Your changes are safe on this computer. Try again in a moment.'
  },
  stuck: {
    title: 'Not synced: the database has unfinished changes',
    description:
      'Your changes are safe on this computer. Run bd sync in a terminal to see what is in the way.'
  },
  'no-remote': {
    title: 'Nowhere to sync to',
    description:
      'This project’s beads are only on this computer. Set up a remote with bd dolt remote add.'
  }
}

// The notice can outlast the project it is about being open.
async function seeHistory(project: Project): Promise<void> {
  if (useWorkspace.getState().project?.path !== project.path) {
    try {
      const opened = await window.api.projects.open(project.path)
      if (!opened) return
      useWorkspace.getState().open(opened)
    } catch (error) {
      toast.error('Couldn’t open that project', {
        description: error instanceof Error ? error.message : String(error)
      })
      return
    }
  }
  useWorkspace.getState().show({ kind: 'syncs' })
}

export const useSyncing = create<SyncingState>()(
  persist(
    (set, get) => ({
      running: [],
      last: {},
      past: {},
      sync: async (project, anyway = false) => {
        if (get().running.includes(project.path)) return
        const id = `sync ${project.path}`
        toast.dismiss(id)
        set((s) => ({ running: [...s.running, project.path] }))
        let result: SyncResult | null = null
        let failure = ''
        try {
          result = await window.api.beads.sync(project.path, anyway)
        } catch (error) {
          failure = error instanceof Error ? error.message : String(error)
        }
        const isOpen = useWorkspace.getState().project?.path === project.path
        if (isOpen) await useWorkspace.getState().load()
        set((s) => ({ running: s.running.filter((path) => path !== project.path) }))

        // These stay until closed: whoever pressed Sync may have looked away.
        const stays = { id, duration: Infinity }
        const where = isOpen ? '' : ` ${project.name}`
        if (!result) {
          toast.error(`Couldn’t sync${where}`, {
            ...stays,
            description: `Your changes are safe on this computer. bd said:\n${failure.split('\n\n')[0]}`
          })
        } else if (result.status === 'duplicates') {
          toast.error(`Not synced${where}: some beads share a title`, {
            ...stays,
            description: `Copies can come from a bad import, and syncing would spread them.\n${listed(result.titles)}`,
            action: { label: 'Sync anyway', onAction: () => void get().sync(project, true) }
          })
        } else if (result.status !== 'synced') {
          const { title, description } = STOPPED[result.status]
          toast.error(title, { ...stays, description })
        } else {
          const at = new Date().toISOString()
          const { report } = result
          set((s) => ({ last: { ...s.last, [project.path]: at } }))
          if (!report) {
            toast.success(`Synced${where}`, {
              id,
              description: 'Couldn’t read the beads back to say what changed.'
            })
            return
          }
          if (isEmpty(report)) {
            toast.success(`Synced${where}`, {
              id,
              description: 'Nothing came in, and bd listed no beads to send.'
            })
            return
          }
          set((s) => ({
            past: {
              ...s.past,
              [project.path]: [{ at, report }, ...(s.past[project.path] ?? [])].slice(0, KEPT)
            }
          }))
          const { received, receivedMemories, replaced } = report
          const summary = reportLabel(report)
          const action = { label: 'See what changed', onAction: () => void seeHistory(project) }
          if (replaced.length > 0)
            toast.warning(`Synced${where}, and some changes were replaced`, {
              ...stays,
              description: `${summary}\nThese were changed here and elsewhere. The newer change was kept.\n${listed(replaced.map(replacedLabel))}`,
              action
            })
          else
            toast.success(`Synced${where}`, {
              id,
              description: summary,
              action,
              duration: received.length + receivedMemories.length > 0 ? Infinity : 8000
            })
        }
      }
    }),
    { name: 'untai-syncing', partialize: ({ last, past }) => ({ last, past }) }
  )
)
