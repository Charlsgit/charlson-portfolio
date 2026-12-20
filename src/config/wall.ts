import { achievements } from './achievements'

/*
 * The Wall of Fame: a dark panel on the slatted wall, between its two light strips.
 * Positions on it are in metres, x to the viewer's right from its middle, y from the floor.
 */

export const wall = {
  /** Middle of the panel's front face. The wall faces +x. */
  position: [-2.72, 0, -0.72] as [x: number, y: number, z: number],
  width: 1.66,
  bottom: 1.02,
  top: 2.64,
  /** Baseline and total width of the lettering. */
  title: { y: 2.31, width: 1.3 },
}

const ROWS = [1.99, 1.5]
const MARGIN = 0.06
const columns = Math.max(3, Math.ceil(achievements.length / ROWS.length))
const pitch = (wall.width - MARGIN * 2) / columns

/** Outer size of every frame. More achievements make them all a little smaller. */
export const frameSize = { width: pitch * 0.83, height: Math.min(0.37, pitch * 0.83 * 0.8) }

/** Middle of a frame on the wall, filling the top row first. */
export function framePlace(index: number) {
  return {
    x: ((index % columns) - (columns - 1) / 2) * pitch,
    y: ROWS[Math.floor(index / columns)],
  }
}
