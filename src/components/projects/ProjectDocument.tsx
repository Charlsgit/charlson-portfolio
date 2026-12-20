import { FolderGit2, Play, X } from 'lucide-react'
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import type { Project, ProjectImage } from '../../config/projects'
import type { WorkspaceKind } from '../../experience/useJourney'
import { loadReadme, rawBase } from '../../lib/github'
import { Missing } from '../portfolio/Missing'
import { Rule } from './Plate'
import './projects.css'
import { useCurvedLayout } from './useCurvedLayout'
import { Words } from './Words'

// Loaded with the first project, so the opening scene does not carry the parser
const Markdown = lazy(() => import('./Markdown'))

type Readme =
  | { status: 'loading' }
  | { status: 'ready'; source: string }
  | { status: 'failed' }

function useReadme(repository: Project['repository']) {
  const [readme, setReadme] = useState<Readme>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!repository) return
    let current = true
    loadReadme(repository).then(
      (source) => current && setReadme({ status: 'ready', source }),
      () => current && setReadme({ status: 'failed' }),
    )
    return () => {
      current = false
    }
  }, [repository, attempt])

  const retry = useCallback(() => {
    setReadme({ status: 'loading' })
    setAttempt((count) => count + 1)
  }, [])
  return { readme, retry }
}

/** What will be shown once a project has no README but its details are supplied. */
const UNDOCUMENTED = [
  ['Problem', 'The problem it solves will go here.'],
  ['Solution', 'The proposed solution will go here.'],
  ['System architecture', 'The architecture will go here.'],
  ['Key features', 'The main features will go here.'],
  ['Installation and setup', 'Setup instructions will go here.'],
] as const

const Loading = () => (
  <p role="status">
    <Words>Loading the README</Words>
  </p>
)

/** A missing detail, set on the curve as one piece. */
const Gap = ({ children }: { children: string }) => (
  <div data-bend>
    <Missing>{children}</Missing>
  </div>
)

function Pictures({ title, images }: { title: string; images: ProjectImage[] }) {
  return (
    <section>
      <h2>
        <Words>{title}</Words>
      </h2>
      {images.length ? (
        images.map(({ src, alt }) => (
          <figure key={src}>
            <img src={src} alt={alt} loading="lazy" decoding="async" data-bend />
            <figcaption>
              <Words>{alt}</Words>
            </figcaption>
          </figure>
        ))
      ) : (
        <Gap>{`No ${title.toLowerCase()} have been supplied for this project.`}</Gap>
      )}
    </section>
  )
}

interface ProjectDocumentProps {
  project: Project
  onClose: () => void
  onOpenWorkspace: (kind: WorkspaceKind) => void
  /** Whether the project is running in the hologram, in place of the README. */
  running?: boolean
  /** Runs the project in the hologram; without it, Run Project opens it on the laptop. */
  onRun?: () => void
}

/** A project's documentation, as projected above the desk. */
export function ProjectDocument({
  project,
  onClose,
  onOpenWorkspace,
  running = false,
  onRun,
}: ProjectDocumentProps) {
  const { title, summary, repository, repositoryNote, technologies } = project
  const { readme, retry } = useReadme(repository)

  const root = useRef<HTMLElement>(null)
  useCurvedLayout(root)

  return (
    <article
      ref={root}
      className={running ? 'document is-running' : 'document'}
      aria-label={`${title} documentation`}
      inert={running}
    >
      <header className="document-header">
        <div>
          <h1>
            <Words>{title}</Words>
          </h1>
          <p>
            <Words>
              {repository
                ? `README from github.com/${repository.owner}/${repository.name}`
                : (repositoryNote ?? '')}
            </Words>
          </p>
        </div>
        <button type="button" data-bend aria-label="Close documentation" onClick={onClose}>
          <X aria-hidden="true" />
        </button>
      </header>
      <Rule />

      <div className="document-body" data-scroller tabIndex={0}>
        {/* The curved layout measures from this element */}
        <div>
          {repository ? (
            <>
              {readme.status === 'ready' && (
                <Suspense fallback={<Loading />}>
                  <Markdown source={readme.source} base={rawBase(repository)} skipTitle />
                </Suspense>
              )}
              {readme.status === 'loading' && <Loading />}
              {readme.status === 'failed' && (
                <div role="alert">
                  <p>
                    <Words>The README could not be loaded from GitHub.</Words>
                  </p>
                  <button type="button" data-bend onClick={retry}>
                    Try again
                  </button>
                </div>
              )}
            </>
          ) : (
            <div className="markdown">
              <h2>
                <Words>Overview</Words>
              </h2>
              <p>
                <Words>{summary}</Words>
              </p>
              {UNDOCUMENTED.map(([heading, text]) => (
                <section key={heading}>
                  <h2>
                    <Words>{heading}</Words>
                  </h2>
                  <Gap>{text}</Gap>
                </section>
              ))}
              <h2>
                <Words>Technology stack</Words>
              </h2>
              {technologies.length ? (
                <p>
                  <Words>{technologies.join(', ')}</Words>
                </p>
              ) : (
                <Gap>The technologies used will go here.</Gap>
              )}
            </div>
          )}

          <div className="markdown">
            <Pictures title="Screenshots" images={project.screenshots} />
            <Pictures title="Architecture diagrams" images={project.diagrams} />
          </div>
        </div>
      </div>

      <Rule />
      <footer className="document-actions">
        <button
          type="button"
          data-bend
          disabled={!repository}
          onClick={() => onOpenWorkspace('repository')}
        >
          <FolderGit2 aria-hidden="true" />
          {repository ? 'Access Repository' : 'Repository unavailable'}
        </button>
        <button
          type="button"
          data-bend
          className="is-primary"
          aria-pressed={onRun ? running : undefined}
          onClick={onRun ?? (() => onOpenWorkspace('demo'))}
        >
          <Play aria-hidden="true" />
          Run Project
        </button>
      </footer>
    </article>
  )
}
