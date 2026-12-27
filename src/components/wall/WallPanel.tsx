import { ChevronLeft, ChevronRight, Maximize2, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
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
  // Kept by id, so stepping to another achievement closes the certificate
  const [viewing, setViewing] = useState<string | null>(null)
  const [shown, setShown] = useState(0)
  // The certificate first, then any further pictures for this view only
  const pictures = achievement?.image
    ? [{ ...achievement.image, label: 'Certificate' }, ...(achievement.gallery ?? [])]
    : []
  const certificate =
    achievement?.image && viewing === achievement.id ? (pictures[shown] ?? pictures[0]) : null
  const viewButton = useRef<HTMLButtonElement>(null)

  const closeCertificate = () => {
    setViewing(null)
    viewButton.current?.focus()
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      // The certificate first, then the achievement, then the wall
      if (certificate) {
        setViewing(null)
        viewButton.current?.focus()
      } else if (selected === null) onClose()
      else onSelect(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [certificate, selected, onSelect, onClose])

  const step = (by: number) => {
    if (selected !== null) {
      onSelect((selected + by + achievements.length) % achievements.length)
    }
  }

  // Real entries leave out what is not known; stand-ins say what is still to come
  const detail = (value: string | null) =>
    value ?? (achievement?.isPlaceholder ? 'To be added' : null)
  const organisation = detail(achievement?.organisation ?? null)
  const date = detail(achievement?.date ?? null)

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
          {(organisation || date) && (
            <dl>
              {organisation && (
                <>
                  <dt>Issued by</dt>
                  <dd>{organisation}</dd>
                </>
              )}
              {date && (
                <>
                  <dt>Date</dt>
                  <dd>{date}</dd>
                </>
              )}
            </dl>
          )}
          <p>{achievement.description ?? 'The description will go here.'}</p>
          {achievement.image ? (
            <button
              ref={viewButton}
              type="button"
              className="wall-view"
              aria-haspopup="dialog"
              onClick={() => {
                setShown(0)
                setViewing(achievement.id)
              }}
            >
              <Maximize2 aria-hidden="true" />
              View certificate
            </button>
          ) : (
            <p>No certificate image has been supplied.</p>
          )}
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

      {achievement && certificate && (
        // The whole picture, as large as the window allows. A click outside it closes.
        <div
          className={pictures.length > 1 ? 'wall-viewer has-choices' : 'wall-viewer'}
          role="dialog"
          aria-modal="true"
          aria-label={`${achievement.title}: ${certificate.label.toLowerCase()}`}
          onClick={closeCertificate}
        >
          {pictures.length > 1 && (
            <div
              className="wall-viewer-choices"
              role="group"
              aria-label="Pictures"
              onClick={(event) => event.stopPropagation()}
            >
              {pictures.map(({ label }, index) => (
                <button
                  key={label}
                  type="button"
                  aria-pressed={pictures[shown] === undefined ? index === 0 : index === shown}
                  onClick={() => setShown(index)}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          {/* Keyed, so a picture still loading never shows under the other's label */}
          <img
            key={certificate.src}
            src={certificate.src}
            alt={certificate.alt}
            decoding="async"
            onClick={(event) => event.stopPropagation()}
          />
          <button
            type="button"
            className="wall-close"
            aria-label="Close certificate"
            autoFocus
            onClick={closeCertificate}
          >
            <X aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  )
}
