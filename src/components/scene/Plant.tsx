import * as THREE from 'three'
import { createTaperedTube, merge, paint, place } from '../../lib/geometry'
import { createRandom } from '../../lib/random'

/** An arching leaf that starts at the origin and grows along +z. */
function createLeaf(length: number, width: number, droop: number) {
  const geometry = new THREE.PlaneGeometry(1, 1, 2, 7)
  const position = geometry.attributes.position
  for (let i = 0; i < position.count; i++) {
    const side = position.getX(i) * 2
    const t = position.getY(i) + 0.5
    const halfWidth = (width / 2) * Math.pow(Math.sin(Math.PI * Math.min(0.02 + t, 1)), 0.75)
    position.setXYZ(
      i,
      side * halfWidth,
      // Folded along the midrib, then bending under its own weight
      Math.abs(side) * halfWidth * 0.35 + length * (0.35 * t - droop * t * t),
      length * t,
    )
  }
  geometry.computeVertexNormals()
  return geometry
}

function createPlant() {
  const random = createRandom(8)
  const greens = ['#2f5a38', '#3d6d42', '#274d33', '#4a7a48']
  const foliage: THREE.BufferGeometry[] = []
  for (let i = 0; i < 24; i++) {
    const angle = i * 2.399963
    const height = 0.42 + (i / 24) * 0.72
    const reach = random(0.05, 0.13)
    const tip = [Math.sin(angle) * reach, height, Math.cos(angle) * reach] as const
    foliage.push(
      paint(
        createTaperedTube(
          [[0, 0.3, 0], [tip[0] * 0.4, height * 0.7, tip[2] * 0.4], tip],
          [0.006, 0.005, 0.004],
          4,
          5,
        ),
        '#3b5a35',
      ),
      paint(
        place(createLeaf(random(0.24, 0.38), random(0.1, 0.16), random(0.35, 0.8)), {
          position: tip,
          rotation: [0, angle, 0],
        }),
        greens[i % greens.length],
      ),
    )
  }
  const pot = new THREE.LatheGeometry(
    [[0, 0], [0.12, 0], [0.165, 0.32], [0.15, 0.33], [0.14, 0.29], [0, 0.29]].map(
      ([x, y]) => new THREE.Vector2(x, y),
    ),
    24,
  )
  return { foliage: merge(foliage), pot: merge([pot]) }
}
const plant = createPlant()

export function Plant(props: { position: [number, number, number]; scale?: number }) {
  return (
    <group {...props}>
      <mesh geometry={plant.foliage} castShadow receiveShadow>
        <meshStandardMaterial vertexColors roughness={0.55} side={THREE.DoubleSide} />
      </mesh>
      <mesh geometry={plant.pot} castShadow receiveShadow>
        <meshStandardMaterial color="#4b5058" roughness={0.7} />
      </mesh>
    </group>
  )
}
