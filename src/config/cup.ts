import { layout } from './theme'

/** The coffee cup's place on the desk: its base, and its turn about the vertical. */
export const cup = {
  position: [0.61, layout.deskTop, 0.06] as [x: number, y: number, z: number],
  /** The handle's hole lines up with his arm as it reaches from the chair. */
  yaw: -1,
}
