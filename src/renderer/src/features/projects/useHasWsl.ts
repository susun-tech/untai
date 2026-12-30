import { useEffect, useState } from 'react'

export function useHasWsl(): boolean {
  const [has, setHas] = useState(false)
  useEffect(() => {
    void window.api.projects.hasWsl().then(setHas)
  }, [])
  return has
}
