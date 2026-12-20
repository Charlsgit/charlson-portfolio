import { RoundedBox } from '@react-three/drei'
import * as THREE from 'three'
import { layout, palette } from '../../config/theme'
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
const ceramic = new THREE.MeshStandardMaterial({ color: '#c8c4bb', roughness: 0.28 })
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

const mug = merge([
  new THREE.LatheGeometry(
    [[0, 0], [0.032, 0], [0.037, 0.01], [0.038, 0.09], [0.034, 0.09], [0.033, 0.02], [0, 0.02]].map(
      ([x, y]) => new THREE.Vector2(x, y),
    ),
    24,
  ),
  place(new THREE.TorusGeometry(0.024, 0.006, 6, 14), { position: [0.042, 0.046, 0] }),
])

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

/** Slim task lamp: base, arm and a light bar reaching over the desk. */
const lamp = merge([
  place(new THREE.CylinderGeometry(0.07, 0.075, 0.016, 28), { position: [0, 0.008, 0] }),
  createTaperedTube(
    [[0, 0.01, 0], [0, 0.3, 0], [0.02, 0.43, 0.01], [0.1, 0.48, 0.05]],
    [0.008, 0.007, 0.006, 0.006],
    18,
    10,
  ),
  place(new THREE.BoxGeometry(0.36, 0.014, 0.035), {
    position: [0.24, 0.482, 0.08],
    rotation: [0, -0.25, 0],
  }),
])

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

      <mesh
        geometry={mug}
        material={ceramic}
        position={[0.66, TOP, 0]}
        rotation-y={-0.5}
        castShadow
      />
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
      <group position={[-0.86, TOP, -0.5]}>
        <mesh geometry={lamp} material={blackMetal} castShadow />
        <mesh position={[0.24, 0.473, 0.08]} rotation={[Math.PI / 2, 0, 0.25]}>
          <planeGeometry args={[0.34, 0.022]} />
          <meshBasicMaterial color="#ffe6c4" />
        </mesh>
      </group>
    </group>
  )
}
