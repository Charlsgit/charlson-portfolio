import { useLayoutEffect, type RefObject } from 'react'
import { panelSurface, type PanelSurface } from '../../lib/framing'

/*
 * Sets flat HTML along the curved glass. Every `.word` and `[data-bend]` element is moved
 * and turned as a whole, with plain 2D transforms, so the text stays vector-sharp.
 * `[data-plate]` elements are backgrounds and rules, cut to the curve instead. Anything
 * level with the character's head is cut out around it, since he sits in front.
 * Words inside `[data-flat]` are set straight instead, one level line at a time, at the
 * middle of the height the curve covers along that line.
 */

/** Room around a plate for its curved edges. Matches --bleed in projects.css. */
const BLEED = 100
const EDGE_POINTS = 24
const HEAD_POINTS = 16
const LINE_POINTS = 16

interface Item {
  element: HTMLElement
  /** Place within its container, before bending, in layout pixels. */
  x: number
  y: number
  width: number
  height: number
  scrolls: boolean
  /** Set straight with the rest of its line, not along the curve. */
  flat: boolean
}

export function useCurvedLayout(root: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const element = root.current
    const scroller = element?.querySelector<HTMLElement>('[data-scroller]')
    const content = scroller?.firstElementChild
    if (!element || !scroller || !content) return

    let items: Item[] = []
    let plates: Item[] = []
    let bend: PanelSurface['bend'] = () => ({ shift: 0, angle: 0 })
    let head: PanelSurface['head'] = null
    /** Screen pixels per layout pixel. */
    let scale = 1
    let frame = 0

    const measure = () => {
      for (const { element } of items) element.style.transform = ''
      const size = { width: window.innerWidth, height: window.innerHeight }
      const surface = panelSurface(size)
      bend = surface.bend
      head = surface.head
      const frameBox = element.getBoundingClientRect()
      const contentBox = content.getBoundingClientRect()
      scale = frameBox.width / element.offsetWidth || 1
      const locate = (target: HTMLElement): Item => {
        const scrolls = content.contains(target)
        const origin = scrolls ? contentBox : frameBox
        const box = target.getBoundingClientRect()
        return {
          element: target,
          x: box.left - frameBox.left,
          y: box.top - origin.top,
          width: box.width,
          height: box.height,
          scrolls,
          flat: target.closest('[data-flat]') !== null,
        }
      }
      items = [...element.querySelectorAll<HTMLElement>('.word, [data-bend]')].map(locate)
      plates = [...element.querySelectorAll<HTMLElement>('[data-plate]')].map(locate)
      place()
    }

    /** Height at which his head begins above a point, or Infinity beside it. */
    const headTop = (x: number) => {
      if (!head) return Infinity
      const across = Math.abs(x - head.x) / head.halfWidth
      return across < 1
        ? head.y - head.halfHeight * (1 - across ** head.power) ** (1 / head.power)
        : Infinity
    }

    /** Points along a horizontal line, as the curve bends it, for a clip path. */
    const edge = (x: number, y: number, width: number, originY: number, reverse: boolean) => {
      const points = Array.from(
        { length: EDGE_POINTS + 1 },
        (_, i) => x + (i / EDGE_POINTS) * width,
      )
      if (head && y > head.y - head.halfHeight * 2) {
        for (let i = 0; i <= HEAD_POINTS; i++) {
          // Just inside the outline at both ends, where it is steepest
          const at = head.x - head.halfWidth * Math.cos((i / HEAD_POINTS) * Math.PI) * 0.999
          if (at > x && at < x + width) points.push(at)
        }
        for (const side of [-1, 1]) {
          const beside = head.x + side * head.halfWidth * 1.001
          if (beside > x && beside < x + width) points.push(beside)
        }
        points.sort((a, b) => a - b)
      }
      if (reverse) points.reverse()
      return points.map((at) => {
        const line = Math.min(y + bend(at, y).shift, headTop(at))
        return `${((at - x) / scale).toFixed(1)}px ${((line - originY) / scale).toFixed(1)}px`
      })
    }

    const place = () => {
      frame = 0
      const frameTop = element.getBoundingClientRect().top
      const scrolled = content.getBoundingClientRect().top - frameTop
      const limit = element.getBoundingClientRect().height
      const margin = 120 * scale

      const lines = new Map<number, Item[]>()
      for (const item of items) {
        const { element, x, y, width, height, scrolls, flat } = item
        const top = y + (scrolls ? scrolled : 0)
        if (top + height < -margin || top > limit + margin) continue
        if (flat) {
          // Words of one line share their top edge
          const key = Math.round(top)
          const line = lines.get(key)
          if (line) line.push(item)
          else lines.set(key, [item])
          continue
        }
        const { shift, angle } = bend(x + width / 2, top + height / 2)
        element.style.transform = `translateY(${(shift / scale).toFixed(2)}px) rotate(${angle.toFixed(4)}rad)`
      }
      // A straight line midway between the highest and lowest the curve reaches beneath it
      for (const [top, line] of lines) {
        const start = Math.min(...line.map(({ x }) => x))
        const end = Math.max(...line.map(({ x, width }) => x + width))
        const middle = top + Math.max(...line.map(({ height }) => height)) / 2
        let low = Infinity
        let high = -Infinity
        for (let i = 0; i <= LINE_POINTS; i++) {
          const { shift } = bend(start + (i / LINE_POINTS) * (end - start), middle)
          low = Math.min(low, shift)
          high = Math.max(high, shift)
        }
        const transform = `translateY(${((low + high) / 2 / scale).toFixed(2)}px)`
        for (const { element } of line) element.style.transform = transform
      }
      for (const { element, x, y, width, height, scrolls } of plates) {
        const top = y + (scrolls ? scrolled : 0)
        if (top + height < -margin || top > limit + margin) continue
        const inset = BLEED * scale
        const upper = edge(x, top + inset, width, top, false)
        const lower = edge(x, top + height - inset, width, top, true)
        element.style.clipPath = `polygon(${[...upper, ...lower].join(',')})`
      }

      // The scrolling area is cut along the curve as well, between header and footer
      const box = scroller.getBoundingClientRect()
      const top = box.top - frameTop
      const inset = BLEED * scale
      const upper = edge(0, top + inset, box.width, top, false)
      const lower = edge(0, top + box.height - inset, box.width, top, true)
      scroller.style.clipPath = `polygon(${[...upper, ...lower].join(',')})`
    }

    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(place)
    }
    // Scrolling a wide code block moves its words sideways under the curve
    const onScroll = (event: Event) => {
      if (event.target === scroller) schedule()
      else measure()
    }

    measure()
    const resizes = new ResizeObserver(measure)
    resizes.observe(element)
    resizes.observe(content)
    const changes = new MutationObserver(measure)
    changes.observe(content, { childList: true, subtree: true })
    element.addEventListener('scroll', onScroll, true)
    document.fonts.ready.then(measure, () => {})
    return () => {
      cancelAnimationFrame(frame)
      resizes.disconnect()
      changes.disconnect()
      element.removeEventListener('scroll', onScroll, true)
    }
  }, [root])
}
