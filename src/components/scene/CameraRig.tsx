import { useFrame, useThree } from '@react-three/fiber'
import gsap from 'gsap'
import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { openDisplay } from '../../config/laptop'
import { wall } from '../../config/wall'
import { actorPosition, stage } from '../../experience/stage'
import {
  displayDistance,
  FIELD_OF_VIEW,
  hologramFov,
  hologramView,
  wallView,
} from '../../lib/framing'
import { motionScale, prefersReducedMotion } from '../../lib/motion'

/**
 * Opening shot: the Wall of Fame on the left, then the character looking out at the city,
 * with the laptop in front.
 */
const ROOM = {
  position: new THREE.Vector3(1.35, 1.56, 2.45),
  target: new THREE.Vector3(-0.27, 1.34, -0.65),
}
/** Over the shoulder: from directly behind, the body would hide the laptop. */
const DESK = {
  position: new THREE.Vector3(1.3, 1.66, 2.2),
  target: new THREE.Vector3(0.02, 1.15, -0.25),
}
/** Where the open display is, for the close-up in front of it. */
const DISPLAY = openDisplay()
/** The close-up swings round through here, clear of the character's right shoulder. */
const APPROACH = new THREE.Vector3(0.78, 1.28, 0.4)
/** Between laptop and corner the camera swings out here, round his left side. */
const RETREAT = new THREE.Vector3(-2.1, 1.4, -0.4)
/**
 * Vectoria's orb over the desk projector, seen diagonally from the right of the desk: low
 * enough to see it float, far enough back to keep the desk and the room around it.
 */
const ORB_VIEW = {
  position: new THREE.Vector3(2.05, 1.28, 0.95),
  target: new THREE.Vector3(0.72, 0.9, -0.32),
}
/** From the corner the camera arcs round through here, in front of the desk. */
const ORB_ARC = new THREE.Vector3(0.6, 1.7, 3.3)

const position = new THREE.Vector3()
const target = new THREE.Vector3()
const closePosition = new THREE.Vector3()
const orbPosition = new THREE.Vector3()

const PARALLAX = { x: 0.26, y: 0.14 }
/** Below this aspect ratio the camera backs off to keep the desk in frame. */
const REFERENCE_ASPECT = 1.45

interface CameraRigProps {
  /** Starts the opening dolly once the loading screen begins to clear. */
  started: boolean
}

export function CameraRig({ started }: CameraRigProps) {
  const aspect = useThree(({ size }) => size.width / size.height)
  const intro = useRef({ distance: prefersReducedMotion ? 0 : 1 })
  const offset = useRef({ x: 0, y: 0 })

  useEffect(() => {
    if (!started || prefersReducedMotion) return
    const tween = gsap.to(intro.current, {
      distance: 0,
      duration: 3.2,
      ease: 'power3.out',
    })
    return () => {
      tween.kill()
    }
  }, [started])

  useFrame(({ camera, clock, pointer }, delta) => {
    const { damp } = THREE.MathUtils
    const shift = offset.current
    shift.x = damp(shift.x, pointer.x * PARALLAX.x * motionScale, 2.5, delta)
    shift.y = damp(shift.y, pointer.y * PARALLAX.y * motionScale, 2.5, delta)

    const fit = Math.min(Math.max(1, REFERENCE_ASPECT / aspect), 1.9)
    const { distance } = intro.current
    position.lerpVectors(ROOM.position, DESK.position, stage.camera)
    target.lerpVectors(ROOM.target, DESK.target, stage.camera)
    // Glances after him as he walks, so he never leaves the frame
    const walking = Math.sin(Math.PI * stage.walk) + Math.sin(Math.PI * stage.walkBack)
    target.x += actorPosition.x * walking * 0.5
    // A slow drift keeps the opening shot alive
    const drift = Math.sin(clock.elapsedTime * 0.22) * 0.07 * (1 - stage.camera) * motionScale

    camera.position
      .subVectors(position, target)
      .multiplyScalar(fit * (1 + distance * 0.35))
      .add(target)
    camera.position.x += shift.x + drift
    camera.position.y += shift.y + distance * 0.25

    const { closeUp } = stage
    if (closeUp > 0) {
      // Parallax fades out on the way, so the interface ends up sharp and steady
      closePosition
        .copy(DISPLAY.center)
        .addScaledVector(DISPLAY.normal, displayDistance(aspect))
      camera.position
        .multiplyScalar((1 - closeUp) ** 2)
        .addScaledVector(APPROACH, 2 * closeUp * (1 - closeUp))
        .addScaledVector(closePosition, closeUp * closeUp)
      // Looks at the display early, then travels towards it
      target.lerp(DISPLAY.center, 1 - (1 - closeUp) ** 2)
    }

    const { hologram } = stage
    if (hologram > 0) {
      const view = hologramView(aspect)
      camera.position
        .multiplyScalar((1 - hologram) ** 2)
        .addScaledVector(RETREAT, 2 * hologram * (1 - hologram))
        .addScaledVector(view.position, hologram * hologram)
      closePosition.copy(view.position).addScaledVector(view.forward, 3)
      target.lerp(closePosition, hologram)
    }
    // Running Vectoria: round to the right-hand side of the desk, to the projector
    const orb = THREE.MathUtils.smoothstep(stage.orb, 0.08, 1)
    if (orb > 0) {
      orbPosition
        .subVectors(ORB_VIEW.position, ORB_VIEW.target)
        .multiplyScalar(fit)
        .add(ORB_VIEW.target)
      camera.position
        .multiplyScalar((1 - orb) ** 2)
        .addScaledVector(ORB_ARC, 2 * orb * (1 - orb))
        .addScaledVector(orbPosition, orb * orb)
      target.lerp(ORB_VIEW.target, orb)
    }
    const lens = camera as THREE.PerspectiveCamera
    const fov = THREE.MathUtils.lerp(
      FIELD_OF_VIEW,
      hologramFov(aspect),
      hologram * (1 - orb),
    )
    if (Math.abs(lens.fov - fov) > 0.001) {
      lens.fov = fov
      lens.updateProjectionMatrix()
    }

    const { gallery, frame, frameX, frameY } = stage
    if (gallery > 0) {
      const view = wallView(aspect)
      const { lerp } = THREE.MathUtils
      const [wallX, , wallZ] = wall.position
      // Along the wall, to the viewer's right, is towards -z
      const z = wallZ - lerp(0, frameX + view.aside, frame)
      const y = lerp(view.middle, frameY - view.below, frame)
      const distance = lerp(view.distance, view.close, frame)
      camera.position.lerp(closePosition.set(wallX + distance, y, z), gallery)
      target.lerp(closePosition.set(wallX, y, z), gallery)
    }
    camera.lookAt(target)
  })

  return null
}
