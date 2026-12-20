import * as THREE from 'three'

/**
 * Progress of the opening performance. The timeline in useJourney writes these values
 * and the scene reads them every frame, so body, chair, lid and camera stay in step.
 */
const INITIAL = {
  /** Window to chair. */
  walk: 0,
  /** Standing to seated. */
  sit: 0,
  /** Adjusting posture in the chair. */
  settle: 0,
  /** Chair rolling up to the desk. */
  scoot: 0,
  /** Hands from the lap to the laptop. */
  hands: 0,
  /** Lid from closed to open. */
  lid: 0,
  /** Hands settling on the keyboard. */
  type: 0,
  /** Room view to desk view. */
  camera: 0,
  /** Desk view to the laptop's display. */
  closeUp: 0,
  /** Laptop close-up to the view of the projector. */
  hologram: 0,
  /** Documentation panel, from nothing to fully formed. */
  projection: 0,
  /** What the panel shows, from the README to Vectoria's orb, and the light's colour with it. */
  orb: 0,
  /** Room view to the Wall of Fame. */
  gallery: 0,
  /** The whole wall to one frame, and where on the wall that frame is. */
  frame: 0,
  frameX: 0,
  frameY: 0,
  /** Display from lit to black, after Power Off. */
  screenOff: 0,
  /** The stretch in the chair, start to finish. */
  stretch: 0,
  /** Chair to window. */
  walkBack: 0,
}

export type Stage = typeof INITIAL

export const stage: Stage = { ...INITIAL }

/** Where the character is now, for the contact shadow under his feet. */
export const actorPosition = new THREE.Vector3()

/** Where Vectoria's orb is floating now, for his gaze. Kept up to date by the orb. */
export const orbPosition = new THREE.Vector3()

export function resetStage() {
  Object.assign(stage, INITIAL)
}
