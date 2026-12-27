import { FileText } from 'lucide-react'
import { useEffect, useRef, useState, type RefObject } from 'react'
import { SECTIONS, type WindowState } from './navigation'
import type { SectionId } from './sections'

/** The strip along the bottom edge that calls the Dock up, as a share of the screen's height. */
const EDGE = 0.008
/** On touch, a tap this close to the bottom edge brings it up. */
const TOUCH_EDGE = 0.06
/** Delays before showing and hiding, so it does not flicker. */
const SHOW_DELAY = 70
const HIDE_DELAY = 450
/** How long it shows itself on first appearing, and when the window is closed. */
const HINT = 2600

interface DockProps {
  /** The desktop, whose bottom edge calls the Dock up. */
  desktop: RefObject<HTMLElement | null>
  section: SectionId
  windowState: WindowState
  /** Opens a section, bringing the window back if it was closed or minimized. */
  onOpenSection: (id: SectionId) => void
  /** The desktop's own windows folded into the Dock, shown after a divider, as on a Mac. */
  minimized?: { key: string; label: string; onRestore: () => void }[]
}

/**
 * The floating Dock. It keeps out of sight until the pointer reaches the very bottom of
 * the screen, anywhere along it, and goes again once the pointer has left both the Dock
 * and the edge. A tap on the bottom edge brings it up by touch; from the keyboard, a
 * "Show Dock" control appears when tabbed to. It has its own strip below the window, so
 * even when shown it covers nothing.
 */
export function Dock({ desktop, section, windowState, onOpenSection, minimized = [] }: DockProps) {
  const [shown, setShown] = useState(true)
  const dock = useRef<HTMLElement>(null)
  const timer = useRef(0)
  /** Brought up by touch or keyboard: stays until used or dismissed. */
  const pinned = useRef(false)
  const shownNow = useRef(true)
  /** Shows or hides it after `delay`, unless something holds it up. */
  const want = useRef<(show: boolean, delay: number) => void>(() => {})

  useEffect(() => {
    const root = desktop.current
    const element = dock.current
    if (!root || !element) return

    want.current = (show, delay) => {
      window.clearTimeout(timer.current)
      if (show === shownNow.current) return
      if (!show && (pinned.current || element.matches(':hover, :focus-within'))) return
      timer.current = window.setTimeout(() => {
        shownNow.current = show
        setShown(show)
      }, delay)
    }
    const atEdge = (y: number, share: number) => {
      const box = root.getBoundingClientRect()
      return box.bottom - y <= Math.max(3, box.height * share)
    }

    const onMove = (event: PointerEvent) => {
      if (event.pointerType === 'touch') return
      const over = element.contains(event.target as Node)
      const show = over || atEdge(event.clientY, EDGE)
      want.current(show, show ? (over ? 0 : SHOW_DELAY) : HIDE_DELAY)
    }
    // Leaving the screen through its bottom edge counts as reaching it
    const onLeave = (event: PointerEvent) =>
      want.current(atEdge(event.clientY, EDGE * 4), SHOW_DELAY)
    const onDown = (event: PointerEvent) => {
      const target = event.target as Node
      if (element.contains(target)) return
      if (event.pointerType === 'touch' && atEdge(event.clientY, TOUCH_EDGE)) {
        pinned.current = true
        want.current(true, 0)
      } else if (pinned.current) {
        // A tap anywhere else lets a pinned Dock go
        pinned.current = false
        want.current(false, 0)
      }
    }

    root.addEventListener('pointermove', onMove)
    root.addEventListener('pointerleave', onLeave)
    root.addEventListener('pointerdown', onDown)
    return () => {
      window.clearTimeout(timer.current)
      root.removeEventListener('pointermove', onMove)
      root.removeEventListener('pointerleave', onLeave)
      root.removeEventListener('pointerdown', onDown)
    }
  }, [desktop])

  // A look at the Dock when the desktop first appears, and again when the window closes,
  // so the way back to the portfolio is plain
  useEffect(() => {
    if (windowState !== 'closed' && shownNow.current === false) return
    window.clearTimeout(timer.current)
    shownNow.current = true
    setShown(true)
    timer.current = window.setTimeout(() => want.current(false, 0), HINT)
  }, [windowState])

  // And a look when a window is minimized into it, to show where it went
  const minimizedCount = useRef(minimized.length)
  useEffect(() => {
    const grew = minimized.length > minimizedCount.current
    minimizedCount.current = minimized.length
    if (!grew) return
    window.clearTimeout(timer.current)
    shownNow.current = true
    setShown(true)
    timer.current = window.setTimeout(() => want.current(false, 0), HINT)
  }, [minimized.length])

  const open = (run: () => void) => {
    run()
    // Brought up for the purpose by touch or keyboard, it goes once used
    if (pinned.current) {
      pinned.current = false
      want.current(false, HIDE_DELAY)
    }
  }

  const showFromKeyboard = () => {
    pinned.current = true
    window.clearTimeout(timer.current)
    shownNow.current = true
    setShown(true)
    requestAnimationFrame(() => dock.current?.querySelector('button')?.focus())
  }

  return (
    <>
      {/* Seen only when tabbed to: the keyboard's way to the Dock */}
      {!shown && (
        <button type="button" className="dock-reveal" onClick={showFromKeyboard}>
          Show Dock
        </button>
      )}
      <nav
        ref={dock}
        className={shown ? 'dock' : 'dock is-hidden'}
        aria-label="Dock"
        onKeyDown={(event) => {
          if (event.key !== 'Escape') return
          event.stopPropagation()
          pinned.current = false
          ;(document.activeElement as HTMLElement | null)?.blur()
          want.current(false, 0)
        }}
        onBlur={(event) => {
          // Focus leaving the Dock lets it go, as the pointer leaving would
          if (!event.currentTarget.contains(event.relatedTarget as Node)) {
            pinned.current = false
            want.current(false, HIDE_DELAY)
          }
        }}
      >
        <ul>
          {SECTIONS.map(({ id, label, icon: Icon }) => {
            // The dot marks the section the window shows, while it is open
            const current = windowState === 'open' && id === section
            return (
              <li key={id} className="dock-item">
                <button
                  type="button"
                  aria-label={label}
                  aria-current={current ? 'page' : undefined}
                  onClick={() => open(() => onOpenSection(id))}
                >
                  <Icon aria-hidden="true" />
                </button>
                <span className="dock-label" aria-hidden="true">
                  {label}
                </span>
              </li>
            )
          })}
          {minimized.length > 0 && <li className="dock-divider" aria-hidden="true" />}
          {minimized.map(({ key, label, onRestore }) => (
            <li key={key} className="dock-item">
              <button type="button" aria-label={`Restore ${label}`} onClick={() => open(onRestore)}>
                <FileText aria-hidden="true" />
              </button>
              <span className="dock-label" aria-hidden="true">
                {label}
              </span>
            </li>
          ))}
        </ul>
      </nav>
    </>
  )
}
