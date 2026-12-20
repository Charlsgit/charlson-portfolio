import { Power } from 'lucide-react'
import './portfolio.css'

/** Shown for a moment after Power Off, before the display goes dark. */
export function ShutdownScreen() {
  return (
    <div className="shutdown" role="status">
      <Power aria-hidden="true" />
      <p>Shutting down</p>
      <div className="shutdown-line" aria-hidden="true" />
    </div>
  )
}
