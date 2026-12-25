import { create } from 'zustand'
import { persist } from 'zustand/middleware'

// The list's columns that can be hidden, from left to right.
export const COLUMNS = ['author', 'assignee', 'created', 'updated'] as const
export type ColumnId = (typeof COLUMNS)[number]

interface ColumnsState {
  hidden: ColumnId[]
  setShown: (column: ColumnId, shown: boolean) => void
}

// Kept in localStorage between launches.
export const useColumns = create<ColumnsState>()(
  persist(
    (set) => ({
      hidden: [],
      setShown: (column, shown) =>
        set(({ hidden }) => ({
          hidden: COLUMNS.filter((one) => (one === column ? !shown : hidden.includes(one)))
        }))
    }),
    {
      name: 'untai-columns',
      merge: (saved, current) => {
        const { hidden } = (saved ?? {}) as { hidden?: unknown }
        const kept = Array.isArray(hidden) ? hidden : []
        return { ...current, hidden: COLUMNS.filter((one) => kept.includes(one)) }
      }
    }
  )
)
