import { useCursor } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useRef, useState } from 'react'
import * as THREE from 'three'
import { holograms, type Hologram } from '../../config/holograms'
import { timeUniform } from '../../lib/materials'
import { createPanelMaterial } from '../../lib/panelMaterial'

const ASPECT = 1.5
/** Distance from the camera at which an opened panel is read. */
const FOCUS_DISTANCE = 1.2

/** Gently curved sheet, so panels read as projections instead of flat cards. */
function createCurvedPanel() {
  const geometry = new THREE.PlaneGeometry(1, 1 / ASPECT, 12, 1)
  const position = geometry.attributes.position
  for (let i = 0; i < position.count; i++) {
    position.setZ(i, Math.pow(position.getX(i) * 2, 2) * 0.05)
  }
  return geometry
}
const panelGeometry = createCurvedPanel()

const panels = holograms.map((hologram, index) => ({
  ...hologram,
  material: createPanelMaterial(hologram.texture),
  // Different rates keep the panels from bobbing in step
  phase: index * 1.9,
  rate: 0.45 + (index % 3) * 0.12,
}))

// Scratch values, reused by every panel to avoid allocating each frame
const position = new THREE.Vector3()
const rotation = new THREE.Quaternion()
const euler = new THREE.Euler()

interface HoloPanelProps {
  panel: (typeof panels)[number]
  focusedId: Hologram['id'] | null
  onToggle?: (id: Hologram['id']) => void
}

function HoloPanel({ panel, focusedId, onToggle }: HoloPanelProps) {
  const mesh = useRef<THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>>(null)
  const [pointed, setPointed] = useState(false)
  const focused = focusedId === panel.id
  useCursor(pointed && focused)

  useFrame(({ camera, size }, delta) => {
    if (!mesh.current) return
    const t = timeUniform.value
    let scale = panel.width

    if (focused) {
      camera.getWorldDirection(position)
      position.multiplyScalar(FOCUS_DISTANCE).add(camera.position)
      rotation.copy(camera.quaternion)
      const fov = (camera as THREE.PerspectiveCamera).fov
      const viewHeight = 2 * FOCUS_DISTANCE * Math.tan(THREE.MathUtils.degToRad(fov / 2))
      const viewWidth = viewHeight * (size.width / size.height)
      scale = Math.min(viewHeight * 0.74 * ASPECT, viewWidth * 0.92)
    } else {
      const { phase, rate } = panel
      position.set(...panel.position)
      position.y += Math.sin(t * rate + phase) * 0.022
      position.x += Math.sin(t * rate * 0.6 + phase * 2) * 0.01
      euler.set(
        Math.sin(t * rate * 0.8 + phase) * 0.02,
        panel.yaw + Math.sin(t * rate * 0.5 + phase) * 0.035,
        0,
      )
      rotation.setFromEuler(euler)
      scale *= 0.9
    }

    const ease = 1 - Math.exp(-5.5 * delta)
    mesh.current.position.lerp(position, ease)
    mesh.current.quaternion.slerp(rotation, ease)
    mesh.current.scale.setScalar(THREE.MathUtils.lerp(mesh.current.scale.x, scale, ease))

    const { uFocus, uOpacity } = mesh.current.material.uniforms
    uFocus.value += ((focused ? 1 : 0) - uFocus.value) * ease
    // Panels exist only while chosen. Once faded out, they are not drawn at all.
    uOpacity.value += ((focused ? 1 : 0) - uOpacity.value) * ease
    mesh.current.visible = uOpacity.value > 0.01
  })

  return (
    <mesh
      ref={mesh}
      geometry={panelGeometry}
      material={panel.material}
      position={panel.position}
      rotation-y={panel.yaw}
      scale={panel.width}
      renderOrder={focused ? 10 : 1}
      visible={false}
      onPointerOver={(event) => {
        if (!focused) return
        event.stopPropagation()
        setPointed(true)
      }}
      onPointerOut={() => setPointed(false)}
      onClick={(event) => {
        if (!focused) return
        event.stopPropagation()
        setPointed(false)
        onToggle?.(panel.id)
      }}
    />
  )
}

interface HoloPanelsProps {
  /** The panel on show, or null to hide them all. */
  focusedId: Hologram['id'] | null
  onToggle?: (id: Hologram['id']) => void
}

export function HoloPanels(props: HoloPanelsProps) {
  return panels.map((panel) => <HoloPanel key={panel.id} panel={panel} {...props} />)
}
