import { RoundedBox } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useRef } from 'react'
import * as THREE from 'three'
import { lamp as lampPlace } from '../../config/lamp'
import { layout, palette } from '../../config/theme'
import { stage } from '../../experience/stage'
import { switchDown } from '../../lib/lampSwitch'
import { createTaperedTube, merge, place, texturedBox } from '../../lib/geometry'
import { fabricTexture, woodTexture } from '../../lib/surfaceTextures'
import { glowTexture } from '../../lib/textures'

const WIDTH = 2.1
const DEPTH = 0.8
const CENTER_Z = -0.27
const TOP = layout.deskTop

const walnut = new THREE.MeshStandardMaterial({
  map: woodTexture,
  color: '#b89c88',
  roughness: 0.42,
})
const blackMetal = new THREE.MeshStandardMaterial({
  color: '#16191e',
  metalness: 0.8,
  roughness: 0.4,
})
const paper = new THREE.MeshStandardMaterial({ color: '#39465a', roughness: 0.75 })
const felt = new THREE.MeshStandardMaterial({
  map: fabricTexture,
  color: '#3a3f48',
  roughness: 1,
})

const desktop = merge(
  [
    texturedBox([WIDTH, 0.038, DEPTH], [0, TOP - 0.019, CENTER_Z]),
    // Slim drawer unit under the right side
    texturedBox([0.46, 0.13, DEPTH - 0.14], [0.6, TOP - 0.11, CENTER_Z - 0.03]),
  ],
  { keepUv: true },
)

const legs = merge(
  [-1, 1].flatMap((side) => [
    place(new THREE.BoxGeometry(0.05, 0.7, 0.07), {
      position: [side * 0.92, 0.36, CENTER_Z],
    }),
    place(new THREE.BoxGeometry(0.06, 0.03, 0.66), {
      position: [side * 0.92, 0.015, CENTER_Z],
    }),
  ]),
)

const notebooks = merge([
  place(new THREE.BoxGeometry(0.2, 0.018, 0.27), { position: [0, 0.009, 0] }),
  place(new THREE.BoxGeometry(0.18, 0.014, 0.25), {
    position: [0.005, 0.025, 0],
    rotation: [0, 0.14, 0],
  }),
])

const mouse = place(new THREE.SphereGeometry(0.05, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2), {
  scale: [0.62, 0.6, 1.05],
})

/** Slim task lamp: base and arm; its light bar is placed separately so it can tip. */
const lamp = merge([
  place(new THREE.CylinderGeometry(0.07, 0.075, 0.016, 28), { position: [0, 0.008, 0] }),
  createTaperedTube(
    [[0, 0.01, 0], [0, 0.3, 0], [0.02, 0.43, 0.01], [0.1, 0.48, 0.05]],
    [0.008, 0.007, 0.006, 0.006],
    18,
    10,
  ),
])
const lampBar = new THREE.BoxGeometry(0.36, 0.014, 0.035)
const switchMaterial = new THREE.MeshStandardMaterial({ color: '#2b2f36', roughness: 0.5 })

/*
 * The lamp stands just beside the laptop's left rear corner (at -0.238, -0.287), its base
 * about 4cm clear of it, turned so the light bar runs along the laptop's width. The bar
 * hangs 11cm above the top of the open display and 7cm in front of it, tipped down
 * towards the keyboard. Seen from in front of the laptop it shows above the display.
 */
const BAR = { yaw: -0.25, tilt: -0.45 }
/** Warm white, about 3000K, a little short of yellow. */
const LAMP_LIGHT = '#ffd3a8'
/** The bar's diffuser, unlit and lit. */
const FACE_OFF = new THREE.Color('#25272c')
const FACE_ON = new THREE.Color('#ffe8cc')
/** Full brightness: the spot's intensity, and the opacity of its halo and of its pool. */
const FULL = { light: 0.8, halo: 0.3, pool: 0.12 }
/** How fast it comes up after the press (most of the way in about 0.35s), and goes out (0.25s). */
const WARM_UP = 9
const FADE_OUT = 12
/** Where the lamp's light is aimed: the middle of the keyboard. */
const lampTarget = new THREE.Object3D()
lampTarget.position.set(0, TOP + 0.02, -0.08)

/**
 * The desk lamp. Its switch is pressed by his hand: the button goes down under his
 * fingertip on the same curve the hand follows, and the lamp changes over only at the
 * press, when the button is fully down (see lampSwitch.ts). stage.lamp is that switched
 * state, 0 or 1; the light, the glow round its bar, the pool on the desk and the bar's
 * lit face come up to it, or go down, in a fraction of a second, as an LED lamp does.
 * The light stays in the scene at zero rather than coming and going, which would make
 * every lit material recompile.
 */
function DeskLamp() {
  const light = useRef<THREE.SpotLight>(null)
  const face = useRef<THREE.MeshBasicMaterial>(null)
  const halo = useRef<THREE.MeshBasicMaterial>(null)
  const pool = useRef<THREE.MeshBasicMaterial>(null)
  const button = useRef<THREE.Mesh>(null)
  const glow = useRef(0)

  useFrame((_, delta) => {
    if (button.current) {
      button.current.position.y =
        lampPlace.switch[1] - lampPlace.button.travel * switchDown(stage.lampReach)
    }
    const on = (glow.current = THREE.MathUtils.damp(
      glow.current,
      stage.lamp,
      stage.lamp > glow.current ? WARM_UP : FADE_OUT,
      Math.min(delta, 0.1),
    ))
    if (light.current) light.current.intensity = FULL.light * on
    if (halo.current) halo.current.opacity = FULL.halo * on
    if (pool.current) pool.current.opacity = FULL.pool * on
    face.current?.color.lerpColors(FACE_OFF, FACE_ON, on)
  })

  return (
    <>
      <group position={lampPlace.position} rotation-y={lampPlace.yaw}>
        <mesh geometry={lamp} material={blackMetal} castShadow />
        {/* The switch: a small button on the base, pressed by his left hand */}
        <mesh ref={button} position={lampPlace.switch} material={switchMaterial}>
          <cylinderGeometry
            args={[lampPlace.button.radius, lampPlace.button.radius + 0.001, lampPlace.button.height, 16]}
          />
        </mesh>
        {/* The light bar, tipped down towards the keyboard */}
        <group position={[0.24, 0.482, 0.08]} rotation-y={BAR.yaw}>
          <group rotation-x={BAR.tilt}>
            <mesh geometry={lampBar} material={blackMetal} castShadow />
            <mesh position-y={-0.0075} rotation-x={Math.PI / 2}>
              <planeGeometry args={[0.34, 0.022]} />
              <meshBasicMaterial ref={face} color={FACE_OFF} toneMapped={false} />
            </mesh>
            <mesh position={[0, -0.004, 0.02]}>
              <planeGeometry args={[0.56, 0.2]} />
              <meshBasicMaterial
                ref={halo}
                map={glowTexture}
                color={LAMP_LIGHT}
                transparent
                opacity={0}
                blending={THREE.AdditiveBlending}
                depthWrite={false}
              />
            </mesh>
          </group>
        </group>
      </group>

      {/* Its light: one warm spot onto the keyboard and desk, with no shadows of its own */}
      <primitive object={lampTarget} />
      <spotLight
        ref={light}
        position={[-0.1, TOP + 0.465, -0.3]}
        target={lampTarget}
        color={LAMP_LIGHT}
        intensity={0}
        distance={1.5}
        decay={2}
        angle={0.85}
        penumbra={1}
      />
      {/* The pool of lamplight on the desk */}
      <mesh position={[-0.05, TOP + 0.008, -0.06]} rotation-x={-Math.PI / 2}>
        <planeGeometry args={[1, 0.72]} />
        <meshBasicMaterial
          ref={pool}
          map={glowTexture}
          color={LAMP_LIGHT}
          transparent
          opacity={0}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>
    </>
  )
}

export function Desk() {
  return (
    <group>
      <mesh geometry={desktop} material={walnut} castShadow receiveShadow />
      <mesh geometry={legs} material={blackMetal} castShadow />

      {/* Desk mat */}
      <RoundedBox
        args={[0.92, 0.005, 0.42]}
        radius={0.002}
        smoothness={1}
        position={[0.1, TOP + 0.0025, -0.12]}
        material={felt}
        receiveShadow
      />

      {/* LED strip under the front edge */}
      <mesh position={[0, TOP - 0.04, CENTER_Z + DEPTH / 2 - 0.02]}>
        <boxGeometry args={[WIDTH - 0.1, 0.006, 0.006]} />
        <meshBasicMaterial color={palette.cyan} />
      </mesh>

      {/* Screen light pooling on the desk */}
      <mesh position={[0.06, TOP + 0.007, -0.1]} rotation-x={-Math.PI / 2}>
        <planeGeometry args={[1.3, 0.7]} />
        <meshBasicMaterial
          map={glowTexture}
          color={palette.blue}
          transparent
          opacity={0.16}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>

      {/* The coffee cup lives in Cup.tsx, beside the character who carries it */}
      <mesh
        geometry={mouse}
        material={blackMetal}
        position={[0.44, TOP + 0.005, -0.06]}
        rotation-y={0.15}
        castShadow
      />
      <mesh
        geometry={notebooks}
        material={paper}
        position={[0.5, TOP, -0.47]}
        rotation-y={-0.25}
        castShadow
        receiveShadow
      />
      <DeskLamp />
    </group>
  )
}
