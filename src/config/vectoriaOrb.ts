/*
 * Vectoria's orb, as drawn by VectoriaOrb.paintEvent in vectoria_orb.py (Charlsgit/Vectoria),
 * in its "idle" state: running and ready for the wake word. Lengths are in the original's
 * pixels, its window being 112 pixels square; colours are its RGBA values. Offsets are
 * given with y pointing up, where Qt's points down.
 */

type Stop = [at: number, red: number, green: number, blue: number, alpha: number]

export const vectoriaOrb = {
  /** Size in the scene, in metres per pixel of the original: its shell is 0.15 m across. */
  metresPerPixel: 0.0022,
  /** Gap between the projector's lens and the bottom of the orb, in metres. */
  hover: 0.1,
  /** Its timer adds 0.045 to the phase every 30 ms. */
  phasePerSecond: 0.045 / 0.03,
  pulseRate: 0.75,
  breatheRate: 0.72,

  /** Translucent glass shell; the gradient is centred up and to the left. */
  shell: {
    radius: 34,
    breathe: 1,
    offset: [-12, 15],
    spread: 1.9,
    stops: [
      [0, 255, 255, 255, 8],
      [0.48, 255, 225, 180, 10],
      [0.76, 255, 194, 112, 22],
      [0.91, 255, 218, 164, 48],
      [1, 255, 236, 203, 75],
    ] as Stop[],
  },

  /** Glowing core, drawn out to `spread` times its radius. */
  core: {
    radius: 18.5,
    breathe: 2,
    offset: [-5, 7],
    spread: 1.8,
    stops: [
      [0, 255, 244, 207, 235],
      [0.25, 255, 203, 112, 235],
      [0.55, 255, 160, 48, 220],
      [0.82, 235, 119, 27, 155],
      [1, 255, 145, 36, 0],
    ] as Stop[],
  },

  /** Patches of light drifting inside the core, cut to `clip` times its radius. */
  fluid: {
    clip: 1.15,
    travel: 5,
    speed: 0.52,
    radius: 10.5,
    colors: [
      [255, 250, 225, 125],
      [255, 219, 160, 95],
    ] as [number, number, number, number][],
  },
}
