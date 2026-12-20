import * as THREE from 'three'

/*
 * Walks with every footstep planned in advance. A planted foot never moves, which is
 * what keeps the walk from looking like gliding.
 */

const { clamp, lerp, smoothstep } = THREE.MathUtils

const STRIDE = 0.54
const SPEED = 1.05
/** Seconds spent speeding up and slowing down. */
const RAMP = 0.7
const HALF_STANCE = 0.095
const ANKLE = 0.075

export interface FootPose {
  /** Ankle joint. */
  position: THREE.Vector3
  yaw: number
  /** Positive lifts the heel, negative lifts the toes. */
  pitch: number
}

interface Plant {
  position: THREE.Vector3
  yaw: number
  /** Progress at which the foot lies under the body, and at which its swing runs. */
  at: number
  start: number
  end: number
}

interface WalkOptions {
  /** Floor points as [x, z]. */
  route: [number, number][]
  /** Direction faced before setting off; 0 faces -z, and turning left increases it. */
  startYaw: number
  /** Direction faced on arrival. */
  endYaw: number
  /** Steps taken on the spot, to turn from `startYaw` towards the route. */
  turnSteps: number
}

/** Rolls the ankle over the ball of the foot or the heel, instead of through the floor. */
function rollFoot(foot: FootPose, pitch: number) {
  foot.pitch = pitch
  const pivot = pitch > 0 ? 0.12 : -0.05
  const back = pivot * (1 - Math.cos(pitch)) + ANKLE * Math.sin(pitch)
  foot.position.y += ANKLE * (Math.cos(pitch) - 1) + pivot * Math.sin(pitch)
  foot.position.x -= Math.sin(foot.yaw) * back
  foot.position.z -= Math.cos(foot.yaw) * back
}

/**
 * Plans a walk. Progress along it is measured in metres of stepping: first the turn on
 * the spot, where the body stays in place, then the route itself.
 */
export function createWalk({ route, startYaw, endYaw, turnSteps }: WalkOptions) {
  const curve = new THREE.CatmullRomCurve3(
    route.map(([x, z]) => new THREE.Vector3(x, 0, z)),
  )
  curve.arcLengthDivisions = 400
  const length = curve.getLength()
  const walkSteps = Math.round(length / STRIDE)
  const step = length / walkSteps
  const steps = turnSteps + walkSteps
  const turn = turnSteps * step
  const total = turn + length
  const seconds = total / SPEED + RAMP

  /** Metres travelled along the route; setting off is spread over one step. */
  const travelled = (progress: number) => {
    const into = progress - turn + step / 2
    if (into <= 0) return 0
    return into < step ? (into * into) / (2 * step) : into - step / 2
  }

  // Route direction, unwrapped so that it never jumps by a full turn
  const yaws: number[] = []
  for (let i = 0; i <= 200; i++) {
    const tangent = curve.getTangentAt(i / 200)
    let yaw = Math.atan2(-tangent.x, -tangent.z)
    const previous = i > 0 ? yaws[i - 1] : startYaw
    while (yaw < previous - Math.PI) yaw += Math.PI * 2
    while (yaw > previous + Math.PI) yaw -= Math.PI * 2
    yaws.push(yaw)
  }

  const yawAt = (progress: number) => {
    const along = clamp(travelled(progress) / length, 0, 1) * 200
    const index = Math.min(Math.floor(along), 199)
    const heading = lerp(yaws[index], yaws[index + 1], along - index)
    // Raised to a power so that he reacts promptly
    const leaving = turnSteps
      ? Math.pow(smoothstep(progress, 0, turn + step * 0.5), 0.7)
      : 1
    // The last strides turn to the final direction
    const arriving = smoothstep(progress, total - 1.3 * step, total)
    return lerp(lerp(startYaw, heading, leaving), endYaw, arriving)
  }

  const pointAt = (progress: number, target: THREE.Vector3) =>
    curve.getPointAt(clamp(travelled(progress) / length, 0, 1), target)

  const createPlants = (side: -1 | 1) => {
    const plants: Plant[] = []
    const add = (at: number, start: number, end: number) => {
      const yaw = yawAt(at)
      const position = pointAt(at, new THREE.Vector3())
      position.x += Math.cos(yaw) * side * HALF_STANCE
      position.z -= Math.sin(yaw) * side * HALF_STANCE
      position.y = ANKLE
      plants.push({ position, yaw: yaw - side * 0.1, at, start, end })
    }
    add(0, 0, 0)
    for (let k = side < 0 ? 1 : 2; k <= steps; k += 2) {
      add(k * step, Math.max(0, (k - 1.4) * step), (k - 0.6) * step)
    }
    // Closing step, bringing the feet together
    if (plants[plants.length - 1].at < total - 0.01) {
      add(total, total - 0.4 * step, total)
    }
    return plants
  }
  const plants = { left: createPlants(-1), right: createPlants(1) }

  /** How much a foot rolls depends on how far the body actually travels over it. */
  const roll = (progress: number) => smoothstep(travelled(progress), 0, step)
  const heelLift = (plant: Plant, progress: number) =>
    0.4 * smoothstep((progress - plant.at) / step, 0.12, 0.6) * roll(progress)
  const toeLift = (plant: Plant, progress: number) =>
    -0.24 * smoothstep((plant.at - progress) / step, 0.36, 0.6) * roll(progress)

  return {
    seconds,
    yawAt,
    pointAt,

    /** Progress after a share of the time, with gentle starts and stops. */
    at(share: number) {
      const t = share * seconds
      const left = seconds - t
      let progress = SPEED * (t - RAMP / 2)
      let pace = 1
      if (t < RAMP) {
        progress = (SPEED * t * t) / (2 * RAMP)
        pace = t / RAMP
      } else if (left < RAMP) {
        progress = total - (SPEED * left * left) / (2 * RAMP)
        pace = left / RAMP
      }
      return {
        progress,
        /** Stepping speed, 0 to 1; also counts steps on the spot. */
        stepping: pace,
        /** Forward speed, 0 to 1. */
        pace: pace * smoothstep(progress, turn - step / 2, turn + step / 2),
        /** Stride phase: the left foot passes under the body at odd multiples of pi. */
        phase: (progress / step) * Math.PI,
      }
    },

    footAt(side: 'left' | 'right', progress: number, foot: FootPose) {
      const sequence = plants[side]
      let index = 0
      while (index + 1 < sequence.length && sequence[index + 1].end <= progress) index++
      const current = sequence[index]
      const next = sequence.at(index + 1)

      if (next && progress > next.start) {
        const t = (progress - next.start) / (next.end - next.start)
        const ease = t * t * (3 - 2 * t)
        foot.position.lerpVectors(current.position, next.position, ease)
        foot.position.y += Math.sin(Math.PI * t) * 0.045
        foot.yaw = lerp(current.yaw, next.yaw, ease)
        rollFoot(foot, lerp(heelLift(current, next.start), toeLift(next, next.end), ease))
      } else {
        foot.position.copy(current.position)
        foot.yaw = current.yaw
        const lift = next ? heelLift(current, progress) : 0
        rollFoot(foot, progress > current.at ? lift : toeLift(current, progress))
      }
      return foot
    },
  }
}

/** Facing the desk, after turning left all the way round. */
export const DESK_YAW = Math.PI * 2

/** From the window, round the left end of the desk, to the front of the chair. */
export const walkToDesk = createWalk({
  route: [
    [-0.18, -1.92],
    [-0.7, -1.7],
    [-1.18, -1.38],
    [-1.43, -0.85],
    [-1.44, -0.25],
    [-1.28, 0.32],
    [-0.85, 0.62],
    [-0.35, 0.63],
    [0, 0.6],
  ],
  // Facing the window and the city beyond it
  startYaw: 0,
  endYaw: DESK_YAW,
  turnSteps: 3,
})

/** Back the way he came, to the same spot and the same view of the city. */
export const walkToWindow = createWalk({
  route: [
    [0, 0.6],
    [-0.4, 0.64],
    [-0.88, 0.6],
    [-1.28, 0.3],
    [-1.45, -0.25],
    [-1.42, -0.85],
    [-1.16, -1.4],
    [-0.7, -1.76],
    [-0.18, -1.92],
  ],
  startYaw: DESK_YAW,
  endYaw: DESK_YAW,
  turnSteps: 2,
})
