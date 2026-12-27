import { useFrame } from '@react-three/fiber'
import { useRef } from 'react'
import * as THREE from 'three'
import { palette } from '../../config/theme'
import { stage } from '../../experience/stage'

/**
 * Ceiling key light with real shadows. They are redrawn only while the character, chair,
 * cup or laptop lid is moving, on every second frame, and kept the rest of the time.
 */
function KeyLight() {
  const light = useRef<THREE.DirectionalLight>(null)
  const frames = useRef(0)
  const drawnAt = useRef(0)

  useFrame(() => {
    if (!light.current) return
    const { walk, sit, settle, scoot, hands, lid, type, stretch, walkBack, pickup, place, lampReach } =
      stage
    const progress =
      walk +
      sit +
      settle +
      scoot +
      hands +
      lid +
      type +
      stretch * 3 +
      walkBack * 7 +
      pickup * 3 +
      place * 3 +
      lampReach * 3
    const frame = frames.current++
    if (frame >= 3 && (progress === drawnAt.current || frame % 2)) return
    drawnAt.current = progress
    light.current.shadow.autoUpdate = false
    light.current.shadow.needsUpdate = true
  })

  return (
    <directionalLight
      ref={light}
      color="#dbe8ff"
      intensity={2.5}
      position={[-1.9, 4.2, 2.1]}
      castShadow
      shadow-mapSize={[1024, 1024]}
      shadow-radius={5}
      shadow-bias={-0.0004}
      shadow-normalBias={0.035}
    >
      <orthographicCamera attach="shadow-camera" args={[-3, 3, 3, -3, 0.5, 9]} />
    </directionalLight>
  )
}

/** Light spilling from the laptop screen, following the lid. */
function ScreenLight() {
  const light = useRef<THREE.PointLight>(null)
  useFrame(() => {
    if (light.current) light.current.intensity = 0.35 * stage.lid * (1 - stage.screenOff)
  })
  return (
    <pointLight
      ref={light}
      color="#9fdcff"
      intensity={0}
      distance={1.8}
      decay={2}
      position={[0.06, 1.08, -0.14]}
    />
  )
}

export function Lighting() {
  return (
    <>
      <KeyLight />
      {/* Moonlit rim from the window */}
      <directionalLight color="#6f95ff" intensity={0.9} position={[1.6, 2.4, -3]} />
      {/* Shelf strips warming the left side of the room */}
      <pointLight
        color={palette.warm}
        intensity={1.75}
        distance={3.4}
        decay={2}
        position={[-1.7, 1.95, -1.75]}
      />
      <ScreenLight />
    </>
  )
}
