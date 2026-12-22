import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { EPIC_SORTS, type EpicSort } from '@renderer/features/board/model'

type Place = 'overview' | 'sidebar'

interface SortingState {
  sorts: Record<Place, EpicSort>
  setSort: (place: Place, sort: EpicSort) => void
}

const isSort = (value: unknown): value is EpicSort => {
  const sort = value as Partial<EpicSort> | undefined
  return EPIC_SORTS.some((by) => by === sort?.by) && typeof sort?.descending === 'boolean'
}

// How each list of epics is ordered. Kept in localStorage between launches.
export const useSorting = create<SortingState>()(
  persist(
    (set) => ({
      sorts: {
        overview: { by: 'completion', descending: true },
        sidebar: { by: 'priority', descending: false }
      },
      setSort: (place, sort) => set((s) => ({ sorts: { ...s.sorts, [place]: sort } }))
    }),
    {
      name: 'untai-sorting',
      merge: (saved, current) => {
        const kept = (saved as { sorts?: Record<string, unknown> } | undefined)?.sorts
        const sorts = { ...current.sorts }
        for (const place of Object.keys(sorts) as Place[]) {
          const sort = kept?.[place]
          if (isSort(sort)) sorts[place] = sort
        }
        return { ...current, sorts }
      }
    }
  )
)
