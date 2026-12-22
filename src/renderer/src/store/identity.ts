import { create } from 'zustand'
import { persist } from 'zustand/middleware'

interface IdentityState {
  // By project path: the name picked as one's own there, over the one bd goes by.
  names: Record<string, string>
  setName: (project: string, name: string) => void
}

// Kept in localStorage between launches.
export const useIdentity = create<IdentityState>()(
  persist(
    (set) => ({
      names: {},
      setName: (project, name) => set((s) => ({ names: { ...s.names, [project]: name } }))
    }),
    { name: 'untai-identity' }
  )
)
