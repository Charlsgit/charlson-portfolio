import { useEffect, useRef } from 'react'

const INTERACTIVE =
  'button:not(:disabled), a[href], [role="button"], input, select, summary, ' +
  // A scrollbar track, only while there is something to scroll
  '.scroll-area-track:has(> .scroll-area-thumb:not([hidden]))'
/** Length of the pointer, kept on the display while the mouse is beyond its edge. */
const REACH = 15

/**
 * Areas drawn by the browser itself, such as the PDF viewer in Preview: a page of their
 * own, which reports no pointer movement back to this one.
 */
const NATIVE = '[data-native-pointer]'

/**
 * Last known mouse position, so the pointer can appear before the mouse next moves, and
 * what is under it. The only source of the pointer's position: pointermove's coordinates.
 */
const mouse = {
  x: -1,
  y: -1,
  isMouse: true,
  overNative: false,
  target: null as Element | null,
}

/** Follows exactly inside the display, and eases to a stop just within its far edge. */
const hold = (value: number, size: number) =>
  value > size ? size - Math.min(REACH, value - size) : Math.max(0, value)

/**
 * The pointer used on the laptop. It only draws: the real mouse keeps doing the pointing,
 * so clicks, scrolling and keyboard use are untouched. It lives inside the display's own
 * layer, which clips it. When the mouse goes past the display it waits at the nearest
 * edge, because the system pointer is hidden for as long as the laptop is in use.
 *
 * Over the browser's own viewers it cannot follow the mouse, so it hides there and the
 * system pointer shows instead; it comes back with the first movement outside them.
 *
 * It is drawn exactly where the mouse is: at the latest event's coordinates, once a frame,
 * with no prediction, easing or smoothing, and moved on its own compositor layer so
 * nothing is repainted. What is under it comes from the event rather than a hit test.
 */
export function AiCursor({ active }: { active: boolean }) {
  const layer = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const element = layer.current
    const surface = element?.parentElement
    const ripple = element?.querySelector('.ai-cursor-ripple')
    if (!element || !surface || !ripple) return

    const update = () => {
      const box = surface.getBoundingClientRect()
      const x = mouse.x - box.left
      const y = mouse.y - box.top
      const visible = active && mouse.isMouse && mouse.x >= 0 && !mouse.overNative
      element.classList.toggle('is-visible', visible)
      if (!visible) return
      element.style.setProperty('--x', `${hold(x, box.width)}px`)
      element.style.setProperty('--y', `${hold(y, box.height)}px`)
      // Past the edge, the drawn pointer is only resting there: the mouse is over the room,
      // so it must not look as if it could press what it rests on
      const held =
        mouse.x < box.left || mouse.y < box.top || mouse.x > box.right || mouse.y > box.bottom
      element.classList.toggle('is-held', held)
      element.classList.toggle('is-over', !held && !!mouse.target?.closest(INTERACTIVE))
    }
    // However many events arrive, the pointer is measured and drawn once a frame
    let frame = 0
    const schedule = () => {
      if (!frame) {
        frame = requestAnimationFrame(() => {
          frame = 0
          update()
        })
      }
    }
    /** What the pointer is over, and so whether it is entering one of the browser's viewers. */
    const onOver = (event: PointerEvent) => {
      mouse.target = event.target instanceof Element ? event.target : null
      // Movement seen here is movement outside a viewer, unless it is the viewer's own edge
      mouse.overNative = !!mouse.target?.closest(NATIVE)
      schedule()
    }
    const onMove = (event: PointerEvent) => {
      mouse.x = event.clientX
      mouse.y = event.clientY
      mouse.isMouse = event.pointerType === 'mouse'
      onOver(event)
    }
    const onLeave = () => {
      mouse.x = mouse.y = -1
      schedule()
    }
    const onPress = (event: PointerEvent) => {
      onMove(event)
      update()
      if (!element.classList.contains('is-visible')) return
      ripple.animate(
        [
          { opacity: 0.55, scale: 0.2 },
          { opacity: 0, scale: 1 },
        ],
        { duration: 420, easing: 'ease-out' },
      )
    }
    // What lies under a resting mouse changes when the page scrolls: only then a hit test
    const onScroll = () => {
      if (mouse.x < 0) return
      mouse.target = document.elementFromPoint(mouse.x, mouse.y)
      schedule()
    }

    update()
    const root = document.documentElement
    window.addEventListener('pointermove', onMove)
    // Entering a viewer, the last event this page sees is the pointer coming over it
    window.addEventListener('pointerover', onOver)
    window.addEventListener('pointerdown', onPress, true)
    root.addEventListener('pointerleave', onLeave)
    // What lies under a resting mouse changes when the page scrolls
    surface.addEventListener('scroll', onScroll, true)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerover', onOver)
      window.removeEventListener('pointerdown', onPress, true)
      root.removeEventListener('pointerleave', onLeave)
      surface.removeEventListener('scroll', onScroll, true)
    }
  }, [active])

  return (
    <div ref={layer} className="ai-cursor" aria-hidden="true">
      <span className="ai-cursor-glow" />
      <span className="ai-cursor-ripple" />
      <svg className="ai-cursor-pointer" viewBox="0 0 24 24">
        <path d="M2 2 L20.5 9.4 L12.4 12.4 L9.4 20.5 Z" />
        <circle cx="10.2" cy="10.2" r="1.5" />
      </svg>
    </div>
  )
}
