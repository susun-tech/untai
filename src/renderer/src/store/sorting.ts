import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import {
  BEAD_SORTS,
  EPIC_SORTS,
  type BeadSort,
  type EpicSort
} from '@renderer/features/board/model'

interface SortingState {
  epics: EpicSort
  beads: BeadSort
  setEpicSort: (sort: EpicSort) => void
  setBeadSort: (sort: BeadSort) => void
}

const isSort = (value: unknown): value is EpicSort => {
  const sort = value as Partial<EpicSort> | undefined
  return EPIC_SORTS.some((by) => by === sort?.by) && typeof sort?.descending === 'boolean'
}

// How the epics are ordered, and the beads in a view. Kept in localStorage between launches.
export const useSorting = create<SortingState>()(
  persist(
    (set) => ({
      epics: { by: 'completion', descending: true },
      beads: 'priority',
      setEpicSort: (epics) => set({ epics }),
      setBeadSort: (beads) => set({ beads })
    }),
    {
      name: 'untai-sorting',
      merge: (saved, current) => {
        const { epics, beads } = (saved as { epics?: unknown; beads?: unknown } | undefined) ?? {}
        return {
          ...current,
          epics: isSort(epics) ? epics : current.epics,
          beads: BEAD_SORTS.find((s) => s === beads) ?? current.beads
        }
      }
    }
  )
)
