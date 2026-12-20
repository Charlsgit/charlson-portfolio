import { useFrame } from '@react-three/fiber'
import { useRef } from 'react'
import * as THREE from 'three'
import { panelCurve, projector } from '../../config/projector'
import { palette } from '../../config/theme'
import { stage } from '../../experience/stage'
import { createProjectionMaterial } from '../../lib/panelMaterial'
import { projectionLight } from '../../lib/projectionLight'
import { glowTexture } from '../../lib/textures'

const { panel } = projector
const LENS = new THREE.Vector3(...projector.position)
LENS.y += projector.lens
/** Middle of the panel's lower edge, where the beam meets it. */
const FOOT = new THREE.Vector3(...panel.center)
FOOT.y -= panel.height / 2
const glass = createProjectionMaterial(panel.width, panel.height, panel.radius)

/** Cylinder section, its hollow side towards the desk and the viewer. */
function createCurvedSheet() {
  const geometry = new THREE.PlaneGeometry(panel.width, panel.height, 72, 1)
  const { position } = geometry.attributes
  for (let i = 0; i < position.count; i++) {
    position.setZ(i, panelCurve(position.getX(i)))
  }
  return geometry
}
const curvedSheet = createCurvedSheet()

const { lerp, smoothstep } = THREE.MathUtils

/**
 * The curved sheet of light that carries a project's documentation, rising out of the projector.
 * Its text is HTML laid over it once it has formed; see ProjectDocument.
 */
export function ProjectHologram() {
  const sheet = useRef<THREE.Group>(null)
  const halo = useRef<THREE.MeshBasicMaterial>(null)

  useFrame(() => {
    if (!sheet.current || !halo.current) return
    // A bright sliver rides up on the beam, then unrolls upwards from its end
    const rise = smoothstep(stage.projection, 0.2, 0.7)
    const open = smoothstep(stage.projection, 0.45, 1)
    // Gone altogether while Vectoria is projected instead
    const { readme } = projectionLight
    sheet.current.visible = rise > 0 && readme > 0
    const height = lerp(0.012, 1, open)
    sheet.current.position.lerpVectors(LENS, FOOT, rise)
    sheet.current.position.y += (height * panel.height) / 2
    sheet.current.scale.set(lerp(0.08, 1, rise), height, 1)
    glass.uniforms.uOpacity.value = rise * readme
    halo.current.opacity = open * 0.16 * readme
  })

  return (
    <group ref={sheet} rotation-y={panel.yaw} visible={false}>
      {/* Light spreading into the air around the panel */}
      <mesh position-z={-0.01}>
        <planeGeometry args={[panel.width * 1.1, panel.height * 1.4]} />
        <meshBasicMaterial
          ref={halo}
          map={glowTexture}
          color={palette.cyan}
          transparent
          opacity={0}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>
      <mesh geometry={curvedSheet} material={glass} renderOrder={1} />
    </group>
  )
}
