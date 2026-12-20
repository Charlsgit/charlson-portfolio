import { layout } from './theme'

/** The desk projector, and the documentation panel it casts above and to its right. */
export const projector = {
  position: [0.86, layout.deskTop, -0.3] as [x: number, y: number, z: number],
  /** Height of the lens above the desk. */
  lens: 0.024,
  /**
   * A panoramic screen standing diagonally behind the desk: its far end is at the left of
   * the window, its near end at the right-hand side of the room. `width` is measured
   * straight from end to end; along the curve it is about 5 m.
   */
  panel: {
    width: 4.802,
    height: 1.86,
    radius: 0.08,
    /** How far the ends curve forward, towards the character. */
    depth: 0.55,
    /** Deepest point of the curve, behind the right-hand end of the desk. */
    center: [0.999, 1.98, -0.914] as [x: number, y: number, z: number],
    yaw: -0.7986,
  },
}

const { width, depth } = projector.panel
/** Radius of the cylinder that the panel is cut from. */
const CYLINDER = (width * width) / (8 * depth) + depth / 2

/** How far forward the curved panel is, `x` metres from its middle. */
export const panelCurve = (x: number) =>
  CYLINDER - Math.sqrt(Math.max(0, CYLINDER * CYLINDER - x * x))
