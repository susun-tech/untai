import { useEffect } from 'react'
import { Notices } from './components/Notices'
import { ProjectPicker } from './features/projects/ProjectPicker'
import { Updating } from './features/updates/Updating'
import { Workspace } from './features/workspace/Workspace'
import { useWorkspace } from './store/workspace'

export function App(): React.JSX.Element {
  const project = useWorkspace((s) => s.project)

  useEffect(() => {
    document.title = project ? `${project.name} — Untai` : 'Untai'
  }, [project])

  return (
    <>
      {project ? <Workspace key={project.path} project={project} /> : <ProjectPicker />}
      <Updating />
      <Notices />
    </>
  )
}
