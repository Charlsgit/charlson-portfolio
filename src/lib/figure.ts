import * as THREE from 'three'
import { cup } from '../config/cup'
import { lamp, switchTop } from '../config/lamp'
import { laptop, lidAngle } from '../config/laptop'
import { projector } from '../config/projector'
import type { Stage } from '../experience/stage'
import {
  BIND,
  GRIP_BAR,
  hairGeometry,
  headGeometry,
  headsetGeometry,
  headsetPadGeometry,
  hoodieGeometry,
  skinGeometry,
  jeansGeometry,
  shoeGeometry,
} from './characterGeometry'
import { weightShift, windowGaze, windowSip } from './idle'
import { SWITCH_REACH, switchDown } from './lampSwitch'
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
/*
 * At the desk he sits a little way back from it, with a modest gap, and still reaches the
 * top of the open laptop's screen with his arm alone, without leaning.
 */
const CHAIR_DESK = 0.32
/*
 * Seated, each hand rests on the outside of its thigh, a little ahead of the hip: down on
 * the jeans and well clear of the hoodie's hem and pocket, which drape over the tops of
 * the thighs by the hips. Across from the middle, height, and ahead of the hips.
 */
const LAP = { side: 0.2, y: 0.63, ahead: 0.1 }
/*
 * Rolling the chair to the desk or away from it, he holds its seat: both hands take hold
 * of its sides first, the chair travels, and they let go once it has stopped. The parts
 * of stage.scoot spent taking hold and letting go, and where each hand holds the seat:
 * beside his hips, at the seat's widest, palm against its side and the fingers tucked
 * under its rounded edge, in the chair's own frame.
 */
const CHAIR_PULL = { grip: 0.2, release: 0.8 }
const SEAT_GRIP = { side: 0.245, y: 0.445, z: -0.05, tuck: 0.25 }
/** The middle of the palm, on its face, in the hand's frame: where it rests on the seat. */
const PALM_PAD = new THREE.Vector3(0, -0.06, 0.018)
/** On the way to the seat the hand goes out and up over the hip, then down beside it. */
const SEAT_WAY = { out: 0.25, up: 0.06 }
/** He leans into the pull as the chair rolls. */
const PULL_LEAN = 0.05
/** Holding the seat, the elbows point out to the side and a little back and down. */
const SEAT_ELBOW = { out: 1, down: -0.5, back: 0.5 }
/*
 * Reaching for the cup, he stays upright: the right shoulder comes forward, out and a
 * little down towards it, and the arm does the rest.
 */
const CUP_SHOULDER = { out: 0.01, down: 0.01, forward: 0.02 }
/**
 * The way from his lap to the cup: up and out beside his shoulder rather than past it,
 * relative to where the hand sets off, as the curve's control point.
 */
const CUP_WAY = new THREE.Vector3(0.25, 0.2, 0.15)
/** How far down he looks at the cup, his eyes covering the rest. */
const CUP_LOOK = 0.2

/** Close to full leg length, so the knees stay relaxed instead of crouched. */
const STANDING_HIPS = 0.966
const WALKING_HIPS = 0.95
const SEATED_HIPS = 0.55
const SEATED_ANKLE = { x: 0.13, z: -0.45 }

const ease = (t: number) => t * t * (3 - 2 * t)
/** Rises from 0 to 1 and back to 0 as `value` goes from `start` to `end`. */
const swellOf = (value: number, start: number, end: number) =>
  Math.sin(Math.PI * smoothstep(value, start, end))

/*
 * The stretch after work, as parts of stage.stretch (about nine seconds in all):
 * out of the working posture, hands joined above the head, a lean to each side, arms
 * down and a shoulder roll with the neck easing, hands joined before the chest and pushed
 * out palms first, then back to rest. The rig has no finger joints, so joined hands are
 * the rigid hands turned towards each other, fingers set between fingers, and the
 * knuckle stretch is a short flex of the wrists.
 */
/** How far each wrist sits from the middle of the joined hands: fingers reach the knuckles. */
const CLASP_REACH = 0.0945
/** Half the spacing of the fingers, so one hand's fingers fall between the other's. */
const FINGER_GAP = 0.0045

/*
 * A sip from the cup. The cup is placed at his mouth first and the hand found from it, so
 * the cup is exactly where it should be: the near rim just off his lips and below his nose,
 * tipped a little towards him, the handle turned out and forward so his fist stays clear
 * of his cheek and the headphones.
 */
/** Just in front of his lips, in the head's frame. */
const MOUTH = new THREE.Vector3(0, 0.03, -0.105)
/** The cup's rim on the side towards him, in the cup's frame. */
const NEAR_RIM = new THREE.Vector3(0, 0.09, 0.038)
const SIP_HANDLE_TURN = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.45)
/** How far the cup tips towards him, in radians: as it reaches him, and more as he drinks. */
const SIP_TILT = { raised: 0.15, drinking: 0.12 }
const RIGHT = new THREE.Vector3(1, 0, 0)

/*
 * The cup, held by its handle. On the desk the handle points back towards his chair, and
 * the hole through it runs forward and to his right, the way his hand arrives. The fingers
 * pass through the handle and close round its outer bar, thumb over the top: the closed
 * hand is a blend shape of the right hand (see characterGeometry). The grip is fixed in
 * the cup's own frame, so once held the cup cannot slip, float or turn in the hand.
 */
const CUP_SPOT = new THREE.Vector3(...cup.position)
const CUP_TURN = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), cup.yaw)
/**
 * A point on the handle's outer bar, in the cup's frame, level with the hand's axis: high
 * enough on the bar that the little-finger side of the palm stays clear of the desk.
 */
const HANDLE_BAR = new THREE.Vector3(0.066, 0.038, 0)
/** The hand in the cup's frame: fingers through the handle (-z), palm towards the cup (-x). */
const HAND_IN_CUP = (() => {
  const y = new THREE.Vector3(0, 0, 1)
  const z = new THREE.Vector3(-1, 0, 0)
  const x = new THREE.Vector3().crossVectors(y, z)
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z))
})()
const CUP_IN_HAND = HAND_IN_CUP.clone().invert()
/** The wrist in the cup's frame, with the handle's bar in the closed hand. */
const WRIST_IN_CUP = HANDLE_BAR.clone().sub(new THREE.Vector3(...GRIP_BAR).applyQuaternion(HAND_IN_CUP))
/** Before closing on the handle, the hand waits back along it and a little higher. */
const APPROACH = { back: 0.07, up: 0.02 }
/** How high above its place the cup is brought before being lowered onto it. */
const SET_DOWN_HEIGHT = 0.07
/** Carrying: fingers forward and a little out, palm towards the body, thumb up. */
const CARRY_FINGERS = new THREE.Vector3(0.12, 0, -1).normalize()
const CARRY_PALM = new THREE.Vector3(-1, 0, -0.12).normalize()
/**
 * Where the cup's base is carried, relative to the chest: beside the right hip and a
 * little forward when standing, above the right thigh when seated.
 */
const CARRY_STANDING = new THREE.Vector3(0.235, -0.22, -0.17)
/**
 * The arm swing: radians each way at full pace (the sides differ a little), the wrist's
 * distance from the shoulder, how much the elbow eases as the arm comes forward, and how
 * far the two arms are out of step with each other.
 */
const SWING = { right: 0.4, left: 0.37, length: 0.505, bend: 0.06, lag: 0.08 }
// Seated, low beside the right thigh and ahead of the hip, forearm sloping forward, just
// in front of the desk's edge; the upper arm hangs close to where it rests
const CARRY_SEATED = new THREE.Vector3(0.26, -0.2, -0.14)
/** How far the chest rolls to bring the right shoulder towards the cup. */
const CUP_ROLL = -0.12
/** How far back into the seat the hips settle while he stretches. */
const STRETCH_SEAT_BACK = 0.004

/*
 * The lamp's switch, a button on its base. The left hand reaches it and the pad of its
 * longest finger comes down on the button's top, pushes it down through its travel and
 * lifts off; the rig has no finger joints, so the whole hand angles down onto it.
 */
const SWITCH_TOP = new THREE.Vector3(...switchTop)
/**
 * The pad of the longest finger, in the hand's own frame: its lowest point when the hand
 * is angled down at the switch, measured from the hand's skin in characterGeometry.
 */
const FINGER_PAD = new THREE.Vector3(0.0095, -0.1228, 0.0184)
/** How steeply the fingers point down at the button. */
const PRESS_ANGLE = THREE.MathUtils.degToRad(45)
const NO_TURN = new THREE.Quaternion()
/**
 * The reach to the switch, as parts of the arm's way out: a short lift clear of the desk's
 * front edge, over to 2cm above the button, and straight down onto it. The lift stays low
 * and the way over takes most of the time, so the hand never sweeps past close under the
 * shoulder in a hurry: that turns the upper arm about its own axis faster than the
 * shoulder's skin can follow without pinching.
 */
const LIFT = { up: 0.14, back: 0.1, share: 0.15, descend: 0.86, hover: 0.02 }

/*
 * The right hand on the laptop's lid. The pad of its longest finger rests on one point of
 * the lid: the outer corner of its free edge, which is the front of the closed lid's top
 * and the top of the open screen. The hand stays level, pointing into the laptop with the
 * palm down, and tips forward a little as the lid rises; the point it rests on turns with
 * the lid, so the fingertip goes up and over with it, neither sliding nor letting go.
 */
const LID_GRIP = {
  /** Across the lid from its middle, to his right, in the laptop's own units. */
  across: 0.1,
  /** How far the fingers point down from level, with the lid closed and open. */
  pitch: { closed: 0.1, open: 0.4 },
}
/**
 * The open screen's top is out of his reach from the chair, so as it rises he leans in
 * after it: hips and chest forward, turned to bring the right shoulder on, which reaches
 * with the arm. Only while his hand is on the lid; at the keys he sits as before.
 */
const LID_LEAN = { pelvis: 0, chest: 0, turn: 0, shoulder: 0.08 }
/**
 * How the right hand leaves where it was for the lid, or the lid for the keys: first away
 * from what it was against, up off the lap clear of the desk's front edge, or up and back
 * off the top of the screen, as the curve's control point, relative to where it set off.
 */
const LID_WAY = {
  fromLap: new THREE.Vector3(0, 0.25, 0.2),
  fromLid: new THREE.Vector3(0, 0.06, 0.16),
}
/*
 * Sitting close to the desk, the elbows are kept out from under its edge: out to the side
 * and back with the cup and at the lamp's switch, level with the arm over the desk while
 * the hand is at the cup, and the arms come down from the stretch by way of his body and
 * wide of his shoulders rather than straight through the desk's edge. Lowered from above
 * his head, the hands come back towards him on the way down, and released from before his
 * chest, out to the side, so neither path folds a wrist onto its shoulder, where the elbow
 * would flip over.
 */
const CUP_ELBOW = { out: 0.4, down: 0, back: 0.7 }
const LAMP_ELBOW = { out: 0.9, down: -0.2, back: 0.4 }
const STRETCH_RETURN = {
  up: 0.16,
  back: 0.15,
  out: 0.25,
  elbowsUp: 0.35,
  pushElbows: -0.4,
  raiseUp: 0.22,
  lowerOut: 0.8,
  lowerUp: 0.15,
  lowerBack: -0.25,
}
/** Lowered from above his head, the elbows point out, down and a little forward. */
const LOWER_ELBOW = { out: 0.8, down: -0.6, back: -0.2, weight: 0.6 }
/** Where the elbows point at the keys: out to the side, a little down, a little back. */
const TYPING_ELBOW = { out: 0.9, down: -0.25, back: 0.05 }
/** The left hand's place on the desk while the right opens or closes the lid. */
const LEFT_HAND_AT_DESK = new THREE.Vector3(-0.27, 0.79, 0.06)
const LID_POINT = new THREE.Vector3(LID_GRIP.across, laptop.lidLength, -0.0045)
const LID_HINGE = new THREE.Vector3(...laptop.hinge)
const LAPTOP_AT = new THREE.Vector3(...laptop.position)
const UP_AXIS = new THREE.Vector3(0, 1, 0)
/** Into the laptop, level: the way it faces, reversed. */
const INTO_LAPTOP = new THREE.Vector3(-Math.sin(laptop.yaw), 0, -Math.cos(laptop.yaw))

/** Where the gripped point of the lid is, in the room, with the lid this far open. */
const lidGripPoint = (open: number, out: THREE.Vector3) =>
  out
    .copy(LID_POINT)
    .applyAxisAngle(RIGHT, lidAngle(open))
    .add(LID_HINGE)
    .multiplyScalar(laptop.scale)
    .applyAxisAngle(UP_AXIS, laptop.yaw)
    .add(LAPTOP_AT)

const PANEL = new THREE.Vector3(...projector.panel.center)
/** What he looks at while a project is shown: the panel, or Vectoria's orb. */
const lookTarget = new THREE.Vector3()
/** Farthest he turns his head while seated, shoulders included. */
const MAX_TURN = 1.22

/** How far the chair has rolled: only while his hands hold it. */
const chairTravel = (scoot: number) =>
  smoothstep(scoot, CHAIR_PULL.grip, CHAIR_PULL.release)
export const chairPosition = (stage: Stage) =>
  lerp(CHAIR_BACK, CHAIR_DESK, chairTravel(stage.scoot))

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
    return mesh
  }
  addSkinned(hoodieGeometry, materials.hoodie)
  addSkinned(jeansGeometry, materials.jeans)
  addSkinned(shoeGeometry, materials.shoes)
  /** Neck and hands; its blend shape closes the right hand round the cup's handle. */
  const skinMesh = addSkinned(skinGeometry, materials.skin)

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
  const rest = new THREE.Vector3()
  const joined = new THREE.Vector3()
  const middle = new THREE.Vector3()
  const along = new THREE.Vector3()
  const fingers = new THREE.Vector3()
  const palm = new THREE.Vector3()
  const restHand = new THREE.Quaternion()
  const handA = new THREE.Quaternion()
  const handB = new THREE.Quaternion()
  const handGoal = new THREE.Quaternion()

  /** A point given relative to the chest, as the figure faces, in the room. */
  const fromChest = (point: THREE.Vector3) =>
    point.applyQuaternion(chest.quaternion).add(chest.position)

  /**
   * A hand's rotation from where its fingers point and its palm faces, relative to a part
   * of the body: the chest unless another frame is given.
   */
  const handFrame = (
    pointing: THREE.Vector3,
    facing: THREE.Vector3,
    out: THREE.Quaternion,
    frame: THREE.Quaternion = chest.quaternion,
  ) => {
    // At rest the fingers hang down the hand bone's -y, and the palm faces its +z
    axisY.copy(pointing).negate()
    axisZ.copy(facing)
    axisX.crossVectors(axisY, axisZ)
    return out.setFromRotationMatrix(basis.makeBasis(axisX, axisY, axisZ)).premultiply(frame)
  }

  /*
   * What the figure shares with the rest of the scene: where the cup is while he holds it
   * (written here), and where Vectoria's orb is (written by whoever renders the figure).
   * The figure owns these rather than writing to the scene's shared objects itself, so a
   * hot update of the stage module can never leave it writing to replaced ones while the
   * cup reads the new.
   */
  const hold = { held: false, position: new THREE.Vector3(), quaternion: new THREE.Quaternion() }
  const orb = new THREE.Vector3()

  // Scratch values for the cup and the lamp's switch
  const sipHand = new THREE.Quaternion()
  const switchHand = new THREE.Quaternion()
  const switchWrist = new THREE.Vector3()
  const lapWrist = new THREE.Vector3()
  const liftedWrist = new THREE.Vector3()
  const hoverWrist = new THREE.Vector3()
  const lidHand = new THREE.Quaternion()
  const lidWrist = new THREE.Vector3()
  const wayPoint = new THREE.Vector3()
  const seatWrist = new THREE.Vector3()
  const seatHand = new THREE.Quaternion()
  /** Along a curve from `from` to `to`, leaving towards `wayPoint`, `t` of the way. */
  const curveVia = (t: number) =>
    wrist
      .copy(from)
      .multiplyScalar((1 - t) ** 2)
      .addScaledVector(wayPoint, 2 * t * (1 - t))
      .addScaledVector(to, t * t)
  const grip = new THREE.Vector3()
  const gripHand = new THREE.Quaternion()
  const hover = new THREE.Vector3()
  const carry = new THREE.Vector3()
  const carryHand = new THREE.Quaternion()
  const cupRest = new THREE.Vector3()
  const offset = new THREE.Vector3()

  /** Where a wrist goes so its hand meets the other at `centre`, fingers between fingers. */
  const claspedWrist = (centre: THREE.Vector3, rotation: THREE.Quaternion, out: THREE.Vector3) =>
    out
      .copy(centre)
      .addScaledVector(along.set(0, 1, 0).applyQuaternion(rotation), CLASP_REACH)
      .addScaledVector(along.set(1, 0, 0).applyQuaternion(rotation), FINGER_GAP)

  /** A curve from `start` to `end`, bowed by `offset` (relative to the chest) at its middle. */
  const bow = (
    start: THREE.Vector3,
    end: THREE.Vector3,
    offset: THREE.Vector3,
    t: number,
    out: THREE.Vector3,
  ) => {
    control.addVectors(start, end).multiplyScalar(0.5).add(offset.applyQuaternion(chest.quaternion))
    return out
      .copy(start)
      .multiplyScalar((1 - t) ** 2)
      .addScaledVector(control, 2 * t * (1 - t))
      .addScaledVector(end, t * t)
  }

  /** Two quarter turns in sequence, so a half turn always goes the intended way. */
  const turnThrough = (
    first: THREE.Quaternion,
    second: THREE.Quaternion,
    third: THREE.Quaternion,
    t: number,
    out: THREE.Quaternion,
  ) => (t < 0.5 ? out.slerpQuaternions(first, second, t * 2) : out.slerpQuaternions(second, third, t * 2 - 1))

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
    const travel = chairTravel(stage.scoot)
    // His hold on the seat: taking it before the chair rolls, letting go once it stops
    const seatHold =
      ease(smoothstep(stage.scoot, 0, CHAIR_PULL.grip)) *
      (1 - ease(smoothstep(stage.scoot, CHAIR_PULL.release, 1)))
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

    /* The stretch after work. Every part is zero at both ends of stage.stretch. */
    const t = stage.stretch
    const swell = (start: number, end: number) => swellOf(t, start, end)
    // Out of the working posture: the shoulders lift and settle, the back straightens
    const adjust = swell(0, 0.12)
    // Arms up, the hands joining above the head; the back lengthens once they meet
    const raise = ease(smoothstep(t, 0.06, 0.26))
    const lower = ease(smoothstep(t, 0.64, 0.74))
    const overhead = raise * (1 - lower)
    const extend = swell(0.23, 0.38)
    // A lean to one side, back through the middle, then to the other
    const lateral = swell(0.36, 0.49) - swell(0.5, 0.63)
    // Arms down: the shoulders roll back once, and the head eases side to side
    const roll = smoothstep(t, 0.7, 0.8) * Math.PI * 2
    const neck = smoothstep(t, 0.73, 0.87)
    // Hands joined before the chest, turned palms out and pushed away, then let go
    const join = ease(smoothstep(t, 0.78, 0.84))
    const release = ease(smoothstep(t, 0.91, 0.965))
    const front = join * (1 - release)
    const turn = ease(smoothstep(t, 0.83, 0.88))
    const push = swell(0.84, 0.93)
    // The knuckle stretch: a short flex of the wrists at the fullest push
    const flex = swell(0.885, 0.91)
    // Back into the chair
    const sink = swell(0.9, 1)
    const stretching = Math.max(overhead, front)

    /* The cup: taken from the desk after the stretch, or put back on the next visit */
    const p = stage.pickup
    const q = stage.place
    // Out to wait behind the handle, fingers in line with it; through it and closed round it;
    // a held moment; then up clear of the desk and in to carry it
    const reachOut = ease(smoothstep(p, 0.05, 0.4))
    const slideIn = ease(smoothstep(p, 0.4, 0.5))
    const liftAway = ease(smoothstep(p, 0.58, 1))
    // On the next visit: over to its place, down onto it, the hand opens, and draws back
    const bringOver = ease(smoothstep(q, 0, 0.4))
    const setDown = ease(smoothstep(q, 0.4, 0.5))
    const withdraw = ease(smoothstep(q, 0.66, 1))
    // How far the right hand is closed: before the cup moves, and open only once it is down
    const closed =
      q > 0
        ? 1 - smoothstep(q, 0.56, 0.66)
        : stage.carrying > 0
          ? 1
          : p > 0
            ? smoothstep(p, 0.42, 0.52)
            : 0
    skinMesh.morphTargetInfluences![0] = closed
    // The cup is beyond his reach from the chair, so he leans and turns towards it
    const towardsCup =
      p > 0 && p < 1
        ? // Held until the cup is well clear of the desk
          ease(smoothstep(p, 0.04, 0.4)) * (1 - ease(smoothstep(p, 0.66, 0.96)))
        : q > 0
          ? // Held until the hand has lifted off the cup
            ease(smoothstep(q, 0, 0.35)) * (1 - ease(smoothstep(q, 0.7, 1)))
          : 0

    /* The laptop's lid: how far he leans in after it, holding it as it opens or closes */
    const toLid =
      ease(stage.hands) * (1 - ease(stage.type)) * ease(smoothstep(stage.lid, 0.3, 1))

    /* The lamp's switch: out to it, a press, and back to the lap */
    const lampReach = stage.lampReach
    const toSwitch =
      ease(smoothstep(lampReach, 0, SWITCH_REACH.contact)) *
      (1 - ease(smoothstep(lampReach, SWITCH_REACH.release, 1)))
    // The button's depth under the fingertip: the same curve moves the button itself
    const pressing = switchDown(lampReach)

    /* At the window: looking out, and now and then a sip from the cup */
    // By the window, at the start of a visit or back at the end of one, fading over his first
    // steps away; standing still there, for the looks
    const byWindow = leaving
      ? smoothstep(stage.walkBack, 0.85, 1)
      : 1 - smoothstep(stage.walk, 0, 0.12)
    const atWindow = idle * byWindow
    // One sip on the walk back comes from the timeline; the rest from the window's own clock.
    // A sip under way when he sets off is brought down over those first steps, not dropped.
    const walkingSip = stage.sip > 0 && stage.sip < 1
    const sipping = walkingSip ? stage.sip : windowSip(time)
    const sipOn = stage.carrying > 0 ? (walkingSip ? 1 : byWindow * (1 - seated)) : 0
    const toMouth =
      ease(smoothstep(sipping, 0, 0.38)) * (1 - ease(smoothstep(sipping, 0.68, 1))) * sipOn
    const drinking = swellOf(sipping, 0.34, 0.72) * sipOn
    const look = windowGaze(time)
    // The looks settle down while he drinks
    const gazing = atWindow * (1 - toMouth * 0.6)

    // Stretching, the hips lift a little, and settle a few millimetres back into the seat:
    // close to the desk as he sits, that keeps the front of the hoodie off its edge
    pelvis.position.y += overhead * 0.008 + adjust * 0.006 - sink * 0.006
    pelvis.position.z += STRETCH_SEAT_BACK * Math.max(adjust, overhead)
    pelvis.quaternion.setFromEuler(
      euler.set(
        -lean * 0.4 +
          overhead * 0.05 +
          adjust * 0.03 -
          sink * 0.02 -
          toLid * LID_LEAN.pelvis,
        yaw - stride * 0.07 + weight * 0.04,
        lateral * 0.05,
      ),
    )
    // Watching a hologram: the shoulders follow the head a little of the way round
    const watching = ease(smoothstep(stage.projection, 0.1, 0.75))
    chest.quaternion.setFromEuler(
      euler.set(
        -lean +
          breath * 0.007 +
          // Back arched under the raised arms, rounded as the hands push away
          overhead * 0.1 +
          extend * 0.1 +
          adjust * 0.04 +
          Math.sin(roll / 2) * 0.03 -
          front * 0.04 -
          push * 0.07 -
          sink * 0.03 -
          // Into the pull as the chair rolls
          Math.sin(Math.PI * travel) * PULL_LEAN -
          toSwitch * 0.2 -
          // ...and over the desk after the rising lid
          toLid * LID_LEAN.chest,
        // Turned a little to his left, which brings the reaching right shoulder forward; at
        // the window the shoulders follow a small part of each look
        yaw +
          stride * 0.07 -
          watching * 0.4 -
          weight * 0.03 +
          lateral * 0.04 +
          toLid * LID_LEAN.turn -
          // ...and a little to his right for the lamp, bringing the left shoulder forward
          toSwitch * 0.1 +
          look.yaw * 0.15 * gazing,
        // Shoulders settle against the hips; the stretch bends the upper body to each side,
        // and the right shoulder dips towards the cup
        weight * 0.025 +
          lateral * 0.2 -
          toSwitch * CUP_ROLL * 0.7 +
          look.roll * 0.2 * gazing,
      ),
    )
    chest.position.copy(chestOffset).applyQuaternion(pelvis.quaternion).add(pelvis.position)

    /* Head: out of the window, then along the route, then down to the screen */
    const moving = smoothstep(stepping, 0, 0.6)
    const ahead = (walk.yawAt(progress + 0.45) - yaw) * 0.55 * moving * (1 - seated)
    const glance = (Math.sin(time * 0.37) + Math.sin(time * 0.83) * 0.4) * 0.05
    head.position.copy(headOffset).applyQuaternion(chest.quaternion).add(chest.position)
    // Direction from his head to the middle of the panel, or round to the orb while
    // Vectoria runs; his eyes cover the last part
    lookTarget.lerpVectors(PANEL, orb, ease(smoothstep(stage.orb, 0.15, 0.75)))
    toTarget.subVectors(lookTarget, head.position)
    const panelYaw = Math.max(-MAX_TURN, Math.atan2(-toTarget.x, -toTarget.z) * 0.86)
    const panelPitch = Math.atan2(toTarget.y, Math.hypot(toTarget.x, toTarget.z)) * 0.8
    head.quaternion.setFromEuler(
      euler.set(
        lerp(lerp(-0.03, -0.18, seated), panelPitch, watching) -
          lean * 0.35 +
          look.pitch * gazing -
          // Down to meet the cup, then a slight tip back as he drinks
          toMouth * 0.05 +
          drinking * 0.06 +
          // Up towards the joined hands, down to them in front, and down as the neck eases
          overhead * 0.22 +
          extend * 0.06 -
          front * 0.12 -
          Math.sin(Math.PI * neck) * 0.1 -
          // Watching the cup as he takes it or sets it down
          towardsCup * CUP_LOOK -
          toSwitch * 0.28 +
          Math.sin(time * 0.6) * 0.015,
        yaw +
          ahead +
          glance * seated +
          look.yaw * 0.85 * gazing -
          0.06 * seated * (1 - stretching) +
          panelYaw * watching -
          towardsCup * 0.25 +
          toSwitch * 0.32,
        // Going with each lean, then tipping to one shoulder and the other; at the window,
        // the small tilts of a look
        lateral * 0.13 + Math.sin(neck * Math.PI * 2) * 0.16 + look.roll * gazing,
      ),
    )

    for (const limb of limbs) {
      const s = sign(limb.side)

      /* Legs */
      const foot = walk.footAt(limb.side, progress, limb.footPose)
      if (stage.scoot > 0) {
        // Two short shuffles per foot, as the chair rolls forward
        const start = limb.side === 'left' ? 0 : 0.2
        const first = smoothstep(travel, start, start + 0.3)
        const second = smoothstep(travel, start + 0.5, start + 0.8)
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
      // A backward shoulder roll: up, back, down a little, and forward to rest
      const lift = Math.sin(roll)
      limb.upperArm.position
        .set(
          s * shoulderOffset.x +
            (s > 0 ? towardsCup * CUP_SHOULDER.out + toLid * 0.025 : -toSwitch * 0.02),
          shoulderOffset.y +
            adjust * 0.012 -
            (s > 0 ? towardsCup * CUP_SHOULDER.down : 0) +
            (lift > 0 ? lift * 0.022 : lift * 0.008),
          shoulderOffset.z +
            (1 - Math.cos(roll)) * 0.008 -
            // The reaching shoulder comes forward with the arm
            (s > 0 ? towardsCup * CUP_SHOULDER.forward + toLid * LID_LEAN.shoulder : toSwitch * 0.045),
        )
        .applyQuaternion(chest.quaternion)
        .add(chest.position)
      // Swinging against the legs. The elbow eases a little more as the arm comes forward,
      // and the two sides differ slightly in reach and timing, so they never move as one.
      const swing = s * Math.sin(phase + s * SWING.lag) * pace * (s > 0 ? SWING.right : SWING.left)
      const forward = Math.max(0, swing)
      const reach = SWING.length - SWING.bend * forward
      from
        .set(
          s * 0.075 + weight * 0.012,
          -reach * Math.cos(swing) + Math.abs(weight) * 0.004 + forward * 0.02,
          -0.05 - reach * Math.sin(swing) + breath * 0.004 * idle,
        )
        .applyQuaternion(quaternion.setFromEuler(euler.set(0, yaw, 0)))
        .add(limb.upperArm.position)
      to.set(s * LAP.side, LAP.y, chairZ - LAP.ahead)
      wrist.lerpVectors(from, to, ease(smoothstep(stage.sit, 0.2, 1)))

      /* The chair: holding its seat while it rolls; the right hand only without the cup */
      const onSeat = limb.side === 'right' && stage.carrying > 0 ? 0 : seatHold
      if (onSeat > 0) {
        // Palm against the seat's side, the fingers down and tucked in under its edge
        fingers.set(-s * SEAT_GRIP.tuck, -1, 0).normalize()
        palm.set(-s, SEAT_GRIP.tuck, 0).normalize()
        handFrame(fingers, palm, seatHand, NO_TURN)
        seatWrist
          .set(s * SEAT_GRIP.side, SEAT_GRIP.y, chairZ + SEAT_GRIP.z)
          .sub(offset.copy(PALM_PAD).applyQuaternion(seatHand))
        // Out over the hip first, then down beside it to the seat, and back the same way
        from.copy(wrist)
        to.copy(seatWrist)
        wayPoint.set(s * SEAT_WAY.out, SEAT_WAY.up, 0).add(from)
        curveVia(onSeat)
      }

      /* The right hand and the cup */
      let holding = false
      if (limb.side === 'right') {
        // The grip with the cup on its place: set by the cup's own frame
        gripHand.copy(CUP_TURN).multiply(HAND_IN_CUP)
        grip.copy(WRIST_IN_CUP).applyQuaternion(CUP_TURN).add(CUP_SPOT)
        // Waiting before the handle: back along it, fingers in line, a little higher
        along.set(0, -1, 0).applyQuaternion(gripHand)
        hover.copy(grip).addScaledVector(along, -APPROACH.back)
        hover.y += APPROACH.up
        // Carrying: the cup beside the hip (above the thigh when seated), hand thumb up
        handFrame(fingers.copy(CARRY_FINGERS), palm.copy(CARRY_PALM), carryHand, yawRotation)
        carry.lerpVectors(CARRY_STANDING, CARRY_SEATED, ease(smoothstep(stage.sit, 0.3, 1)))
        // Walking, the carrying arm moves only a little with the steps
        carry.z -= swing * 0.05
        carry.y += Math.sin(phase * 2) * 0.004 * stepping
        fromChest(carry)
        quaternion.copy(carryHand).multiply(CUP_IN_HAND)
        carry.add(offset.copy(WRIST_IN_CUP).applyQuaternion(quaternion))
        cupRest.copy(wrist)

        if (q > 0) {
          // Next visit: over the desk edge, down onto the cup's place, open, draw back
          rest.copy(grip).setY(grip.y + SET_DOWN_HEIGHT)
          if (q < 0.4) bow(carry, rest, bend.set(0.05, 0.25, 0.15), bringOver, wrist)
          else if (q < 0.66) wrist.lerpVectors(rest, grip, setDown)
          else {
            // Out of the handle the way it went in, then back towards him, within reach
            offset.subVectors(limb.upperArm.position, hover).normalize()
            wrist.lerpVectors(grip, rest.copy(hover).addScaledVector(offset, 0.1), withdraw)
          }
          holding = stage.carrying > 0
        } else if (stage.carrying > 0) {
          wrist.copy(carry)
          holding = true
          if (toMouth > 0) {
            // The cup at his mouth, tipped towards him; then the hand that holds it there
            quaternion
              .setFromAxisAngle(RIGHT, SIP_TILT.raised + SIP_TILT.drinking * drinking)
              .premultiply(head.quaternion)
            sipHand.copy(quaternion).multiply(SIP_HANDLE_TURN).multiply(HAND_IN_CUP)
            rest
              .copy(MOUTH)
              .applyQuaternion(head.quaternion)
              .add(head.position)
              .sub(offset.copy(NEAR_RIM).applyQuaternion(quaternion))
            quaternion.multiply(SIP_HANDLE_TURN)
            rest.add(offset.copy(WRIST_IN_CUP).applyQuaternion(quaternion))
            // Up in front of him, clear of the hoodie, and back down the same way
            bow(carry, rest, bend.set(0.03, 0.02, -0.1), toMouth, wrist)
          }
        } else if (p > 0) {
          // Out to wait behind the handle, through it, then up clear of the desk to his side
          if (p < 0.4) {
            // Up off the lap first, clear of the desk's front edge, then over to the handle
            from.copy(cupRest)
            to.copy(hover)
            wayPoint.copy(CUP_WAY).applyQuaternion(yawRotation).add(from)
            curveVia(reachOut)
          }
          else if (p < 0.58) wrist.lerpVectors(hover, grip, slideIn)
          else bow(grip, carry, bend.set(0, 0.3, 0.15), liftAway, wrist)
          holding = p >= 0.55
        }
      }

      // Up to the desk: one hand beside the laptop, the other on the edge of its lid
      if (limb.side === 'right' && stage.hands > 0) {
        // The hand's pose on the lid, and the wrist that puts the finger's pad on its edge
        const pitch = THREE.MathUtils.lerp(LID_GRIP.pitch.closed, LID_GRIP.pitch.open, stage.lid)
        fingers.copy(INTO_LAPTOP).multiplyScalar(Math.cos(pitch)).setY(-Math.sin(pitch))
        palm.set(0, -1, 0).addScaledVector(fingers, fingers.y).normalize()
        handFrame(fingers, palm, lidHand, NO_TURN)
        lidGripPoint(stage.lid, lidWrist).sub(offset.copy(FINGER_PAD).applyQuaternion(lidHand))
      }
      if (stage.hands > 0) {
        from.copy(wrist)
        // Both hands leave the lap upwards first, clear of the desk's front edge
        to.copy(limb.side === 'right' ? lidWrist : LEFT_HAND_AT_DESK)
        wayPoint.copy(LID_WAY.fromLap).applyQuaternion(yawRotation).add(from)
        curveVia(ease(stage.hands))
      }
      if (stage.type > 0) {
        from.copy(wrist)
        const tap = Math.sin(time * 7 + s) * Math.max(0, Math.sin(time * 0.9 + s * 0.6)) * (1 - watching)
        to.set(s * 0.112 + 0.03, 0.792 + tap * 0.002, -0.035 + watching * 0.075)
        if (limb.side === 'right' && stage.hands >= 1) {
          wayPoint.copy(LID_WAY.fromLid).applyQuaternion(yawRotation).add(from)
          curveVia(ease(stage.type))
        } else {
          arc(ease(stage.type), limb.side === 'right' ? 0.03 : 0.12)
        }
      }

      // Where the hand rests. Resting fingertips reach just under the front of the desk, so
      // first both hands slide back along the thighs, below the desktop, and the stretch
      // leaves from there; at the end they slide forward to where they lay.
      rest
        .copy(wrist)
        .addScaledVector(
          along.set(0, 0, 1).applyQuaternion(yawRotation),
          0.08 * smoothstep(t, 0.01, 0.06) * (1 - smoothstep(t, 0.965, 1)),
        )
      // How far into the current movement the hand is from rest; the fingers turn away from
      // the desk early when leaving, and late when landing
      const away =
        t < 0.64 ? raise : t < 0.76 ? 1 - lower : t < 0.91 ? join : 1 - release
      const turned = smoothstep(away, 0, 0.3)
      if (t > 0 && t < 1) {
        wrist.copy(rest)
        if (t < 0.76) {
          // Joined above the head, leaning with the body and a little further
          handFrame(fingers.set(-s, 0, 0), palm.set(0, 1, 0), handA)
          middle.set(lateral * 0.05, 0.8 + extend * 0.03, -0.15)
          claspedWrist(fromChest(middle), handA, joined)
          // Up in front of the face, then down wide of the shoulders
          if (t < 0.64) bow(rest, joined, bend.set(s * 0.16, STRETCH_RETURN.raiseUp, -0.3), raise, wrist)
          else {
            bend.set(s * STRETCH_RETURN.lowerOut, STRETCH_RETURN.lowerUp, STRETCH_RETURN.lowerBack)
            bow(joined, rest, bend, lower, wrist)
          }
        } else if (t >= 0.78) {
          // Joined before the chest: palms in, turned down and out, pushed away
          palm.set(0, 0, 1)
          handFrame(fingers.set(-s, 0, 0), palm, handA)
          handFrame(fingers, palm.set(0, -1, 0), handB)
          handFrame(fingers, palm.set(0, flex * 0.3, -1).normalize(), handGoal)
          turnThrough(handA, handB, handGoal, turn, handA)
          middle.set(0, 0.26 + push * 0.01, -0.3 - push * 0.17 - flex * 0.012)
          claspedWrist(fromChest(middle), handA, joined)
          if (t < 0.91) bow(rest, joined, bend.set(s * 0.05, 0.08, -0.1), join, wrist)
          else bow(joined, rest, bend.set(s * STRETCH_RETURN.out, STRETCH_RETURN.up, STRETCH_RETURN.back), release, wrist)
        }
      }

      // The left hand to the lamp's switch: fingertips on it, pressed, then back to the lap
      const lampArm = limb.side === 'left' ? toSwitch : 0
      if (lampArm > 0) {
        // The fingers point away from the shoulder towards the switch, angled down onto it,
        // palm down
        fingers.subVectors(SWITCH_TOP, limb.upperArm.position).setY(0).normalize()
        fingers.multiplyScalar(Math.cos(PRESS_ANGLE)).setY(-Math.sin(PRESS_ANGLE))
        palm.set(0, -1, 0).addScaledVector(fingers, fingers.y).normalize()
        handFrame(fingers, palm, switchHand, NO_TURN)
        // The wrist where the finger's pad rests on the button's top, as far down as it is
        switchWrist
          .copy(FINGER_PAD)
          .applyQuaternion(switchHand)
          .negate()
          .add(SWITCH_TOP)
        switchWrist.y -= lamp.button.travel * pressing
        lapWrist.copy(wrist)
        // First up off the lap and back from under the desk's front edge, then over the
        // desk and the laptop's corner, the same way back
        liftedWrist.copy(lapWrist).add(bend.set(0, LIFT.up, LIFT.back).applyQuaternion(yawRotation))
        // and to just above the button, then straight down onto it
        hoverWrist.copy(switchWrist).setY(switchWrist.y + LIFT.hover)
        if (lampArm < LIFT.share) {
          wrist.lerpVectors(lapWrist, liftedWrist, ease(lampArm / LIFT.share))
        } else if (lampArm < LIFT.descend) {
          const over = (lampArm - LIFT.share) / (LIFT.descend - LIFT.share)
          bow(liftedWrist, hoverWrist, bend.set(-0.02, 0.05, 0), ease(over), wrist)
        } else {
          wrist.lerpVectors(hoverWrist, switchWrist, ease((lampArm - LIFT.descend) / (1 - LIFT.descend)))
        }
      }

      // How much of the right arm's pose belongs to the cup
      const cupArm =
        limb.side !== 'right'
          ? 0
          : q > 0
            ? 1 - ease(stage.hands)
            : stage.carrying > 0
              ? 1
              : p > 0
                ? smoothstep(p, 0, 0.12)
                : 0

      const raised = ease(smoothstep(stage.sit, 0.3, 1))
      // Elbows back while the arms hang and swing; on the lap, out and down; out and a little
      // forward under the raised arms; out and down before the chest; down at the side with
      // the cup, out over the desk when reaching for it, and down in front for a sip
      pole
        .set(s * 0.2, 0, 1)
        .lerp(bend.set(s * 0.75, -0.7, 0.25), raised)
        .lerp(bend.set(s, -0.1, -0.35), overhead)
        // ...and out, down and forward as the hands come down beside his head
        .lerp(
          bend.set(s * LOWER_ELBOW.out, LOWER_ELBOW.down, LOWER_ELBOW.back),
          Math.sin(Math.PI * lower) * LOWER_ELBOW.weight,
        )
        // (pushed out before him, the elbows a little higher now that the desk is closer)
        .lerp(bend.set(s * 0.8, STRETCH_RETURN.pushElbows, 0.3), front)
        // Coming back from the stretch past the desk's edge: elbows out and up, then down again
        .lerp(bend.set(s, STRETCH_RETURN.elbowsUp, STRETCH_RETURN.back), Math.sin(Math.PI * release))
        // At the keys, sitting close: elbows out and up a little, forearms over the desk
        .lerp(bend.set(s * TYPING_ELBOW.out, TYPING_ELBOW.down, TYPING_ELBOW.back), ease(stage.type))
        // Holding the chair's seat: elbows back, a little out
        .lerp(bend.set(s * SEAT_ELBOW.out, SEAT_ELBOW.down, SEAT_ELBOW.back), onSeat)
        .lerp(bend.set(s * CUP_ELBOW.out, CUP_ELBOW.down, CUP_ELBOW.back - towardsCup * 0.5), cupArm)
        .lerp(bend.set(s * 0.55, -1, -0.15), limb.side === 'right' ? toMouth * cupArm : 0)
        .lerp(bend.set(s * LAMP_ELBOW.out, LAMP_ELBOW.down, LAMP_ELBOW.back), lampArm)
        .applyQuaternion(yawRotation)
      solve(limb.upperArm, limb.forearm, wrist, UPPER_ARM, FOREARM, -1)
      limb.hand.position.copy(wrist)
      // Hanging hands face the thighs, and trail a little behind each swing; seated hands lie
      // flat, fingers forward
      restHand
        .copy(limb.forearm.quaternion)
        .multiply(quaternion.setFromEuler(euler.set(0, -s * 1.2, 0)))
        .multiply(quaternion.setFromEuler(euler.set(s * swing * 0.35, 0, 0)))
        .slerp(
          quaternion.setFromEuler(euler.set(Math.PI / 2, DESK_YAW, 0)),
          ease(smoothstep(stage.sit, 0.45, 1)),
        )
      limb.hand.quaternion.copy(restHand)
      if (onSeat > 0) limb.hand.quaternion.slerp(seatHand, smoothstep(onSeat, 0.2, 0.9))
      if (t > 0 && t < 1) {
        if (t < 0.76) {
          // Turning on the way up: fingers to the ceiling, then palms up as the hands meet
          handFrame(fingers.set(0, 1, 0), palm.set(-s, 0, 0), handB)
          if (t < 0.64) turnThrough(restHand, handB, handA, turned, limb.hand.quaternion)
          else limb.hand.quaternion.slerpQuaternions(restHand, handA, turned)
        } else if (t >= 0.78) {
          limb.hand.quaternion.slerpQuaternions(restHand, handA, turned)
        }
      }

      // On the lid: turned to its grip as the hand goes to it, and back as it leaves for the keys
      if (limb.side === 'right' && stage.hands > 0) {
        limb.hand.quaternion.slerp(lidHand, ease(stage.hands) * (1 - ease(stage.type)))
      }
      if (lampArm > 0) limb.hand.quaternion.slerp(switchHand, smoothstep(lampArm, LIFT.share * 0.6, 0.85))
      if (limb.side === 'right') {
        // Lined up with the handle on the way out, so the fingers go straight through it;
        // turned to carry it; the reverse to set it down
        if (q > 0) {
          if (q < 0.4) limb.hand.quaternion.slerpQuaternions(carryHand, gripHand, bringOver)
          else if (q < 0.66) limb.hand.quaternion.copy(gripHand)
          else limb.hand.quaternion.slerpQuaternions(gripHand, restHand, withdraw)
        } else if (stage.carrying > 0) {
          limb.hand.quaternion.slerpQuaternions(carryHand, sipHand, toMouth)
        } else if (p > 0) {
          if (p < 0.4) {
            limb.hand.quaternion.slerpQuaternions(restHand, gripHand, smoothstep(reachOut, 0, 0.75))
          } else if (p < 0.58) limb.hand.quaternion.copy(gripHand)
          else limb.hand.quaternion.slerpQuaternions(gripHand, carryHand, liftAway)
        }

        // Held, the cup keeps exactly the place it had against the hand on the desk
        hold.held = holding
        if (holding) {
          hold.quaternion.copy(limb.hand.quaternion).multiply(CUP_IN_HAND)
          hold.position
            .copy(WRIST_IN_CUP)
            .applyQuaternion(hold.quaternion)
            .negate()
            .add(limb.hand.position)
        }
      }
    }
  }

  return { root, update, pelvis, cupHold: hold, orbPosition: orb }
}
