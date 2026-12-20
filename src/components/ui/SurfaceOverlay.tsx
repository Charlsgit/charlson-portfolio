import { useEffect, useState, type ReactNode } from 'react'
import type { Rect, Size } from '../../lib/framing'
import { AiCursor } from './AiCursor'

const windowSize = (): Size => ({ width: window.innerWidth, height: window.innerHeight })

interface SurfaceOverlayProps {
  /** Part of the window that the 3D surface covers. */
  locate: (size: Size) => Rect
  /** Width the content is designed for, on wide and on upright windows. */
  layoutWidth: { wide: number; narrow: number }
  /** Smallest scale for the text. Below it, the content reflows to a narrower layout. */
  minScale?: number
  /** Corner radius, in the same units as the layout. */
  radius?: number
  /** Cuts the content off at the edges of the surface. */
  clip?: boolean
  /** Replaces the system pointer with the AI pointer, on this surface only. */
  aiCursor?: boolean
  visible: boolean
  children: (narrow: boolean) => ReactNode
}

/** HTML laid exactly over a surface in the scene. */
export function SurfaceOverlay({
  locate,
  layoutWidth,
  minScale = 0,
  radius = 0,
  clip = true,
  aiCursor = false,
  visible,
  children,
}: SurfaceOverlayProps) {
  const [size, setSize] = useState(windowSize)
  useEffect(() => {
    const update = () => setSize(windowSize())
    window.addEventListener('resize', update)
    return () => window.removeEventListener('resize', update)
  }, [])

  const { left, top, width, height } = locate(size)
  const narrow = size.width < size.height
  const design = narrow ? layoutWidth.narrow : layoutWidth.wide
  const layout = minScale ? Math.min(design, width / minScale) : design
  // Zoom changes the real font sizes; a transform would only stretch finished text
  const zoom = width / layout

  return (
    <div
      className={visible ? 'surface-overlay is-visible' : 'surface-overlay'}
      style={{
        left,
        top,
        width,
        height,
        borderRadius: radius * zoom,
        overflow: clip ? 'hidden' : 'visible',
      }}
      inert={!visible}
    >
      <div
        className={narrow ? 'is-narrow-display' : undefined}
        style={{ zoom, width: layout, height: height / zoom }}
      >
        {children(narrow)}</div>
      {aiCursor && <AiCursor active={visible} />}
    </div>
  )
}
