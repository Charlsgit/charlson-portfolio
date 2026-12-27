import * as THREE from 'three'
import { layout } from './theme'

/** Laptop placement and hinge, shared by the model and the hand that opens it. */
export const laptop = {
  position: layout.laptop,
  /** Turned towards the camera's side of the desk. */
  yaw: 0.2,
  scale: 1.12,
  lidLength: 0.31,
  /** Visible display, centred on the lid and just in front of it. */
  display: { width: 0.462, height: 0.29, depth: 0.0054, radius: 0.0075 },
  /** Hinge line in laptop space; high enough for the closed lid to clear the keys. */
  hinge: [0, 0.032, -0.15] as [x: number, y: number, z: number],
}

const CLOSED = Math.PI / 2
/** Open, the screen leans back a little past upright: within an easy reach of his chair. */
const OPEN = -0.08

/** Lid rotation about the hinge, from closed (0) to open (1). */
export const lidAngle = (open: number) => THREE.MathUtils.lerp(CLOSED, OPEN, open)

const UP = new THREE.Vector3(0, 1, 0)

/** World position of a point on the free edge of the lid. */
export function lidEdge(open: number, across: number, target: THREE.Vector3) {
  const angle = lidAngle(open)
  const [x, y, z] = laptop.hinge
  return target
    .set(
      x + across,
      y + Math.cos(angle) * laptop.lidLength,
      z + Math.sin(angle) * laptop.lidLength,
    )
    .multiplyScalar(laptop.scale)
    .applyAxisAngle(UP, laptop.yaw)
    .add(new THREE.Vector3(...laptop.position))
}

/** World position of the open display's centre, and the direction it faces. */
export function openDisplay() {
  const turn = new THREE.Quaternion().setFromEuler(
    new THREE.Euler(lidAngle(1), laptop.yaw, 0, 'YXZ'),
  )
  const hinge = new THREE.Vector3(...laptop.hinge)
    .multiplyScalar(laptop.scale)
    .applyAxisAngle(UP, laptop.yaw)
  const center = new THREE.Vector3(0, laptop.lidLength / 2, laptop.display.depth)
    .multiplyScalar(laptop.scale)
    .applyQuaternion(turn)
    .add(hinge)
    .add(new THREE.Vector3(...laptop.position))
  return { center, normal: new THREE.Vector3(0, 0, 1).applyQuaternion(turn) }
}
