import { create } from 'zustand'
import { persist } from 'zustand/middleware'

// In pixels, so a panel keeps its width as the window grows. `rest` is the least it leaves for
// what is beside it, which has the same min-width in Workspace.
export const PANELS = {
  sidebar: { width: 240, min: 180, max: 420, rest: 620 },
  bead: { width: 440, min: 320, max: 900, rest: 300 }
}

export type PanelId = keyof typeof PANELS

interface PanelsState {
  widths: Record<PanelId, number>
  // Whether an open epic shows its progress.
  progress: boolean
  setWidth: (id: PanelId, width: number) => void
  setProgress: (progress: boolean) => void
}

// Kept in localStorage between launches.
export const usePanels = create<PanelsState>()(
  persist(
    (set) => ({
      widths: { sidebar: PANELS.sidebar.width, bead: PANELS.bead.width },
      progress: true,
      setWidth: (id, width) => set((s) => ({ widths: { ...s.widths, [id]: width } })),
      setProgress: (progress) => set({ progress })
    }),
    {
      name: 'untai-panels',
      merge: (saved, current) => {
        const { widths: kept, progress } = (saved ?? {}) as {
          widths?: Record<string, unknown>
          progress?: unknown
        }
        const widths = { ...current.widths }
        for (const id of Object.keys(widths) as PanelId[]) {
          const width = kept?.[id]
          if (typeof width === 'number' && Number.isFinite(width)) widths[id] = width
        }
        return { ...current, widths, progress: progress !== false }
      }
    }
  )
)
