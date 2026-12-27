import * as THREE from 'three'

const { smoothstep } = THREE.MathUtils

/*
 * One press of the lamp's switch, as parts of stage.lampReach (0 to 1 over the whole
 * movement). The fingertip comes down onto the button's top at `contact`, has it fully
 * down at `press`, and lifts off it at `release`; before and after, the hand is on its
 * way out from the lap and back. The hand, the button and the light all read these, so
 * the light can only change when the fingertip has the button down.
 */
export const SWITCH_REACH = { contact: 0.42, press: 0.52, release: 0.62 }

/** How far down the button is held, from 0 (up) to 1 (fully pressed). */
export const switchDown = (reach: number) =>
  Math.sin(Math.PI * smoothstep(reach, SWITCH_REACH.contact, SWITCH_REACH.release))

/**
 * Watches one reach for its press: the first time the button is fully down, `press`
 * runs, and never again for this reach. A jump past the press (a skipped animation)
 * still presses once.
 */
export function pressOnce(reach: () => number, press: () => void) {
  let pressed = false
  return () => {
    if (pressed || reach() < SWITCH_REACH.press) return
    pressed = true
    press()
  }
}
