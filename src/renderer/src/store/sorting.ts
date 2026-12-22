import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import {
  BEAD_SORTS,
  EPIC_SORTS,
  type BeadSort,
  type EpicSort
} from '@renderer/features/board/model'

type Place = 'overview' | 'sidebar'

interface SortingState {
  sorts: Record<Place, EpicSort>
  beads: BeadSort
  setSort: (place: Place, sort: EpicSort) => void
  setBeadSort: (sort: BeadSort) => void
}

const isSort = (value: unknown): value is EpicSort => {
  const sort = value as Partial<EpicSort> | undefined
  return EPIC_SORTS.some((by) => by === sort?.by) && typeof sort?.descending === 'boolean'
}

// How each list of epics is ordered, and the beads in a view. Kept in localStorage between launches.
export const useSorting = create<SortingState>()(
  persist(
    (set) => ({
      sorts: {
        overview: { by: 'completion', descending: true },
        sidebar: { by: 'priority', descending: false }
      },
      beads: 'priority',
      setBeadSort: (beads) => set({ beads }),
      setSort: (place, sort) => set((s) => ({ sorts: { ...s.sorts, [place]: sort } }))
    }),
    {
      name: 'untai-sorting',
      merge: (saved, current) => {
        const { sorts: kept, beads } =
          (saved as { sorts?: Record<string, unknown>; beads?: unknown } | undefined) ?? {}
        const sorts = { ...current.sorts }
        for (const place of Object.keys(sorts) as Place[]) {
          const sort = kept?.[place]
          if (isSort(sort)) sorts[place] = sort
        }
        return { ...current, sorts, beads: BEAD_SORTS.find((s) => s === beads) ?? current.beads }
      }
    }
  )
)
