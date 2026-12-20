import { useEffect, useRef } from 'react'

const INTERACTIVE =
  'button:not(:disabled), a[href], [role="button"], input, select, summary, .scroll-area-thumb'
/** Length of the pointer, kept on the display while the mouse is beyond its edge. */
const REACH = 15

/** Last known mouse position, so the pointer can appear before the mouse next moves. */
const mouse = { x: -1, y: -1, isMouse: true }

/** Follows exactly inside the display, and eases to a stop just within its far edge. */
const hold = (value: number, size: number) =>
  value > size ? size - Math.min(REACH, value - size) : Math.max(0, value)

/**
 * The pointer used on the laptop. It only draws: the real mouse keeps doing the pointing,
 * so clicks, scrolling and keyboard use are untouched. It lives inside the display's own
 * layer, which clips it. When the mouse goes past the display it waits at the nearest
 * edge, because the system pointer is hidden for as long as the laptop is in use.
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
      const visible = active && mouse.isMouse && mouse.x >= 0
      element.classList.toggle('is-visible', visible)
      if (!visible) return
      element.style.setProperty('--x', `${hold(x, box.width)}px`)
      element.style.setProperty('--y', `${hold(y, box.height)}px`)
      const target = document.elementFromPoint(mouse.x, mouse.y)
      element.classList.toggle('is-over', !!target?.closest(INTERACTIVE))
    }
    const onMove = (event: PointerEvent) => {
      mouse.x = event.clientX
      mouse.y = event.clientY
      mouse.isMouse = event.pointerType === 'mouse'
      update()
    }
    const onLeave = () => {
      mouse.x = mouse.y = -1
      update()
    }
    const onPress = (event: PointerEvent) => {
      onMove(event)
      if (!element.classList.contains('is-visible')) return
      ripple.animate(
        [
          { opacity: 0.55, scale: 0.2 },
          { opacity: 0, scale: 1 },
        ],
        { duration: 420, easing: 'ease-out' },
      )
    }

    update()
    const root = document.documentElement
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerdown', onPress, true)
    root.addEventListener('pointerleave', onLeave)
    // What lies under a resting mouse changes when the page scrolls
    surface.addEventListener('scroll', update, true)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerdown', onPress, true)
      root.removeEventListener('pointerleave', onLeave)
      surface.removeEventListener('scroll', update, true)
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
