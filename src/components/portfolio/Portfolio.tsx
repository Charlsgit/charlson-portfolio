import {
  BrainCircuit,
  BriefcaseBusiness,
  FolderKanban,
  GraduationCap,
  House,
  Mail,
  Power,
  UserRound,
  type LucideIcon,
} from 'lucide-react'
import { useState } from 'react'
import { portfolio } from '../../config/portfolio'
import type { Project } from '../../config/projects'
import type { ProjectWorkspace } from '../../experience/useJourney'
import { Workspace } from '../projects/Workspace'
import { ScrollArea } from '../ui/ScrollArea'
import './portfolio.css'
import {
  About,
  Contact,
  Education,
  Experience,
  Home,
  Projects,
  Skills,
  type SectionId,
} from './sections'

const SECTIONS: { id: SectionId; label: string; icon: LucideIcon }[] = [
  { id: 'home', label: 'Home', icon: House },
  { id: 'about', label: 'About Me', icon: UserRound },
  { id: 'skills', label: 'Skills', icon: BrainCircuit },
  { id: 'projects', label: 'Projects', icon: FolderKanban },
  { id: 'experience', label: 'Experience', icon: BriefcaseBusiness },
  { id: 'education', label: 'Education', icon: GraduationCap },
  { id: 'contact', label: 'Contact', icon: Mail },
]

interface PortfolioProps {
  /** Lays the interface out for upright screens. */
  narrow: boolean
  /** A project's repository or demonstration, in place of the current section. */
  workspace: ProjectWorkspace | null
  /** Opens a project's documentation in the hologram. */
  onSelectProject: (project: Project) => void
  onCloseWorkspace: () => void
  /** Shuts the laptop down and ends the visit at the desk. */
  onPowerOff: () => void
}

/** The portfolio shown on the laptop's display. */
export function Portfolio({
  narrow,
  workspace,
  onSelectProject,
  onCloseWorkspace,
  onPowerOff,
}: PortfolioProps) {
  const [section, setSection] = useState<SectionId>('home')
  const label = SECTIONS.find(({ id }) => id === section)?.label

  const openSection = (id: SectionId) => {
    setSection(id)
    if (workspace) onCloseWorkspace()
  }

  const renderSection = () => {
    switch (section) {
      case 'home':
        return <Home onOpen={openSection} />
      case 'about':
        return <About />
      case 'skills':
        return <Skills />
      case 'projects':
        return <Projects onSelect={onSelectProject} />
      case 'experience':
        return <Experience />
      case 'education':
        return <Education />
      case 'contact':
        return <Contact />
    }
  }

  return (
    <div className={narrow ? 'portfolio is-narrow' : 'portfolio'}>
      <nav className="portfolio-nav" aria-label="Portfolio sections">
        <p className="portfolio-owner">{portfolio.name}</p>
        <ul>
          {SECTIONS.map(({ id, label, icon: Icon }) => (
            <li key={id}>
              <button
                type="button"
                aria-current={id === section ? 'page' : undefined}
                onClick={() => openSection(id)}
              >
                <Icon aria-hidden="true" />
                {label}
              </button>
            </li>
          ))}
        </ul>
        <button type="button" className="portfolio-power" onClick={onPowerOff}>
          <Power aria-hidden="true" />
          Power Off
        </button>
      </nav>

      {/* Keyed, so each view starts at the top and plays its entrance */}
      <ScrollArea
        key={workspace ? `${workspace.kind}/${workspace.project.id}` : section}
        className="portfolio-view"
        aria-label={workspace?.project.title ?? label}
      >
        {workspace ? (
          <Workspace
            {...workspace}
            onBack={onCloseWorkspace}
            onOpenDocument={() => onSelectProject(workspace.project)}
          />
        ) : (
          <>
            {section !== 'home' && <h1>{label}</h1>}
            {renderSection()}
          </>
        )}
      </ScrollArea>
    </div>
  )
}
