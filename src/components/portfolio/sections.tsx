import { Check, ChevronDown, Copy, Mail, Phone } from 'lucide-react'
import { useEffect, useId, useState, type ReactNode } from 'react'
import { portfolio, type TimelineEntry } from '../../config/portfolio'
import { projects, type Project } from '../../config/projects'
import { copyText, siteOf } from '../../lib/sites'
import { Missing } from './Missing'
import { SiteIcon } from './SiteIcon'

export type SectionId =
  | 'home'
  | 'about'
  | 'experience'
  | 'skills'
  | 'projects'
  | 'education'
  | 'contact'

/** The landing page: who he is, then where to go. */
export function Home({ onOpen }: { onOpen: (section: SectionId) => void }) {
  return (
    <div className="portfolio-home">
      <div className="portfolio-identity">
        <h1>{portfolio.name}</h1>
        <p className="portfolio-role">
          <span className="portfolio-role-rule" aria-hidden="true" />
          {portfolio.role}
        </p>
      </div>
      <div className="portfolio-actions">
        <button type="button" className="is-primary" onClick={() => onOpen('projects')}>
          View projects
        </button>
        <button type="button" onClick={() => onOpen('about')}>
          About me
        </button>
        <button type="button" onClick={() => onOpen('contact')}>
          Contact
        </button>
      </div>
    </div>
  )
}

export function About() {
  if (!portfolio.about.length) return <Missing>A short biography will go here.</Missing>
  return portfolio.about.map((paragraph) => <p key={paragraph}>{paragraph}</p>)
}

export function Skills() {
  if (!portfolio.skills.length) {
    return <Missing>Skills will go here, grouped by area.</Missing>
  }
  return portfolio.skills.map(({ group, items }) => (
    <section key={group}>
      <h2>{group}</h2>
      <ul className="portfolio-tags">
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </section>
  ))
}

export function Projects({ onSelect }: { onSelect: (project: Project) => void }) {
  return (
    <ul className="portfolio-cards">
      {projects.map((project) => (
        <li key={project.id} className={project.featured ? 'is-featured' : undefined}>
          <button type="button" onClick={() => onSelect(project)}>
            {project.featured && <span className="portfolio-badge">{project.featured}</span>}
            <span className="portfolio-card-title">{project.title}</span>
            <span className="portfolio-card-tagline">{project.tagline}</span>
            <span className="portfolio-card-text">{project.summary}</span>
            <span className="portfolio-card-meta">
              {project.technologies.join(', ') || 'Technologies to be added'}
            </span>
          </button>
        </li>
      ))}
    </ul>
  )
}

const Details = ({ details }: { details: string[] }) => (
  <ul className="portfolio-list">
    {details.map((detail) => (
      <li key={detail}>{detail}</li>
    ))}
  </ul>
)

/**
 * One dated entry. With an overview it is a full role: overview, then its details folded
 * under a button that says how many there are, then its technologies or areas as tags.
 */
function TimelineItem({ entry, open: startsOpen }: { entry: TimelineEntry; open: boolean }) {
  const { title, organisation, period, overview, detailsTitle, details, areas } = entry
  const [open, setOpen] = useState(startsOpen)
  const panel = useId()

  return (
    <li className={overview ? 'portfolio-role' : undefined}>
      <p className="portfolio-period">{period}</p>
      <h2>{title}</h2>
      <p className="portfolio-organisation">{organisation}</p>
      {overview ? (
        <>
          <p className="portfolio-overview">{overview}</p>
          {details.length > 0 && (
            <>
              <button
                type="button"
                className="portfolio-expand"
                aria-expanded={open}
                aria-controls={panel}
                onClick={() => setOpen(!open)}
              >
                <ChevronDown aria-hidden="true" />
                {detailsTitle ?? 'Details'}
                <span className="portfolio-count">{details.length}</span>
              </button>
              <div id={panel} className="portfolio-details" hidden={!open}>
                <Details details={details} />
              </div>
            </>
          )}
          {areas && (
            <div className="portfolio-areas">
              <p>{areas.title}</p>
              <ul className="portfolio-tags">
                {areas.items.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          )}
        </>
      ) : (
        details.length > 0 && <Details details={details} />
      )}
    </li>
  )
}

function Timeline({ entries, missing }: { entries: TimelineEntry[]; missing: string }) {
  if (!entries.length) return <Missing>{missing}</Missing>
  return (
    <ol className="portfolio-timeline">
      {entries.map((entry, index) => (
        // The most recent role starts open
        <TimelineItem
          key={`${entry.title}/${entry.organisation}/${entry.period}`}
          entry={entry}
          open={index === 0}
        />
      ))}
    </ol>
  )
}

export const Experience = () => (
  <Timeline
    entries={portfolio.experience}
    missing="Roles will go here, with organisation and dates."
  />
)

export const Education = () => (
  <Timeline
    entries={portfolio.education}
    missing="Qualifications will go here, with institution and dates."
  />
)

/** How long the result of a copy shows in its card, in milliseconds. */
const COPY_FEEDBACK_MS = 1800

/**
 * An email address or phone number, copied in place rather than handed to another
 * program. The card carries no label of its own: only after a copy does it say so, and
 * only if the copy worked.
 */
function CopyCard({ icon, label, value }: { icon: ReactNode; label: string; value: string }) {
  // `at` tells one copy from the next, so a second click restarts the feedback
  const [result, setResult] = useState<{ copied: boolean; at: number } | null>(null)
  useEffect(() => {
    if (!result) return
    const timer = setTimeout(() => setResult(null), COPY_FEEDBACK_MS)
    return () => clearTimeout(timer)
  }, [result])

  const message = !result
    ? ''
    : result.copied
      ? `${label} copied`
      : `Copying is not available here. The ${label.toLowerCase()} is ${value}.`
  return (
    <>
      <button
        type="button"
        className={result ? 'contact-card is-showing-result' : 'contact-card'}
        onClick={async () => setResult({ copied: await copyText(value), at: Date.now() })}
      >
        {icon}
        <span className="contact-name">{label}</span>
        <span className="contact-detail">{value}</span>
        {result && (
          <span
            key={result.at}
            className={result.copied ? 'contact-action' : 'contact-action is-unavailable'}
            aria-hidden="true"
          >
            {result.copied ? <Check /> : <Copy />}
            {result.copied ? 'Copied!' : 'Copy unavailable'}
          </span>
        )}
      </button>
      <span className="visually-hidden" role="status">
        {message}
      </span>
    </>
  )
}

export function Contact() {
  const { email, phone, links } = portfolio.contact
  if (!email && !phone && !links.length) {
    return <Missing>An email address and profile links will go here.</Missing>
  }
  return (
    <ul className="contact-grid">
      {email && (
        <li>
          <CopyCard icon={<Mail aria-hidden="true" />} label="Email" value={email} />
        </li>
      )}
      {phone && (
        <li>
          <CopyCard icon={<Phone aria-hidden="true" />} label="Phone" value={phone} />
        </li>
      )}
      {links.map((link) => {
        const site = siteOf(link.url)
        return (
          <li key={link.url}>
            {/* A plain link the visitor clicks, so no pop-up blocker stands in its way. The
                new tab gets no hold on this page, and no referrer. */}
            <a className="contact-card" href={link.url} target="_blank" rel="noopener noreferrer">
              <SiteIcon kind={site.kind} />
              <span className="contact-name">{link.label}</span>
              <span className="contact-detail">{site.handle}</span>
            </a>
          </li>
        )
      })}
    </ul>
  )
}
