import * as THREE from 'three'
import { palette, room } from '../../config/theme'
import { merge, place, texturedBox } from '../../lib/geometry'
import { CITY, cityMaterial } from '../../lib/city'
import { concreteTexture, fabricTexture, woodTexture } from '../../lib/surfaceTextures'
import { glowTexture } from '../../lib/textures'

const { halfWidth, height, back, front, window: opening } = room
const depth = front - back
const centerZ = (front + back) / 2
const windowWidth = opening.right - opening.left
const windowHeight = opening.top - opening.bottom
const windowX = (opening.left + opening.right) / 2
const windowY = (opening.top + opening.bottom) / 2

const plaster = new THREE.MeshStandardMaterial({
  map: concreteTexture,
  color: '#59616e',
  roughness: 0.92,
})
const floor = new THREE.MeshStandardMaterial({
  map: concreteTexture,
  roughnessMap: concreteTexture,
  color: '#474c55',
  roughness: 0.7,
  envMapIntensity: 0.45,
})
const slatWood = new THREE.MeshStandardMaterial({
  map: woodTexture,
  color: '#a39485',
  roughness: 0.6,
})
const blackMetal = new THREE.MeshStandardMaterial({
  color: '#14171c',
  metalness: 0.8,
  roughness: 0.42,
})

/* Back wall, built around the window opening */
const backWall = merge(
  [
    [-halfWidth, opening.left, 0, height],
    [opening.right, halfWidth, 0, height],
    [opening.left, opening.right, 0, opening.bottom],
    [opening.left, opening.right, opening.top, height],
  ].map(([x0, x1, y0, y1]) =>
    texturedBox(
      [x1 - x0, y1 - y0, 0.2],
      [(x0 + x1) / 2, (y0 + y1) / 2, back - 0.1],
    ),
  ),
  { keepUv: true },
)

const floorGeometry = texturedBox([halfWidth * 2, 0.1, depth], [0, -0.05, centerZ])

/* Left wall: vertical acoustic slats over a dark backing */
const SLAT_PITCH = 0.075
const slats = merge(
  Array.from({ length: Math.floor(depth / SLAT_PITCH) }, (_, i) =>
    texturedBox(
      [0.035, height, 0.042],
      [-halfWidth + 0.03, height / 2, back + 0.03 + i * SLAT_PITCH],
    ),
  ),
  { keepUv: true },
)

const windowFrame = merge([
  // Outer frame and sill
  ...[opening.left, opening.right].map((x) =>
    place(new THREE.BoxGeometry(0.05, windowHeight, 0.12), { position: [x, windowY, back] }),
  ),
  place(new THREE.BoxGeometry(windowWidth + 0.05, 0.05, 0.12), {
    position: [windowX, opening.top, back],
  }),
  place(new THREE.BoxGeometry(windowWidth + 0.08, 0.035, 0.24), {
    position: [windowX, opening.bottom, back + 0.04],
  }),
  // Mullions
  ...[1, 2].map((i) =>
    place(new THREE.BoxGeometry(0.028, windowHeight, 0.05), {
      position: [opening.left + (windowWidth * i) / 3, windowY, back - 0.03],
    }),
  ),
])

/* Cove lighting: under the sill, along the skirting and in the slat wall */
const coves = merge([
  place(new THREE.BoxGeometry(windowWidth, 0.008, 0.008), {
    position: [windowX, opening.bottom - 0.025, back + 0.14],
  }),
  place(new THREE.BoxGeometry(0.01, 0.01, depth), {
    position: [-halfWidth + 0.06, 0.02, centerZ],
  }),
  ...[-1.62, 0.18].map((z) =>
    place(new THREE.BoxGeometry(0.01, height, 0.012), {
      position: [-halfWidth + 0.05, height / 2, z],
    }),
  ),
])

interface GlowProps {
  position: [number, number, number]
  rotation?: [number, number, number]
  size: [number, number]
  color: string
  opacity: number
}

/** Painted light spill: cheaper than a real light for every strip. */
function Glow({ position, rotation, size, color, opacity }: GlowProps) {
  return (
    <mesh position={position} rotation={rotation}>
      <planeGeometry args={size} />
      <meshBasicMaterial
        map={glowTexture}
        color={color}
        transparent
        opacity={opacity}
        blending={THREE.AdditiveBlending}
        depthWrite={false}
      />
    </mesh>
  )
}

export function Room() {
  return (
    <group>
      <mesh geometry={floorGeometry} material={floor} receiveShadow />
      <mesh geometry={backWall} material={plaster} receiveShadow />
      <mesh geometry={slats} material={slatWood} receiveShadow />
      <mesh position={[-halfWidth, height / 2, centerZ]} rotation-y={Math.PI / 2}>
        <planeGeometry args={[depth, height]} />
        <meshStandardMaterial color="#0b0c0f" roughness={1} />
      </mesh>
      <mesh
        position={[halfWidth, height / 2, centerZ]}
        rotation-y={-Math.PI / 2}
        material={plaster}
      >
        <planeGeometry args={[depth, height]} />
      </mesh>
      <mesh position={[0, height, centerZ]} rotation-x={Math.PI / 2}>
        <planeGeometry args={[halfWidth * 2, depth]} />
        <meshStandardMaterial color="#1a1d23" roughness={1} />
      </mesh>

      {/* Window. The city sits well behind the glass, so it shifts with parallax. */}
      <mesh geometry={windowFrame} material={blackMetal} />
      <mesh position={[-0.9, 1.9, -7]} material={cityMaterial}>
        <planeGeometry args={[CITY.width, CITY.height]} />
      </mesh>
      <mesh position={[windowX, windowY, back - 0.04]}>
        <planeGeometry args={[windowWidth, windowHeight]} />
        <meshStandardMaterial
          color="#0a1420"
          transparent
          opacity={0.22}
          roughness={0.06}
          metalness={0.9}
          depthWrite={false}
        />
      </mesh>

      <mesh geometry={coves}>
        <meshBasicMaterial color="#5f93c4" />
      </mesh>
      <Glow
        position={[-halfWidth + 0.065, 1.4, -1.62]}
        rotation={[0, Math.PI / 2, 0]}
        size={[1.3, 4.6]}
        color={palette.blue}
        opacity={0.3}
      />
      <Glow
        position={[windowX, 0.5, back + 0.01]}
        size={[2.8, 0.9]}
        color={palette.blue}
        opacity={0.35}
      />
      {/* Window light reaching across the floor */}
      <Glow
        position={[0.1, 0.004, -1.6]}
        rotation={[-Math.PI / 2, 0, 0]}
        size={[4.2, 2.8]}
        color="#4d78c8"
        opacity={0.22}
      />

      <mesh position={[0, 0.008, 0.15]} rotation-x={-Math.PI / 2} receiveShadow>
        <planeGeometry args={[2.9, 2.2]} />
        <meshStandardMaterial map={fabricTexture} color="#3d4450" roughness={1} />
      </mesh>
      {/* Ambient occlusion under the desk and chair */}
      <mesh position={[0, 0.012, 0.15]} rotation-x={-Math.PI / 2}>
        <planeGeometry args={[2.6, 2]} />
        <meshBasicMaterial
          map={glowTexture}
          color="#000000"
          transparent
          opacity={0.75}
          depthWrite={false}
        />
      </mesh>
    </group>
  )
}
