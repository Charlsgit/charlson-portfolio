import * as THREE from 'three'
import { lidEdge } from '../config/laptop'
import { projector } from '../config/projector'
import { orbPosition, type Stage } from '../experience/stage'
import {
  BIND,
  hairGeometry,
  headGeometry,
  headsetGeometry,
  headsetPadGeometry,
  hoodieGeometry,
  skinGeometry,
  jeansGeometry,
  shoeGeometry,
} from './characterGeometry'
import { cityGaze, weightShift } from './idle'
import { DESK_YAW, walkToDesk, walkToWindow, type FootPose } from './walkPath'

/*
 * The developer's skeleton and its procedural animation. Feet and hands are given
 * targets in the room, and two-bone inverse kinematics places the knees and elbows.
 * Bones are posed directly in world space, so each joint is independent of the rest.
 */

const { lerp, smoothstep } = THREE.MathUtils
type Side = 'left' | 'right'
const SIDES: Side[] = ['left', 'right']
const sign = (side: Side) => (side === 'left' ? -1 : 1)

/** Chair travel along z: pulled back to leave room to sit, then up to the desk. */
const CHAIR_BACK = 1.06
const CHAIR_DESK = 0.42

/** Close to full leg length, so the knees stay relaxed instead of crouched. */
const STANDING_HIPS = 0.966
const WALKING_HIPS = 0.95
const SEATED_HIPS = 0.55
const SEATED_ANKLE = { x: 0.13, z: -0.45 }

const ease = (t: number) => t * t * (3 - 2 * t)

const PANEL = new THREE.Vector3(...projector.panel.center)
/** What he looks at while a project is shown: the panel, or Vectoria's orb. */
const lookTarget = new THREE.Vector3()
/** Farthest he turns his head while seated, shoulders included. */
const MAX_TURN = 1.22

export const chairPosition = (stage: Stage) => lerp(CHAIR_BACK, CHAIR_DESK, stage.scoot)

export interface FigureMaterials {
  hoodie: THREE.Material
  jeans: THREE.Material
  shoes: THREE.Material
  skin: THREE.Material
  hair: THREE.Material
  headset: THREE.Material
  headsetPad: THREE.Material
}

export function createFigure(materials: FigureMaterials) {
  const root = new THREE.Group()
  // Order matches the indices used for the skin weights in characterGeometry
  const bones = BIND.map(({ name, position }) => {
    const bone = new THREE.Bone()
    bone.name = name
    bone.position.set(...position)
    root.add(bone)
    return bone
  })
  root.updateMatrixWorld(true)
  const skeleton = new THREE.Skeleton(bones)
  const bone = (name: string) => bones[BIND.findIndex((joint) => joint.name === name)]

  const addSkinned = (geometry: THREE.BufferGeometry, material: THREE.Material) => {
    const mesh = new THREE.SkinnedMesh(geometry, material)
    mesh.bind(skeleton, new THREE.Matrix4())
    mesh.castShadow = mesh.receiveShadow = true
    // Bounds describe the rest pose, so culling by them would be wrong
    mesh.frustumCulled = false
    root.add(mesh)
  }
  addSkinned(hoodieGeometry, materials.hoodie)
  addSkinned(jeansGeometry, materials.jeans)
  addSkinned(shoeGeometry, materials.shoes)
  addSkinned(skinGeometry, materials.skin)

  const pelvis = bone('pelvis')
  const chest = bone('chest')
  const head = bone('head')
  for (const [geometry, material] of [
    [headGeometry, materials.skin],
    [hairGeometry, materials.hair],
    [headsetGeometry, materials.headset],
    [headsetPadGeometry, materials.headsetPad],
  ] as const) {
    const mesh = new THREE.Mesh(geometry, material)
    mesh.castShadow = mesh.receiveShadow = true
    head.add(mesh)
  }

  const limbs = SIDES.map((side) => ({
    side,
    upperArm: bone(`${side}UpperArm`),
    forearm: bone(`${side}Forearm`),
    hand: bone(`${side}Hand`),
    thigh: bone(`${side}Thigh`),
    shin: bone(`${side}Shin`),
    foot: bone(`${side}Foot`),
    footPose: { position: new THREE.Vector3(), yaw: 0, pitch: 0 } as FootPose,
  }))

  const joint = (name: string) => new THREE.Vector3(...BIND[BIND.findIndex((b) => b.name === name)].position)
  const chestOffset = joint('chest').sub(joint('pelvis'))
  const headOffset = joint('head').sub(joint('chest'))
  const shoulderOffset = joint('rightUpperArm').sub(joint('chest'))
  const hipOffset = joint('rightThigh').sub(joint('pelvis'))
  const UPPER_ARM = joint('rightUpperArm').distanceTo(joint('rightForearm'))
  const FOREARM = joint('rightForearm').distanceTo(joint('rightHand'))
  const THIGH = joint('rightThigh').distanceTo(joint('rightShin'))
  const SHIN = joint('rightShin').distanceTo(joint('rightFoot'))

  // Scratch values, reused every frame
  const yawRotation = new THREE.Quaternion()
  const euler = new THREE.Euler(0, 0, 0, 'YXZ')
  const quaternion = new THREE.Quaternion()
  const basis = new THREE.Matrix4()
  const axisX = new THREE.Vector3()
  const axisY = new THREE.Vector3()
  const axisZ = new THREE.Vector3()
  const planeX = new THREE.Vector3()
  const toTarget = new THREE.Vector3()
  const bend = new THREE.Vector3()
  const pole = new THREE.Vector3()
  const wrist = new THREE.Vector3()
  const from = new THREE.Vector3()
  const to = new THREE.Vector3()
  const control = new THREE.Vector3()

  /** Points a bone's rest direction (down) along `start` to `end`. */
  const aim = (target: THREE.Bone, start: THREE.Vector3, end: THREE.Vector3) => {
    axisY.subVectors(start, end).normalize()
    axisX.copy(planeX).addScaledVector(axisY, -planeX.dot(axisY)).normalize()
    axisZ.crossVectors(axisX, axisY)
    target.quaternion.setFromRotationMatrix(basis.makeBasis(axisX, axisY, axisZ))
  }

  /** Places a hinge between `upper` and `goal`, bending towards `pole`. */
  const solve = (
    upper: THREE.Bone,
    lower: THREE.Bone,
    goal: THREE.Vector3,
    upperLength: number,
    lowerLength: number,
    flip: 1 | -1,
  ) => {
    toTarget.subVectors(goal, upper.position)
    const reach = (upperLength + lowerLength) * 0.999
    const distance = Math.min(toTarget.length(), reach)
    toTarget.normalize()
    goal.copy(upper.position).addScaledVector(toTarget, distance)

    const along = (upperLength ** 2 - lowerLength ** 2 + distance ** 2) / (2 * distance)
    const height = Math.sqrt(Math.max(0, upperLength ** 2 - along ** 2))
    bend.copy(pole).addScaledVector(toTarget, -pole.dot(toTarget)).normalize()
    lower.position
      .copy(upper.position)
      .addScaledVector(toTarget, along)
      .addScaledVector(bend, height)

    // Knees and elbows hinge about an axis that points to the figure's right
    planeX.crossVectors(toTarget, bend).multiplyScalar(flip)
    aim(upper, upper.position, lower.position)
    aim(lower, lower.position, goal)
  }

  /** Moves `wrist` from `from` to `to` over a raised midpoint. */
  const arc = (t: number, lift: number) => {
    control.addVectors(from, to).multiplyScalar(0.5)
    control.y += lift
    wrist
      .copy(from)
      .multiplyScalar((1 - t) ** 2)
      .addScaledVector(control, 2 * t * (1 - t))
      .addScaledVector(to, t * t)
  }

  const update = (stage: Stage, time: number) => {
    const leaving = stage.walkBack > 0
    const walk = leaving ? walkToWindow : walkToDesk
    const { progress, stepping, pace, phase } = walk.at(
      leaving ? stage.walkBack : stage.walk,
    )
    const yaw = walk.yawAt(progress)
    const stride = Math.sin(phase) * pace
    const seated = ease(stage.sit)
    const chairZ = chairPosition(stage)
    const breath = Math.sin(time * 1.3)
    yawRotation.setFromEuler(euler.set(0, yaw, 0))

    /* Hips: over the planted foot while walking, then back and down to the seat */
    walk.pointAt(progress, pelvis.position)
    const idle = (1 - stepping) * (1 - seated)
    const weight = weightShift(time) * idle
    const sway = Math.cos(phase) * 0.02 * stepping + weight * 0.026
    pelvis.position.x += Math.cos(yaw) * sway
    pelvis.position.z -= Math.sin(yaw) * sway
    pelvis.position.y = lerp(STANDING_HIPS, WALKING_HIPS + Math.cos(phase * 2) * 0.019, pace)
    // The free knee eases a little as the weight leaves it
    pelvis.position.y -= Math.abs(weight) * 0.007
    pelvis.position.x = lerp(pelvis.position.x, 0, seated)
    pelvis.position.y = lerp(pelvis.position.y, SEATED_HIPS, ease(smoothstep(stage.sit, 0.12, 1)))
    pelvis.position.z = lerp(pelvis.position.z, chairZ, ease(smoothstep(stage.sit, 0, 0.88)))

    // Once down, he lifts and straightens to settle into the chair
    const settle = Math.sin(Math.PI * ease(stage.settle))
    pelvis.position.y += settle * 0.014
    pelvis.position.z += ease(stage.settle) * (1 - ease(stage.settle)) * 0.06

    // Leaning forward keeps the weight over the feet on the way down
    const lean =
      Math.sin(Math.PI * smoothstep(stage.sit, 0, 1)) * 0.55 + pace * 0.03 - settle * 0.1

    // Stretching: a slow breath out, up and back, a held moment, then release
    const reach =
      ease(smoothstep(stage.stretch, 0.14, 0.42)) *
      (1 - ease(smoothstep(stage.stretch, 0.62, 0.96)))
    const relax = Math.sin(Math.PI * smoothstep(stage.stretch, 0, 0.2))
    pelvis.position.y += reach * 0.008
    pelvis.quaternion.setFromEuler(
      euler.set(-lean * 0.4 + reach * 0.05, yaw - stride * 0.07 + weight * 0.04, 0),
    )
    // Watching a hologram: the shoulders follow the head a little of the way round
    const watching = ease(smoothstep(stage.projection, 0.1, 0.75))
    chest.quaternion.setFromEuler(
      euler.set(
        -lean + breath * 0.007 + reach * 0.2 - relax * 0.05,
        yaw + stride * 0.07 - watching * 0.4 - weight * 0.03,
        // Shoulders settle against the hips; the stretch leans a little to one side
        weight * 0.025 + reach * Math.sin(stage.stretch * 9) * 0.05,
      ),
    )
    chest.position.copy(chestOffset).applyQuaternion(pelvis.quaternion).add(pelvis.position)

    /* Head: out of the window, then along the route, then down to the screen */
    const moving = smoothstep(stepping, 0, 0.6)
    const ahead = (walk.yawAt(progress + 0.45) - yaw) * 0.55 * moving * (1 - seated)
    const gaze = cityGaze(time)
    const glance = (Math.sin(time * 0.37) + Math.sin(time * 0.83) * 0.4) * 0.05
    head.position.copy(headOffset).applyQuaternion(chest.quaternion).add(chest.position)
    // Direction from his head to the middle of the panel, or round to the orb while
    // Vectoria runs; his eyes cover the last part
    lookTarget.lerpVectors(PANEL, orbPosition, ease(smoothstep(stage.orb, 0.15, 0.75)))
    toTarget.subVectors(lookTarget, head.position)
    const panelYaw = Math.max(-MAX_TURN, Math.atan2(-toTarget.x, -toTarget.z) * 0.86)
    const panelPitch = Math.atan2(toTarget.y, Math.hypot(toTarget.x, toTarget.z)) * 0.8
    head.quaternion.setFromEuler(
      euler.set(
        lerp(lerp(-0.03, -0.18, seated), panelPitch, watching) -
          lean * 0.35 +
          gaze.pitch * idle +
          reach * 0.34 -
          relax * 0.1 +
          Math.sin(time * 0.6) * 0.015,
        yaw +
          ahead +
          glance * seated +
          gaze.yaw * idle -
          0.06 * seated * (1 - reach) +
          panelYaw * watching,
        -reach * Math.sin(stage.stretch * 9) * 0.07,
      ),
    )

    for (const limb of limbs) {
      const s = sign(limb.side)

      /* Legs */
      const foot = walk.footAt(limb.side, progress, limb.footPose)
      if (stage.scoot > 0) {
        // Two short shuffles per foot, as the chair rolls forward
        const start = limb.side === 'left' ? 0 : 0.2
        const first = smoothstep(stage.scoot, start, start + 0.3)
        const second = smoothstep(stage.scoot, start + 0.5, start + 0.8)
        const moved = (first + second) / 2
        foot.position.x = lerp(foot.position.x, s * SEATED_ANKLE.x, moved)
        foot.position.z = lerp(foot.position.z, CHAIR_DESK + SEATED_ANKLE.z, moved)
        foot.position.y += (Math.sin(Math.PI * first) + Math.sin(Math.PI * second)) * 0.02
      }
      limb.foot.position.copy(foot.position)
      limb.foot.quaternion.setFromEuler(euler.set(-foot.pitch, foot.yaw, 0))
      limb.thigh.position
        .set(s * hipOffset.x, hipOffset.y, hipOffset.z)
        .applyQuaternion(pelvis.quaternion)
        .add(pelvis.position)
      pole.set(s * 0.12, 0, -1).applyQuaternion(yawRotation)
      solve(limb.thigh, limb.shin, limb.foot.position, THIGH, SHIN, 1)

      /* Arms: swinging, then resting on the lap */
      limb.upperArm.position
        .set(s * shoulderOffset.x, shoulderOffset.y, shoulderOffset.z)
        .applyQuaternion(chest.quaternion)
        .add(chest.position)
      const swing = s * stride * 0.4
      from
        .set(
          s * 0.075 + weight * 0.012,
          -0.515 * Math.cos(swing) + Math.abs(weight) * 0.004,
          -0.05 - 0.515 * Math.sin(swing) + breath * 0.004 * idle,
        )
        .applyQuaternion(quaternion.setFromEuler(euler.set(0, yaw, 0)))
        .add(limb.upperArm.position)
      to.set(s * 0.14, 0.67, chairZ - 0.17)
      wrist.lerpVectors(from, to, ease(smoothstep(stage.sit, 0.2, 1)))

      // Up to the desk: one hand beside the laptop, the other on the edge of its lid
      if (stage.hands > 0) {
        from.copy(wrist)
        if (limb.side === 'right') {
          lidEdge(Math.min(stage.lid, 0.6), 0.1, to)
          to.y += 0.014
          to.z += 0.1
        } else {
          to.set(-0.27, 0.79, 0.06)
        }
        arc(ease(stage.hands), 0.3)
      }
      if (stage.type > 0) {
        from.copy(wrist)
        const tap = Math.sin(time * 7 + s) * Math.max(0, Math.sin(time * 0.9 + s * 0.6)) * (1 - watching)
        to.set(s * 0.112 + 0.03, 0.792 + tap * 0.002, -0.035 + watching * 0.075)
        arc(ease(stage.type), limb.side === 'right' ? 0.03 : 0.12)
      }

      if (reach > 0) {
        // Up past the sides of the head, and down again in a wider arc
        from.copy(wrist)
        to.set(s * 0.1, 0.505, 0.02)
          .applyQuaternion(chest.quaternion)
          .add(limb.upperArm.position)
        control
          .addVectors(from, to)
          .multiplyScalar(0.5)
          .add(bend.set(s * (stage.stretch < 0.55 ? 0.3 : 0.46), 0, -0.16))
        wrist
          .copy(from)
          .multiplyScalar((1 - reach) ** 2)
          .addScaledVector(control, 2 * reach * (1 - reach))
          .addScaledVector(to, reach * reach)
      }

      const raised = ease(smoothstep(stage.sit, 0.3, 1))
      pole
        .set(
          lerp(lerp(s * 0.2, s * 0.75, raised), s, reach),
          lerp(lerp(0, -0.7, raised), -0.1, reach),
          lerp(lerp(1, 0.25, raised), -0.35, reach),
        )
        .applyQuaternion(yawRotation)
      solve(limb.upperArm, limb.forearm, wrist, UPPER_ARM, FOREARM, -1)
      limb.hand.position.copy(wrist)
      // Hanging hands face the thighs; seated hands lie flat, fingers forward
      limb.hand.quaternion
        .copy(limb.forearm.quaternion)
        .multiply(quaternion.setFromEuler(euler.set(0, -s * 1.2, 0)))
        .slerp(
          quaternion.setFromEuler(euler.set(Math.PI / 2, DESK_YAW, 0)),
          ease(smoothstep(stage.sit, 0.45, 1)) * (1 - reach),
        )
    }
  }

  return { root, update, pelvis }
}
