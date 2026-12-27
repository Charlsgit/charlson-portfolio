import { useEffect, useRef, type ComponentProps, type PointerEvent } from 'react'
import { prefersReducedMotion } from '../../lib/motion'

/**
 * A scrolling area with a scrollbar of its own. Browsers always show the system pointer
 * over their native scrollbars, which would break the laptop's pointer. Wheel, touch and
 * keyboard scrolling are the browser's own.
 */
export function ScrollArea({ className = '', children, ...props }: ComponentProps<'section'>) {
  const area = useRef<HTMLElement>(null)
  const bar = useRef<HTMLDivElement>(null)
  const drag = useRef<{ pointer: number; scroll: number } | null>(null)

  useEffect(() => {
    const element = area.current
    const thumb = bar.current
    if (!element || !thumb) return
    const update = () => {
      const { scrollHeight, clientHeight, scrollTop } = element
      const share = clientHeight / scrollHeight
      thumb.hidden = share > 0.999
      thumb.style.height = `${share * 100}%`
      thumb.style.top = `${(scrollTop / scrollHeight) * 100}%`
    }
    update()
    element.addEventListener('scroll', update, { passive: true })
    const resizes = new ResizeObserver(update)
    resizes.observe(element)
    for (const child of element.children) resizes.observe(child)
    return () => {
      element.removeEventListener('scroll', update)
      resizes.disconnect()
    }
  }, [])

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (!area.current) return
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = { pointer: event.clientY, scroll: area.current.scrollTop }
  }
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const element = area.current
    if (!drag.current || !element) return
    // On-screen height, which differs from the layout height when the page is zoomed
    const travel = (event.clientY - drag.current.pointer) / element.getBoundingClientRect().height
    element.scrollTop = drag.current.scroll + travel * element.scrollHeight
  }
  const onPointerUp = () => {
    drag.current = null
  }
  /** A press in the track beside the thumb turns a page towards it, as native bars do. */
  const onTrackDown = (event: PointerEvent<HTMLDivElement>) => {
    const element = area.current
    const thumb = bar.current
    // Presses on the thumb itself start a drag instead
    if (!element || !thumb || event.target !== event.currentTarget) return
    event.preventDefault()
    const { top, bottom } = thumb.getBoundingClientRect()
    const direction = event.clientY < top ? -1 : event.clientY > bottom ? 1 : 0
    element.scrollBy({
      top: direction * element.clientHeight * 0.9,
      behavior: prefersReducedMotion ? 'auto' : 'smooth',
    })
  }

  return (
    <div className="scroll-area">
      <section ref={area} className={`scroll-area-content ${className}`} tabIndex={0} {...props}>
        {children}
      </section>
      <div className="scroll-area-track" aria-hidden="true" onPointerDown={onTrackDown}>
        <div
          ref={bar}
          role="presentation"
          className="scroll-area-thumb"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        />
      </div>
    </div>
  )
}
