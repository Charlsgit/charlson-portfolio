import { ChevronLeft, ChevronRight, X } from 'lucide-react'
import { useEffect } from 'react'
import { achievements } from '../../config/achievements'
import { Missing } from '../portfolio/Missing'
import './wall.css'

interface WallPanelProps {
  selected: number | null
  onSelect: (index: number | null) => void
  onClose: () => void
}

/** Controls for the Wall of Fame, and the label of the achievement being looked at. */
export function WallPanel({ selected, onSelect, onClose }: WallPanelProps) {
  const achievement = selected === null ? null : achievements[selected]

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      if (selected === null) onClose()
      else onSelect(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [selected, onSelect, onClose])

  const step = (by: number) => {
    if (selected !== null) {
      onSelect((selected + by + achievements.length) % achievements.length)
    }
  }

  return (
    <div className="wall-panel">
      <button
        type="button"
        className="wall-close"
        aria-label={achievement ? 'Back to all achievements' : 'Return to the room'}
        onClick={() => (achievement ? onSelect(null) : onClose())}
      >
        <X aria-hidden="true" />
      </button>

      {achievement ? (
        <article key={achievement.id} className="wall-label" aria-live="polite">
          <h2>{achievement.title}</h2>
          {achievement.isPlaceholder && (
            <Missing>This is not a real award. It keeps a space on the wall.</Missing>
          )}
          <dl>
            <dt>Issued by</dt>
            <dd>{achievement.organisation ?? 'To be added'}</dd>
            <dt>Date</dt>
            <dd>{achievement.date ?? 'To be added'}</dd>
          </dl>
          <p>{achievement.description ?? 'The description will go here.'}</p>
          {!achievement.image && <p>No certificate image has been supplied.</p>}
          <div className="wall-steps">
            <button type="button" onClick={() => step(-1)}>
              <ChevronLeft aria-hidden="true" />
              Previous
            </button>
            <button type="button" onClick={() => step(1)}>
              Next
              <ChevronRight aria-hidden="true" />
            </button>
          </div>
        </article>
      ) : (
        // Keyboard and screen reader route to the frames; shown only while focused
        <ul className="wall-index">
          {achievements.map(({ id, title }, index) => (
            <li key={id}>
              <button type="button" onClick={() => onSelect(index)}>
                {title}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
