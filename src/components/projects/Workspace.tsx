import { ArrowLeft, FileText } from 'lucide-react'
import type { Project } from '../../config/projects'
import type { WorkspaceKind } from '../../experience/useJourney'
import { Missing } from '../portfolio/Missing'

interface WorkspaceProps {
  project: Project
  kind: WorkspaceKind
  onBack: () => void
  onOpenDocument: () => void
}

/** Where a project's repository or demonstration opens on the laptop. */
export function Workspace({ project, kind, onBack, onOpenDocument }: WorkspaceProps) {
  const { title, repository, demo } = project
  return (
    <>
      <div className="workspace-bar">
        <button type="button" className="portfolio-back" onClick={onBack}>
          <ArrowLeft aria-hidden="true" />
          All projects
        </button>
        <button type="button" className="portfolio-back" onClick={onOpenDocument}>
          <FileText aria-hidden="true" />
          Documentation
        </button>
      </div>

      {kind === 'repository' ? (
        <>
          <h1>{title} repository</h1>
          {repository && (
            <p>
              {repository.url?.replace(/^https:\/\//, '') ??
                `github.com/${repository.owner}/${repository.name}`}
            </p>
          )}
          <Missing>The repository browser is the next part of this build.</Missing>
        </>
      ) : (
        <>
          <h1>Run {title}</h1>
          {demo ? (
            <>
              <p>{demo.reason}</p>
              <section>
                <h2>What it needs to run</h2>
                <ul className="portfolio-list">
                  {demo.requirements.map((requirement) => (
                    <li key={requirement}>{requirement}</li>
                  ))}
                </ul>
              </section>
            </>
          ) : (
            <Missing>No demonstration has been supplied for this project.</Missing>
          )}
        </>
      )}
    </>
  )
}
