/*
 * Everything the portfolio says. Only confirmed facts belong here: leave a field null or
 * a list empty and the interface labels it as missing, so nothing is ever implied.
 * Projects are in projects.ts, and achievements in achievements.ts.
 */

export interface PortfolioLink {
  label: string
  url: string
}

/** A dated entry: a job or a degree. */
export interface TimelineEntry {
  title: string
  organisation: string
  period: string
  details: string[]
}

interface PortfolioContent {
  name: string
  role: string
  /** Address of a profile photograph. Without one, the sign-in shows the name alone. */
  photo: string | null
  /** One entry per paragraph. */
  about: string[]
  skills: { group: string; items: string[] }[]
  experience: TimelineEntry[]
  education: TimelineEntry[]
  contact: { email: string | null; links: PortfolioLink[] }
}

export const portfolio: PortfolioContent = {
  name: 'Yarasani Charlson',
  role: 'AI Engineer',
  photo: null,
  about: [],
  skills: [],
  experience: [],
  education: [],
  contact: { email: null, links: [] },
}
