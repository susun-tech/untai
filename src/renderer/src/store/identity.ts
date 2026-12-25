import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { useWorkspace } from './workspace'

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

// The name whose beads are Mine in the open project. Empty until it is known.
export function useMe(): string {
  const own = useWorkspace((s) => s.me)
  const path = useWorkspace((s) => s.project?.path)
  const picked = useIdentity((s) => (path ? s.names[path] : undefined))
  return picked ?? own
}
