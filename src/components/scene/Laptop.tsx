import { useCursor } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useLayoutEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { laptop, lidAngle } from '../../config/laptop'
import { palette } from '../../config/theme'
import { stage } from '../../experience/stage'
import type { JourneyState } from '../../experience/useJourney'
import { createRoundedPlane, createSlab, merge, place } from '../../lib/geometry'
import { createProjectsScreen } from '../../lib/laptopScreen'
import { createRimMaterial, timeUniform } from '../../lib/materials'
import { glowTexture, wallpaperTexture } from '../../lib/textures'

const WIDTH = 0.48
/** Slightly deeper than the lid is tall, so the closed edges line up. */
const DEPTH = 0.32
const CENTER_Z = laptop.hinge[2] + laptop.lidLength / 2
const CORNER = 0.016
const DECK = 0.02
const { display: screenSize, lidLength } = laptop

/* Bead-blasted aluminium: the room's reflection map gives it its soft highlights */
const aluminium = createRimMaterial({
  color: '#aeb2b8',
  metalness: 0.82,
  roughness: 0.4,
  rim: 0.05,
})
const trackpadMaterial = new THREE.MeshStandardMaterial({
  color: '#a3a7ad',
  metalness: 0.6,
  roughness: 0.28,
})
const keyMaterial = new THREE.MeshStandardMaterial({
  color: '#15171b',
  emissive: '#9fd8ff',
  emissiveIntensity: 0.015,
  roughness: 0.62,
})
const wellMaterial = new THREE.MeshStandardMaterial({ color: '#08090b', roughness: 0.85 })

/** Lays a part made in the xy plane flat on the deck, facing up. */
const onDeck = (geometry: THREE.BufferGeometry, y: number, z: number, x = 0) =>
  place(geometry, { position: [x, y, z], rotation: [-Math.PI / 2, 0, 0] })

const chassis = onDeck(createSlab(WIDTH, DEPTH, 0.018, CORNER, 0.004), DECK - 0.009, CENTER_Z)
const lidShell = createSlab(WIDTH, lidLength, 0.009, CORNER, 0.003)
const bezel = createRoundedPlane(WIDTH - 0.004, lidLength - 0.004, CORNER - 0.002)
const screen = createRoundedPlane(screenSize.width, screenSize.height, screenSize.radius)

const WELL = { width: 0.4, depth: 0.15, z: -0.062 }
const well = onDeck(
  createRoundedPlane(WELL.width + 0.006, WELL.depth + 0.006, 0.006),
  DECK + 0.0003,
  WELL.z,
)
const trackpad = onDeck(createRoundedPlane(0.176, 0.112, 0.008), DECK + 0.0004, 0.084)

/** Key widths per row, in key units: function row first, space bar row last. */
const KEY_ROWS = [
  Array<number>(14).fill(14.5 / 14),
  [...Array<number>(13).fill(1), 1.5],
  [1.5, ...Array<number>(13).fill(1)],
  [1.8, ...Array<number>(11).fill(1), 1.7],
  [2.3, ...Array<number>(10).fill(1), 2.2],
  [1, 1, 1, 1.25, 5, 1.25, 1, 1, 1, 1],
]

function createKeyboard() {
  const unit = WELL.width / 14.5
  const rowDepth = WELL.depth / (KEY_ROWS.length - 0.35)
  const gap = 0.0032
  const keys: THREE.BufferGeometry[] = []
  let z = WELL.z - WELL.depth / 2
  KEY_ROWS.forEach((row, r) => {
    const depth = r === 0 ? rowDepth * 0.65 : rowDepth
    let x = -WELL.width / 2
    for (const units of row) {
      const width = units * unit
      keys.push(
        place(new THREE.BoxGeometry(width - gap, 0.002, depth - gap), {
          position: [x + width / 2, DECK + 0.0014, z + depth / 2],
        }),
      )
      x += width
    }
    z += depth
  })
  return merge(keys)
}
const keyboard = createKeyboard()

/** Arrow with its tip at the origin, its shaft rising along +y. */
const arrow = merge([
  place(new THREE.ConeGeometry(0.026, 0.056, 20), {
    position: [0, 0.028, 0],
    rotation: [Math.PI, 0, 0],
  }),
  place(new THREE.CylinderGeometry(0.0075, 0.0075, 0.1, 12), { position: [0, 0.106, 0] }),
])

/** A glowing arrow aimed at the laptop, and a pool of light beneath it. */
function ClickCue({ hovered }: { hovered: boolean }) {
  const pool = useRef<THREE.MeshBasicMaterial>(null)
  const pointer = useRef<THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>>(null)

  useFrame((_, delta) => {
    if (!pool.current || !pointer.current) return
    const pulse = Math.sin(timeUniform.value * 2.6)
    const glow = hovered ? 0.7 : 0.3 + pulse * 0.1
    pool.current.opacity = THREE.MathUtils.damp(pool.current.opacity, glow, 8, delta)
    // Nudges along its own direction, towards the laptop and back
    pointer.current.position.y = 0.035 - pulse * 0.018
    pointer.current.material.opacity = hovered ? 1 : 0.82 + pulse * 0.16
  })

  return (
    <>
      <mesh position-y={0.008} rotation-x={-Math.PI / 2}>
        <planeGeometry args={[1, 0.78]} />
        <meshBasicMaterial
          ref={pool}
          map={glowTexture}
          color={palette.cyan}
          transparent
          opacity={0.3}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>
      {/* Light escaping along the closed lid */}
      <mesh position={[0, DECK + 0.0025, CENTER_Z + DEPTH / 2 - 0.003]}>
        <boxGeometry args={[WIDTH - 0.04, 0.003, 0.003]} />
        <meshBasicMaterial color={palette.cyan} />
      </mesh>
      {/* Comes in from the upper right, clear of the lid and of the character */}
      <group position={[0.2, 0.04, -0.02]} rotation-z={-0.95} scale={1.35}>
        <mesh ref={pointer} geometry={arrow}>
          <meshBasicMaterial color="#8be9ff" transparent toneMapped={false} />
        </mesh>
      </group>
    </>
  )
}

interface LaptopProps {
  state: JourneyState
  /** The project open in the hologram, if any. */
  project: string | null
  /** Keyboard focus is on the laptop's button, so it shows the same cue as a hover. */
  highlighted: boolean
  /** Starts the character's walk to the desk. */
  onOpen: () => void
}

/**
 * The main interface: clicked to begin, then home to the portfolio. The live interface is
 * HTML laid over the display once the camera is in front of it; see SurfaceOverlay.
 */
export function Laptop({ state, project, highlighted, onOpen }: LaptopProps) {
  const lid = useRef<THREE.Group>(null)
  /*
   * While a project's hologram is open, the HTML interface is set aside (it lines up with
   * the display only from in front of it), so the display itself shows the desktop open at
   * Projects. The picture stays until the interface has faded back in over it on return,
   * and is only made if a project is ever opened.
   */
  const [projectsScreen, setProjectsScreen] = useState<ReturnType<
    typeof createProjectsScreen
  > | null>(null)
  const [onScreen, setOnScreen] = useState<string | null>(null)
  const nextOnScreen = project ?? (state === 'PORTFOLIO_ACTIVE' ? onScreen : null)
  if (nextOnScreen !== onScreen) setOnScreen(nextOnScreen)
  if (onScreen && !projectsScreen) setProjectsScreen(createProjectsScreen())
  useLayoutEffect(() => {
    if (onScreen) projectsScreen?.show(onScreen)
  }, [onScreen, projectsScreen])
  const halo = useRef<THREE.MeshBasicMaterial>(null)
  const display = useRef<THREE.MeshBasicMaterial>(null)
  const lift = useRef(0)
  const [hovered, setHovered] = useState(false)

  // After a shutdown he is back at the window, and the laptop can be opened again
  const waiting = state === 'INTRO_STANDING' || state === 'WINDOW_IDLE'
  const lit = waiting && (hovered || highlighted)
  useCursor(waiting && hovered)

  useFrame((_, delta) => {
    if (!lid.current || !halo.current) return
    // Under the pointer, the closed lid lifts slightly
    lift.current = THREE.MathUtils.damp(lift.current, lit ? 0.05 : 0, 9, delta)
    lid.current.rotation.x = lidAngle(Math.max(stage.lid, lift.current))
    halo.current.opacity = 0.32 * stage.lid * (1 - stage.screenOff)
    display.current?.color.setScalar(1 - stage.screenOff)
  })

  return (
    <group position={laptop.position} rotation-y={laptop.yaw} scale={laptop.scale}>
      {waiting && (
        <>
          {/* Left alone to watch the city, he needs no arrow; a hover still responds */}
          {(state === 'INTRO_STANDING' || lit) && <ClickCue hovered={lit} />}
          {/* Invisible target, easier to hit than the thin closed laptop */}
          <mesh
            position-y={0.07}
            visible={false}
            onPointerOver={(event) => {
              event.stopPropagation()
              setHovered(true)
            }}
            onPointerOut={() => setHovered(false)}
            onClick={(event) => {
              event.stopPropagation()
              setHovered(false)
              onOpen()
            }}
          >
            <boxGeometry args={[WIDTH + 0.06, 0.16, DEPTH + 0.06]} />
          </mesh>
        </>
      )}

      <mesh geometry={chassis} material={aluminium} castShadow receiveShadow />
      <mesh geometry={well} material={wellMaterial} />
      <mesh geometry={keyboard} material={keyMaterial} />
      <mesh geometry={trackpad} material={trackpadMaterial} />

      {/* Lid, pivoting on the hinge */}
      <group ref={lid} position={laptop.hinge} rotation-x={lidAngle(0)}>
        <group position-y={lidLength / 2}>
          <mesh geometry={lidShell} material={aluminium} castShadow />
          {/* Edge-to-edge black glass, then the display with its rounded corners */}
          <mesh geometry={bezel} position-z={0.0048}>
            <meshBasicMaterial color="#020203" />
          </mesh>
          <mesh geometry={screen} position-z={screenSize.depth}>
            <meshBasicMaterial
              ref={display}
              map={onScreen && projectsScreen ? projectsScreen.texture : wallpaperTexture}
              toneMapped={false}
            />
          </mesh>
        </group>
        {/* Soft bloom around the display */}
        <mesh position={[0, lidLength / 2, -0.02]}>
          <planeGeometry args={[1.25, 0.95]} />
          <meshBasicMaterial
            ref={halo}
            map={glowTexture}
            color={palette.blue}
            transparent
            opacity={0}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </mesh>
      </group>
    </group>
  )
}
