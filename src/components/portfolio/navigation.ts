import {
  BrainCircuit,
  BriefcaseBusiness,
  FolderKanban,
  GraduationCap,
  House,
  Info,
  Mail,
  type LucideIcon,
} from 'lucide-react'
import type { SectionId } from './sections'

/** The portfolio's sections, in order, as the Dock shows them. */
export const SECTIONS: { id: SectionId; label: string; icon: LucideIcon }[] = [
  { id: 'home', label: 'Home', icon: House },
  // An information mark: a person's silhouette would read as an account or profile control
  { id: 'about', label: 'About Me', icon: Info },
  { id: 'experience', label: 'Experience', icon: BriefcaseBusiness },
  { id: 'skills', label: 'Skills', icon: BrainCircuit },
  { id: 'projects', label: 'Projects', icon: FolderKanban },
  { id: 'education', label: 'Education', icon: GraduationCap },
  { id: 'contact', label: 'Contact', icon: Mail },
]

/** The portfolio window: open, folded into the Dock, or closed with the desktop left showing. */
export type WindowState = 'open' | 'minimized' | 'closed'
