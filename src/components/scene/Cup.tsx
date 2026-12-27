import { useFrame } from '@react-three/fiber'
import { useRef } from 'react'
import * as THREE from 'three'
import { cup } from '../../config/cup'
import { cupHold } from '../../experience/stage'
import { merge, place } from '../../lib/geometry'

const mug = merge([
  new THREE.LatheGeometry(
    [[0, 0], [0.032, 0], [0.037, 0.01], [0.038, 0.09], [0.034, 0.09], [0.033, 0.02], [0, 0.02]].map(
      ([x, y]) => new THREE.Vector2(x, y),
    ),
    24,
  ),
  place(new THREE.TorusGeometry(0.024, 0.006, 6, 14), { position: [0.042, 0.046, 0] }),
])
const ceramic = new THREE.MeshStandardMaterial({ color: '#c8c4bb', roughness: 0.28 })

/**
 * The coffee cup on the desk. He takes it with him after work, so it follows his right
 * hand while held; the figure says where. Rendered after the figure, so it never lags it.
 */
export function Cup() {
  const mesh = useRef<THREE.Mesh>(null)

  useFrame(() => {
    const object = mesh.current
    if (!object) return
    if (cupHold.held) {
      object.position.copy(cupHold.position)
      object.quaternion.copy(cupHold.quaternion)
    } else {
      object.position.set(...cup.position)
      object.rotation.set(0, cup.yaw, 0)
    }
  })

  return (
    <mesh
      ref={mesh}
      geometry={mug}
      material={ceramic}
      position={cup.position}
      rotation-y={cup.yaw}
      castShadow
    />
  )
}
