import { create } from 'zustand'
import { persist } from 'zustand/middleware'

// In pixels, so the sidebar keeps its width as the window grows.
export const SIDEBAR = { width: 240, min: 180, max: 420 }

interface SidebarState {
  width: number
  setWidth: (width: number) => void
}

// Kept in localStorage between launches.
export const useSidebar = create<SidebarState>()(
  persist(
    (set) => ({
      width: SIDEBAR.width,
      setWidth: (width) => set({ width })
    }),
    {
      name: 'untai-sidebar',
      merge: (saved, current) => {
        const width = (saved as { width?: unknown } | undefined)?.width
        return typeof width === 'number' && Number.isFinite(width) ? { ...current, width } : current
      }
    }
  )
)
