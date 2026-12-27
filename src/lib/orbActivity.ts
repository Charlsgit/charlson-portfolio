/*
 * What Vectoria is doing, for the orb to show, and whether the orb has formed enough for
 * its console. Plain module state, like projectionLight: the console sets it when something
 * happens, and the orb reads it in its own animation loop, so nothing re-renders per frame.
 *
 * The orb draws each state exactly as the original Windows Vectoria does (vectoria_orb.py, in
 * config/vectoriaOrb.ts), switching at once as the original does. The web version adds two live
 * inputs, and uses them to drive the original's own pulse (the value that sizes its core and
 * its patches of light) instead of inventing new effects:
 * - listening: the visitor's voice, from the recorder's microphone meter;
 * - responding: the spoken words, from the browser's word-boundary events.
 * Without them (silence, a voice with no word timing, or reduced motion) the original's own
 * steady pulse runs, exactly as it does offline.
 */

export type OrbActivity = 'idle' | 'listening' | 'thinking' | 'responding'

/** How the live inputs behave; per second where a rate. */
export interface LiveEffects {
  /** How fast the voice level rises to a louder voice, and falls back when it is quieter. */
  levelAttack: number
  levelRelease: number
  /** Microphone levels below this are room noise: no response. */
  levelGate: number
  /** What each spoken word adds to the words' energy (0 to 1), and how fast that energy fades. */
  wordLift: number
  energyDecay: number
  /** How the pulse follows the energy: a gentle rise, a slower fall (no pops). */
  pulseAttack: number
  pulseRelease: number
  /** How much the words drive the pulse; the rest stays the original's speaking rhythm. */
  wordMix: number
  /** With no word boundary for this long while responding, the original's own pulse returns. */
  wordsTimeout: number
  /** How fast the live input takes over from the original's pulse, and hands back. */
  mixRate: number
}

export const DEFAULT_LIVE_EFFECTS: LiveEffects = {
  levelAttack: 14,
  levelRelease: 3,
  levelGate: 0.04,
  wordLift: 0.55,
  energyDecay: 2.4,
  pulseAttack: 7,
  pulseRelease: 2.6,
  wordMix: 0.75,
  wordsTimeout: 1.5,
  mixRate: 6,
}

/** How formed the orb must be (projectionLight.orb) before it takes clicks or shows its console. */
export const ORB_FORMED = 0.9

let activity: OrbActivity = 'idle'

/** The state to draw; it takes effect at once, as in the original. */
export function setOrbActivity(next: OrbActivity): void {
  activity = next
}

export function getOrbActivity(): OrbActivity {
  return activity
}

/** The microphone level from the recorder's meter (0 to 1), and the latest word pulse. */
let level = 0
let pendingPulse = 0
/** Seconds since the last word boundary while responding; Infinity until the first. */
let sinceWord = Infinity
/** The spoken words' energy: raised by each word, fading between them; the pulse follows it. */
let wordEnergy = 0

/** The microphone level while listening, from 0 (silent) to 1 (loud); clamped. */
export function setOrbLevel(next: number): void {
  level = Number.isFinite(next) ? Math.min(1, Math.max(0, next)) : 0
}

/** A spoken word began (a speech boundary event): the words' energy rises, then fades. Words
 * close together add up (capped), so the pulse swells smoothly instead of jumping. */
export function pulseOrb(strength = 1): void {
  pendingPulse = Math.min(1, pendingPulse + Math.min(1, Math.max(0, strength)))
}

/**
 * How the voice is felt: room noise below the gate gives nothing, and a square-root curve
 * lifts ordinary speech (which browsers' gain control keeps low) into the pulse's full range.
 */
export function shapeLevel(raw: number, gate = DEFAULT_LIVE_EFFECTS.levelGate): number {
  const value = Math.min(1, Math.max(0, raw))
  return value <= gate ? 0 : Math.sqrt((value - gate) / (1 - gate))
}

/** The live inputs in a frame. */
export interface OrbLive {
  /** The visitor's voice while listening, shaped and eased: 0 silent to 1 loud. */
  level: number
  /** The spoken words' pulse while responding: rising gently with each word, easing away. */
  pulse: number
  /** The live value standing in for the original's pulse (the voice, or the words). */
  drive: number
  /** How much it stands in: 0 the original's own pulse, 1 entirely the live input. */
  mix: number
}

const live: OrbLive = { level: 0, pulse: 0, drive: 0, mix: 0 }

const ease = (rate: number, delta: number) => 1 - Math.exp(-Math.max(delta, 0) * rate)

/**
 * Brings the live inputs up to date, frame-rate independently, and returns them (the same
 * object every frame). Called once a frame by the orb. With reduced motion there are none.
 */
export function advanceOrbActivity(delta: number, motion = true, effects: LiveEffects = DEFAULT_LIVE_EFFECTS): Readonly<OrbLive> {
  const elapsed = Math.max(delta, 0)

  // The voice, while listening: quick to rise, slow to fall
  const wantedLevel = motion && activity === 'listening' ? shapeLevel(level, effects.levelGate) : 0
  live.level += (wantedLevel - live.level) * ease(wantedLevel > live.level ? effects.levelAttack : effects.levelRelease, delta)

  // Words, while responding: each adds to the words' energy, which fades between them, and the
  // pulse follows that energy with a gentle rise and a slower fall: a swell, never a pop
  if (activity === 'responding' && motion) {
    sinceWord += elapsed
    if (pendingPulse > 0) {
      wordEnergy = Math.min(1, wordEnergy + pendingPulse * effects.wordLift)
      sinceWord = 0
    }
    wordEnergy *= 1 - ease(effects.energyDecay, delta)
    const rate = wordEnergy > live.pulse ? effects.pulseAttack : effects.pulseRelease
    live.pulse += (wordEnergy - live.pulse) * ease(rate, delta)
  } else {
    sinceWord = Infinity
    wordEnergy = 0
    live.pulse = motion ? live.pulse * (1 - ease(effects.pulseRelease, delta)) : 0
  }
  pendingPulse = 0

  // What stands in for the original's pulse: the voice while it is heard, the words while
  // they come; otherwise (silence, no word timing, reduced motion) the original's own pulse
  let wantedMix = 0
  if (motion && activity === 'listening') {
    wantedMix = Math.min(1, live.level * 3)
    live.drive = live.level
  } else if (motion && activity === 'responding') {
    // The words drive most of the pulse; the original speaking rhythm stays beneath them
    wantedMix = sinceWord <= effects.wordsTimeout ? effects.wordMix : 0
    live.drive = live.pulse
  } else {
    live.drive = 0
  }
  live.mix = motion ? live.mix + (wantedMix - live.mix) * ease(effects.mixRate, delta) : 0
  return live
}

/** Back to idle with no live input; for tests and a fresh start. */
export function resetOrbActivity(): void {
  activity = 'idle'
  Object.assign(live, { level: 0, pulse: 0, drive: 0, mix: 0 })
  level = 0
  pendingPulse = 0
  sinceWord = Infinity
  wordEnergy = 0
}

/** The orb's opacity: the same in every state, as in the original (which has no state glow). */
export interface OrbAppearance {
  /** The orb's opacity (its translucency), 0 to 1. */
  opacity: number
}

export interface HoverLook {
  opacity: number
  hoverOpacity: number
}

/** Under the pointer the orb may become more opaque (see config); nothing is drawn around it. */
export function orbAppearance(hover: number, limits: HoverLook): OrbAppearance {
  const amount = Math.min(1, Math.max(0, hover))
  return { opacity: Math.min(1, limits.opacity + (limits.hoverOpacity - limits.opacity) * amount) }
}

let formed = false
const listeners = new Set<() => void>()

/**
 * Reports whether the orb is formed. Listeners hear only changes, so calling this every
 * frame costs nothing and re-renders nothing.
 */
export function setOrbFormed(value: boolean): void {
  if (value === formed) return
  formed = value
  for (const listener of listeners) listener()
}

export function isOrbFormed(): boolean {
  return formed
}

/** For useSyncExternalStore. */
export function subscribeOrbFormed(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
