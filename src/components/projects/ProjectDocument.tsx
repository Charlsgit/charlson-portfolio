import { FolderGit2, Play, X } from 'lucide-react'
import {
  Fragment,
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react'
import type { Project } from '../../config/projects'
import { loadReadme, rawBase, repositoryUrl } from '../../lib/github'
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

/** An address that may wrap after a slash, hyphen or underscore, and nowhere else. */
const Path = ({ children }: { children: string }) =>
  children.split(/(?<=[/_-])/).map((part, i) => (
    <Fragment key={i}>
      {i > 0 && <wbr />}
      <span className="word">{part}</span>
    </Fragment>
  ))

/** A missing detail, set on the curve as one piece. */
const Gap = ({ children }: { children: string }) => (
  <div data-bend>
    <Missing>{children}</Missing>
  </div>
)

/** A project's architecture, one stage at a time. Choosing a stage shows what it does. */
function Walkthrough({ note, steps }: NonNullable<Project['walkthrough']>) {
  const [current, setCurrent] = useState(0)
  const step = steps[current]
  return (
    <section>
      <h2>
        <Words>Architecture walkthrough</Words>
      </h2>
      <p>
        <Words>{note}</Words>
      </p>
      <ol className="document-steps">
        {steps.map(({ title }, index) => (
          <li key={title}>
            <button
              type="button"
              data-bend
              aria-pressed={index === current}
              onClick={() => setCurrent(index)}
            >
              {`${index + 1}. ${title}`}
            </button>
          </li>
        ))}
      </ol>
      {/* Keyed, so the words are measured afresh for the curve */}
      <div key={current} aria-live="polite">
        <h3>
          <Words>{`${current + 1}. ${step.title}`}</Words>
        </h3>
        <p>
          <Words>{step.text}</Words>
        </p>
      </div>
    </section>
  )
}

/** What the portfolio says about a project, above its README. */
function Overview({ project }: { project: Project }) {
  const { summary, highlights, capabilities, walkthrough, technologies } = project
  return (
    <div className="markdown document-overview">
      <h2>
        <Words>Overview</Words>
      </h2>
      <p>
        <Words>{summary}</Words>
      </p>
      {highlights.length > 0 && (
        <ul>
          {highlights.map((highlight) => (
            <li key={highlight}>
              <Words>{highlight}</Words>
            </li>
          ))}
        </ul>
      )}
      {capabilities && (
        <div className="document-capabilities">
          {capabilities.map(({ title, items }) => (
            <section key={title}>
              <h3>
                <Words>{title}</Words>
              </h3>
              <ul>
                {items.map((item) => (
                  <li key={item}>
                    <Words>{item}</Words>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
      {walkthrough && <Walkthrough {...walkthrough} />}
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
      {project.repository && (
        <h2 className="document-readme-heading">
          <Words>README</Words>
        </h2>
      )}
    </div>
  )
}

interface ProjectDocumentProps {
  project: Project
  onClose: () => void
  /** Whether the project is running in the hologram, in place of the README. */
  running?: boolean
  /** Runs the project in the hologram. Run Project is offered only with this, or a live site. */
  onRun?: () => void
}

/** A project's documentation, as projected above the desk. */
export function ProjectDocument({
  project,
  onClose,
  running = false,
  onRun,
}: ProjectDocumentProps) {
  const { title, repository, repositoryNote, liveUrl } = project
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
        {/* Set straight, in the part of the glass that looks almost level */}
        <div data-flat>
          <h1>
            <Words>{title}</Words>
          </h1>
          <p>
            {repository ? (
              <>
                <Words>README from</Words>{' '}
                <Path>{`github.com/${repository.owner}/${repository.name}`}</Path>
              </>
            ) : (
              <Words>{repositoryNote ?? ''}</Words>
            )}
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
          <Overview project={project} />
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
              {UNDOCUMENTED.map(([heading, text]) => (
                <section key={heading}>
                  <h2>
                    <Words>{heading}</Words>
                  </h2>
                  <Gap>{text}</Gap>
                </section>
              ))}
            </div>
          )}
        </div>
      </div>

      <Rule />
      <footer className="document-actions">
        {repository ? (
          // The repository itself, in a new tab of the visitor's own browser. A plain link
          // the visitor clicks, so no pop-up blocker stands in its way; the new tab gets no
          // hold on this page, and no referrer.
          <a
            className="document-link"
            data-bend
            href={repositoryUrl(repository)}
            target="_blank"
            rel="noopener noreferrer"
          >
            <FolderGit2 aria-hidden="true" />
            Access Repository
          </a>
        ) : (
          <button type="button" data-bend disabled>
            <FolderGit2 aria-hidden="true" />
            Repository unavailable
          </button>
        )}
        {onRun ? (
          <button
            type="button"
            data-bend
            className="is-primary"
            aria-pressed={running}
            onClick={onRun}
          >
            <Play aria-hidden="true" />
            Run Project
          </button>
        ) : (
          liveUrl && (
            // The live site, in a new tab, the same way as the repository
            <a
              className="document-link is-primary"
              data-bend
              href={liveUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              <Play aria-hidden="true" />
              Run Project
            </a>
          )
        )}
      </footer>
    </article>
  )
}
