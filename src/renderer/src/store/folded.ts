import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { View } from '@renderer/features/board/model'

type Kind = View['kind']

interface FoldedState {
  // The statuses whose beads the list hides, in each kind of view.
  folded: Partial<Record<Kind, string[]>>
  setFolded: (kind: Kind, status: string, folded: boolean) => void
}

// Kept in localStorage between launches.
export const useFolded = create<FoldedState>()(
  persist(
    (set) => ({
      folded: {},
      setFolded: (kind, status, fold) =>
        set(({ folded }) => {
          const others = (folded[kind] ?? []).filter((one) => one !== status)
          return { folded: { ...folded, [kind]: fold ? [...others, status] : others } }
        })
    }),
    { name: 'untai-folded' }
  )
)
