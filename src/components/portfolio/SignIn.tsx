import { ArrowRight } from 'lucide-react'
import { useEffect, useState } from 'react'
import { portfolio } from '../../config/portfolio'
import { wallpaperImage } from '../../lib/textures'
import './sign-in.css'

/** Matches the length of the leaving animation in sign-in.css. */
const LEAVE_MS = 1100

function useNow() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 10_000)
    return () => clearInterval(timer)
  }, [])
  return now
}

/**
 * The laptop's welcome screen. It is scenery: there is no account and no password, and
 * choosing the profile simply opens the portfolio.
 */
export function SignIn({ onDone }: { onDone: () => void }) {
  const [leaving, setLeaving] = useState(false)
  const now = useNow()
  const { name, photo } = portfolio

  useEffect(() => {
    if (!leaving) return
    const timer = setTimeout(onDone, LEAVE_MS)
    return () => clearTimeout(timer)
  }, [leaving, onDone])

  return (
    <div
      className={leaving ? 'sign-in is-leaving' : 'sign-in'}
      style={{ backgroundImage: `url(${wallpaperImage()})` }}
    >
      <div className="sign-in-clock">
        <p>{now.toLocaleDateString('en', { weekday: 'long', month: 'long', day: 'numeric' })}</p>
        <time dateTime={now.toISOString()}>
          {now.toLocaleTimeString('en', { hour: 'numeric', minute: '2-digit', hour12: false })}
        </time>
      </div>

      <div className="sign-in-profile">
        {/* The profile itself can be chosen too. A photograph appears only if there is one. */}
        <button
          type="button"
          className="sign-in-person"
          aria-label={`Continue as ${name}`}
          disabled={leaving}
          onClick={() => setLeaving(true)}
        >
          {photo && <img src={photo} alt="" />}
          <span className="sign-in-name">{name}</span>
        </button>
        <button
          type="button"
          className="sign-in-continue"
          disabled={leaving}
          onClick={() => setLeaving(true)}
        >
          Continue
          <ArrowRight aria-hidden="true" />
        </button>
        <p className="sign-in-status" role="status">
          {leaving ? 'Welcome' : ''}
        </p>
      </div>
    </div>
  )
}
