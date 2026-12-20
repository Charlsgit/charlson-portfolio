import { CircleDashed } from 'lucide-react'

/** Says plainly that a piece of content has not been supplied yet. */
export function Missing({ children }: { children: string }) {
  return (
    <p className="portfolio-missing">
      <CircleDashed aria-hidden="true" />
      <span>
        <strong>Placeholder.</strong> {children}
      </span>
    </p>
  )
}
