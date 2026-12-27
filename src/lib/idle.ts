import * as THREE from 'three'

const { lerp } = THREE.MathUtils

/** Repeatable pseudo-random number from 0 to 1. */
const hash = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453
  return x - Math.floor(x)
}

/** Eases in and out with no jolt at either end, so a turn never snaps. */
const smoother = (t: number) => {
  const x = Math.min(1, Math.max(0, t))
  return x * x * x * (x * (x * 6 - 15) + 10)
}

/*
 * Looking out of the window: a run of looks, each held for its own while. Most return to
 * the middle of the view; others go a little left or right, now and then a little up or
 * down, with a slight tilt of the head. Turns take a second or two and never snap.
 */
interface Look {
  start: number
  /** Seconds the turn to this look takes. */
  turn: number
  yaw: number
  pitch: number
  roll: number
}

const LOOKS: Look[] = []
{
  let start = 0
  for (let k = 0; k < 256; k++) {
    const kind = hash(k + 0.11)
    // Back to the middle, or across to one side; yaw is positive to the left
    const side = kind < 0.4 ? 0 : kind < 0.7 ? 1 : -1
    const yaw =
      side === 0 ? (hash(k + 0.23) - 0.5) * 0.12 : side * lerp(0.17, 0.33, hash(k + 0.37))
    LOOKS.push({
      start,
      turn: lerp(0.9, 1.9, hash(k + 0.41)),
      yaw,
      pitch: lerp(-0.07, 0.06, hash(k + 0.53)),
      roll: (hash(k + 0.67) - 0.5) * 0.09,
    })
    // Held from a couple of seconds to several
    start += lerp(2.6, 7.4, hash(k + 0.79))
  }
}
const LOOKS_PERIOD = LOOKS[LOOKS.length - 1].start + 4

/** Latest entry of `list` starting at or before `time`. */
function latest<T extends { start: number }>(list: T[], time: number) {
  let low = 0
  let high = list.length - 1
  while (low < high) {
    const middle = (low + high + 1) >> 1
    if (list[middle].start <= time) low = middle
    else high = middle - 1
  }
  return low
}

/**
 * Where he looks while standing at the window, as a turn of the head: `yaw` positive to
 * his left, `pitch` positive upwards, `roll` a tilt of the head.
 */
export function windowGaze(time: number) {
  const t = time % LOOKS_PERIOD
  const index = latest(LOOKS, t)
  const to = LOOKS[index]
  const from = LOOKS[(index + LOOKS.length - 1) % LOOKS.length]
  const turn = smoother((t - to.start) / to.turn)
  return {
    yaw: lerp(from.yaw, to.yaw, turn),
    pitch: lerp(from.pitch, to.pitch, turn),
    roll: lerp(from.roll, to.roll, turn),
  }
}

/*
 * Sips at the window: one every fifteen to twenty-five seconds or so, never on a beat.
 */
const SIP_SECONDS = 1.8
const SIPS: { start: number }[] = []
{
  let slot = 0
  for (let k = 0; k < 128; k++) {
    const length = lerp(15, 25, hash(k + 0.29))
    SIPS.push({ start: slot + lerp(3, length - SIP_SECONDS - 2, hash(k + 0.61)) })
    slot += length
  }
}
const SIPS_PERIOD = SIPS[SIPS.length - 1].start + SIP_SECONDS + 20

/** How far through a sip he is at the window, from 0 to 1; 0 between sips. */
export function windowSip(time: number) {
  const t = time % SIPS_PERIOD
  const through = (t - SIPS[latest(SIPS, t)].start) / SIP_SECONDS
  return through > 0 && through < 1 ? through : 0
}

/** Standing weight, from the left foot (-1) to the right (1), drifting unevenly. */
export const weightShift = (time: number) =>
  (Math.sin(time * 0.31) + Math.sin(time * 0.197 + 1.3) * 0.7) / 1.7
