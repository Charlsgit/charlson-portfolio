import * as THREE from 'three'

const { lerp, smoothstep } = THREE.MathUtils

/** Repeatable pseudo-random number from 0 to 1. */
const hash = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453
  return x - Math.floor(x)
}

/** Seconds between glances. Each glance starts at its own moment within its slot. */
const GLANCE = 4.6

/**
 * Where someone looks while watching a city: holds on one spot, then moves to another,
 * never in a steady rhythm. `yaw` is positive to the left, `pitch` is positive upwards.
 */
export function cityGaze(time: number) {
  const slot = Math.floor(time / GLANCE)
  const within = time / GLANCE - slot
  const delay = hash(slot + 0.5) * 0.45
  const turn = smoothstep(within, delay, delay + 0.16 + hash(slot + 0.2) * 0.14)
  const spot = (n: number) => ({
    // Mostly small shifts, with a longer look to one side now and then
    yaw: (hash(n) - 0.5) * (hash(n + 0.7) > 0.7 ? 1.25 : 0.6),
    pitch: lerp(-0.16, 0.1, hash(n + 0.3)),
  })
  const from = spot(slot - 1)
  const to = spot(slot)
  return { yaw: lerp(from.yaw, to.yaw, turn), pitch: lerp(from.pitch, to.pitch, turn) }
}

/** Standing weight, from the left foot (-1) to the right (1), drifting unevenly. */
export const weightShift = (time: number) =>
  (Math.sin(time * 0.31) + Math.sin(time * 0.197 + 1.3) * 0.7) / 1.7
