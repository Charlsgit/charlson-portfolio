import { palette } from './theme'

/** Colour of the projector's light, for each thing it can project. */
export const projectionLooks = {
  /** Documentation, on the large curved panel. */
  readme: { light: palette.cyan },
  /**
   * Vectoria's orb: the middle orange of its core, from vectoria_orb.py (255, 160, 48). Its
   * beam is a soft warm gold, a gentle tint beneath the orb rather than a copy of its colour.
   */
  vectoria: { light: '#ffa030', beam: '#ffca80' },
} as const
