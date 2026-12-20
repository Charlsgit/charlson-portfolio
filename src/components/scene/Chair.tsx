import * as THREE from 'three'
import { createLoft, createTaperedTube, merge, place } from '../../lib/geometry'
import { createRimMaterial } from '../../lib/materials'

const fabric = createRimMaterial({ color: '#23272e', roughness: 0.9, rim: 0.06 })
const metal = createRimMaterial({
  color: '#2a2e35',
  metalness: 0.85,
  roughness: 0.35,
  rim: 0.05,
})

const cushions = merge([
  // Seat
  createLoft(
    [
      { y: 0.4, rx: 0.2, rz: 0.19 },
      { y: 0.43, rx: 0.25, rz: 0.235 },
      { y: 0.47, rx: 0.245, rz: 0.23 },
      { y: 0.485, rx: 0.2, rz: 0.19 },
    ],
    8,
    24,
  ),
  // Low backrest, leaving the shoulders visible
  createLoft(
    [
      { y: 0.58, rx: 0.15, rz: 0.016, z: 0.215 },
      { y: 0.63, rx: 0.2, rz: 0.024, z: 0.22 },
      { y: 0.78, rx: 0.215, rz: 0.026, z: 0.225 },
      { y: 0.9, rx: 0.195, rz: 0.024, z: 0.235 },
      { y: 0.95, rx: 0.14, rz: 0.014, z: 0.24 },
    ],
    14,
    24,
  ),
])

const frame = merge([
  place(new THREE.CylinderGeometry(0.026, 0.032, 0.32, 12), { position: [0, 0.25, 0] }),
  createTaperedTube(
    [
      [0, 0.39, 0.05],
      [0, 0.4, 0.24],
      [0, 0.55, 0.275],
      [0, 0.75, 0.262],
    ],
    [0.022, 0.022, 0.02, 0.016],
  ),
  // Five-star base with casters
  ...Array.from({ length: 5 }, (_, i) => {
    const angle = (i / 5) * Math.PI * 2 + 0.3
    const x = Math.cos(angle) * 0.3
    const z = Math.sin(angle) * 0.3
    return [
      createTaperedTube(
        [
          [0, 0.11, 0],
          [x / 2, 0.1, z / 2],
          [x, 0.07, z],
        ],
        [0.026, 0.02, 0.014],
        4,
        6,
      ),
      place(new THREE.SphereGeometry(0.03, 10, 8), { position: [x, 0.03, z] }),
    ]
  }).flat(),
])

export function Chair() {
  return (
    <group>
      <mesh geometry={cushions} material={fabric} castShadow receiveShadow />
      <mesh geometry={frame} material={metal} castShadow />
    </group>
  )
}
