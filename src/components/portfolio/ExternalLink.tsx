import { ArrowUpRight } from 'lucide-react'
import type { PortfolioLink } from '../../config/portfolio'

export function ExternalLink({ label, url }: PortfolioLink) {
  return (
    <a className="portfolio-link" href={url} target="_blank" rel="noreferrer">
      {label}
      <ArrowUpRight aria-hidden="true" />
      <span className="visually-hidden">(opens in a new tab)</span>
    </a>
  )
}
