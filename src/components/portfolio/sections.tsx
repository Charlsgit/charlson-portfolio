import { portfolio, type TimelineEntry } from '../../config/portfolio'
import { projects, type Project } from '../../config/projects'
import { ExternalLink } from './ExternalLink'
import { Missing } from './Missing'

export type SectionId =
  | 'home'
  | 'about'
  | 'skills'
  | 'projects'
  | 'experience'
  | 'education'
  | 'contact'

export function Home({ onOpen }: { onOpen: (section: SectionId) => void }) {
  return (
    <div className="portfolio-home">
      <h1>{portfolio.name}</h1>
      <p className="portfolio-role">{portfolio.role}</p>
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
        <li key={project.id}>
          <button type="button" onClick={() => onSelect(project)}>
            <span className="portfolio-card-title">{project.title}</span>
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

function Timeline({ entries, missing }: { entries: TimelineEntry[]; missing: string }) {
  if (!entries.length) return <Missing>{missing}</Missing>
  return (
    <ol className="portfolio-timeline">
      {entries.map(({ title, organisation, period, details }) => (
        <li key={`${title}/${organisation}/${period}`}>
          <p className="portfolio-period">{period}</p>
          <h2>{title}</h2>
          <p>{organisation}</p>
          {details.length > 0 && (
            <ul className="portfolio-list">
              {details.map((detail) => (
                <li key={detail}>{detail}</li>
              ))}
            </ul>
          )}
        </li>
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

export function Contact() {
  const { email, links } = portfolio.contact
  if (!email && !links.length) {
    return <Missing>An email address and profile links will go here.</Missing>
  }
  return (
    <div className="portfolio-links">
      {email && (
        <a className="portfolio-link" href={`mailto:${email}`}>
          {email}
        </a>
      )}
      {links.map((link) => (
        <ExternalLink key={link.url} {...link} />
      ))}
    </div>
  )
}
