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
  /** After the stretch: the right hand takes the cup from the desk. */
  pickup: 0,
  /** Back at the desk with the cup: it goes down where it came from. */
  place: 0,
  /** 1 while the cup is in his right hand. It stays with him between visits. */
  carrying: 0,
  /** A sip from the cup on the walk back to the window. */
  sip: 0,
  /**
   * The desk lamp's switch: 0 off, 1 on. Off to begin with, and changed only by his
   * fingertip pressing the switch (lib/lampSwitch.ts); the light follows it.
   */
  lamp: 0,
  /** The left hand out to the lamp's switch, the press, and back, start to finish. */
  lampReach: 0,
}

/**
 * Values that outlast a visit: the cup in his hand, the view of the Wall of Fame, and the
 * lamp, which only his hand on its switch changes (off again by the end of a visit).
 */
const KEPT = ['carrying', 'gallery', 'frame', 'frameX', 'frameY', 'lamp'] as const

export type Stage = typeof INITIAL

export const stage: Stage = { ...INITIAL }

/** Where the character is now, for the contact shadow under his feet. */
export const actorPosition = new THREE.Vector3()

/** Where Vectoria's orb is floating now, for his gaze. Kept up to date by the orb. */
export const orbPosition = new THREE.Vector3()

/**
 * Where the cup is while he holds it, written by the figure each frame. `held` is false
 * when it stands on the desk.
 */
export const cupHold = {
  held: false,
  position: new THREE.Vector3(),
  quaternion: new THREE.Quaternion(),
}

/**
 * Back to the start of a visit. The cup in his hand and the Wall of Fame, which can be
 * looked at during a visit, stay as they are unless `everything` is asked for.
 */
export function resetStage(everything = false) {
  const kept = Object.fromEntries(KEPT.map((key) => [key, stage[key]]))
  Object.assign(stage, INITIAL, everything ? {} : kept)
}
