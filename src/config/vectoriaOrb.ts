/*
 * Vectoria's orb, exactly as drawn by VectoriaOrb.paintEvent and animate() in vectoria_orb.py
 * (the original Windows Vectoria, Charlsgit/Vectoria), in its four working states: idle,
 * listening, thinking and speaking (here "responding"). Lengths are in the original's pixels,
 * its window being 112 pixels square; colours are its RGBA values; speeds are what its timer
 * adds to the phase every 30 ms. Offsets are given with y pointing up, where Qt's points down.
 *
 * As in the original, the states differ only in rhythm, core and inner light: the glass shell
 * is the same in every state, there is no glow around the orb that changes with state, and a
 * new state takes effect at once (the next timer tick), with the phase carrying on.
 */

type Stop = [at: number, red: number, green: number, blue: number, alpha: number]
type Rgba = [red: number, green: number, blue: number, alpha: number]

/** How each state moves its patches of light (the branches of paintEvent's patch loop). */
export type PatchPattern = 'drift' | 'spread' | 'swirl' | 'flow'

export interface OrbState {
  /** Added to the phase every 30 ms (animate()'s `speed`). */
  speed: number
  /** pulse = (sin(phase * pulseRate) + 1) / 2 */
  pulseRate: number
  /** Core radius = base + breathe * breathe + pulse * pulse (paintEvent's `core_radius`). */
  coreBase: number
  coreBreathe: number
  corePulse: number
  /** Which core gradient: idle's, or the brighter one every other state uses. */
  activeCore: boolean
  /** The patches of light inside the core: colours (RGBA), and how they move. */
  patches: Rgba[]
  travel: number
  patchScale: number
  motionSpeed: number
  pattern: PatchPattern
}

export const vectoriaOrb = {
  /** Size in the scene, in metres per pixel of the original: its shell is 0.15 m across. */
  metresPerPixel: 0.0022,
  /** Gap between the projector's lens and the bottom of the orb, in metres. */
  hover: 0.1,
  /** The original's timer interval: its speeds are per 30 ms tick. */
  tickSeconds: 0.03,
  /** breathe = (sin(phase * breatheRate) + 1) / 2, in every state. */
  breatheRate: 0.72,

  /** The four states, value for value from vectoria_orb.py (its "speaking" is "responding"). */
  states: {
    idle: {
      speed: 0.045,
      pulseRate: 0.75,
      coreBase: 18.5,
      coreBreathe: 2.0,
      corePulse: 0,
      activeCore: false,
      patches: [
        [255, 250, 225, 125],
        [255, 219, 160, 95],
      ],
      travel: 5.0,
      patchScale: 1.0,
      motionSpeed: 0.52,
      pattern: 'drift',
    },
    listening: {
      speed: 0.105,
      pulseRate: 1.65,
      coreBase: 18.0,
      coreBreathe: 0,
      corePulse: 5.0,
      activeCore: true,
      patches: [
        [255, 255, 235, 200],
        [255, 237, 195, 165],
        [210, 241, 255, 115],
      ],
      travel: 10.0,
      patchScale: 1.18,
      motionSpeed: 1.15,
      pattern: 'spread',
    },
    thinking: {
      speed: 0.145,
      pulseRate: 1.15,
      coreBase: 19.0,
      coreBreathe: 0,
      corePulse: 3.8,
      activeCore: true,
      patches: [
        [255, 244, 211, 190],
        [255, 185, 92, 180],
        [255, 224, 172, 155],
        [255, 252, 228, 135],
      ],
      travel: 11.0,
      patchScale: 1.1,
      motionSpeed: 1.45,
      pattern: 'swirl',
    },
    responding: {
      speed: 0.19,
      pulseRate: 2.15,
      coreBase: 18.0,
      coreBreathe: 0,
      corePulse: 6.0,
      activeCore: true,
      patches: [
        [255, 255, 230, 225],
        [255, 205, 150, 205],
        [255, 166, 105, 180],
        [255, 228, 180, 170],
      ],
      travel: 12.0,
      patchScale: 1.25,
      motionSpeed: 1.85,
      pattern: 'flow',
    },
  } satisfies Record<string, OrbState>,

  /**
   * The web version's orb is the control the visitor clicks, and the brightest thing in its
   * view: drawn fully opaque, so its core's amber shows at full strength against the room (its
   * glass stays see-through where the original's own gradient is). Nothing is drawn around it:
   * no halo, no glow, no light on its surroundings. The pointer turns into a hand over it.
   */
  opacity: 1,
  hoverOpacity: 1,
  /** How quickly it eases in and out of the hover look, per second. */
  hoverEasing: 8,

  /** Translucent glass shell, the same in every state; the gradient is centred up and left. */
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

  /** Glowing core, drawn out to `spread` times its radius from a point up and to the left. */
  core: {
    offset: [-5, 7],
    spread: 1.8,
    /** Idle: "translucent glass when idle". */
    stops: [
      [0, 255, 244, 207, 235],
      [0.25, 255, 203, 112, 235],
      [0.55, 255, 160, 48, 220],
      [0.82, 235, 119, 27, 155],
      [1, 255, 145, 36, 0],
    ] as Stop[],
    /** Listening, thinking and speaking: a brighter, fuller core; still deep orange at its edge. */
    activeStops: [
      [0, 255, 255, 229, 255],
      [0.18, 255, 226, 151, 255],
      [0.48, 255, 173, 51, 245],
      [0.78, 229, 111, 20, 170],
      [1, 255, 145, 36, 0],
    ] as Stop[],
  },

  /** Patches of light inside the core, cut to `clip` times its radius. */
  fluid: {
    clip: 1.15,
    /** Patch radius = (radius + pulse * 3 + (i % 2) * 1.5) * the state's patchScale. */
    radius: 10.5,
    /** The most patches any state has. */
    maxPatches: 4,
  },
}
