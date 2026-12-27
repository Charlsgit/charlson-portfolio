import { useCursor } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { achievements } from '../../config/achievements'
import { palette } from '../../config/theme'
import { framePlace, frameSize, wall } from '../../config/wall'
import { stage } from '../../experience/stage'
import { createCertificate } from '../../lib/certificates'
import { merge, place } from '../../lib/geometry'
import { letterforms } from '../../lib/letterforms'
import { concreteTexture } from '../../lib/surfaceTextures'
import { glowTexture, spotlightTexture } from '../../lib/textures'

const HEIGHT = wall.top - wall.bottom
const MIDDLE = wall.bottom + HEIGHT / 2
const BORDER = 0.02
const FRAME_DEPTH = 0.028

/* ---------- Raised lettering, cut from the font's own outlines ---------- */

function letterShapes(outline: string) {
  const path = new THREE.ShapePath()
  const parts = outline.split(' ')
  const next = () => Number(parts.shift())
  while (parts.length) {
    const command = parts.shift()
    if (command === 'M') path.moveTo(next(), next())
    else if (command === 'L') path.lineTo(next(), next())
    else path.quadraticCurveTo(next(), next(), next(), next())
  }
  return path.toShapes()
}

function createLettering(text: string, width: number) {
  const TRACKING = 0.05
  const SPACE = 0.32
  const advance = (letter: string) => letterforms[letter]?.advance ?? SPACE
  const total = [...text].reduce((sum, letter) => sum + advance(letter) + TRACKING, -TRACKING)
  const size = width / total
  let x = -width / 2
  const letters: THREE.BufferGeometry[] = []
  for (const letter of text) {
    const form = letterforms[letter]
    if (form) {
      letters.push(
        place(
          new THREE.ExtrudeGeometry(letterShapes(form.outline), {
            depth: 0.07,
            bevelThickness: 0.008,
            bevelSize: 0.006,
            bevelSegments: 2,
            curveSegments: 5,
          }),
          { position: [x, 0, 0.006], scale: [size, size, size] },
        ),
      )
    }
    x += (advance(letter) + TRACKING) * size
  }
  return merge(letters)
}
const lettering = createLettering('WALL OF FAME', wall.title.width)

/* ---------- Frames, their shadows and the light falling on them ---------- */

const places = achievements.map((_, index) => framePlace(index))
const columnsX = [...new Set(places.map(({ x }) => x))]

const frames = merge(
  places.flatMap(({ x, y }) => {
    const { width, height } = frameSize
    const bar = (w: number, h: number, dx: number, dy: number) =>
      place(new THREE.BoxGeometry(w, h, FRAME_DEPTH), {
        position: [x + dx, y + dy, FRAME_DEPTH / 2 + 0.002],
      })
    const side = (width - BORDER) / 2
    const end = (height - BORDER) / 2
    return [
      bar(width, BORDER, 0, end),
      bar(width, BORDER, 0, -end),
      bar(BORDER, height - BORDER * 2, side, 0),
      bar(BORDER, height - BORDER * 2, -side, 0),
    ]
  }),
)

/** Soft shadows, pushed down and spread as by the lamps above. */
const frameShadows = merge(
  places.map(({ x, y }) =>
    place(new THREE.PlaneGeometry(frameSize.width * 1.5, frameSize.height * 1.6), {
      position: [x, y - 0.035, 0.0016],
    }),
  ),
  { keepUv: true },
)

const lightPools = merge(
  columnsX.map((x) =>
    place(new THREE.PlaneGeometry(0.8, 1.55), { position: [x, wall.top - 0.83, 0.0022] }),
  ),
  { keepUv: true },
)

const lamps = merge([
  place(new THREE.BoxGeometry(wall.width - 0.2, 0.014, 0.014), {
    position: [0, wall.top - 0.035, 0.12],
  }),
  ...columnsX.flatMap((x) => [
    place(new THREE.BoxGeometry(0.01, 0.01, 0.12), { position: [x, wall.top - 0.035, 0.06] }),
    place(new THREE.CylinderGeometry(0.017, 0.022, 0.06, 14), {
      position: [x, wall.top - 0.066, 0.115],
      rotation: [0.5, 0, 0],
    }),
  ]),
])

/*
 * The lamps are painted light, which cannot reach other surfaces. Frames, certificates and
 * lettering therefore carry some of it as their own warm glow, instead of real spotlights.
 */
const brass = new THREE.MeshStandardMaterial({
  color: '#c39a5e',
  metalness: 0.6,
  roughness: 0.36,
  emissive: '#7a4f20',
  emissiveIntensity: 0.55,
})
const darkMetal = new THREE.MeshStandardMaterial({
  color: '#17191d',
  metalness: 0.7,
  roughness: 0.45,
})

interface FrameProps {
  index: number
  /** The wall is being visited, so its certificate may load. */
  open: boolean
  selected: boolean
  dimmed: boolean
  onSelect: () => void
}

/*
 * How strongly a frame's contents carry the lamps' light: always, extra once the wall is
 * visited, and extra while looked at. Real documents are lit well enough to read from the
 * room, in a near-neutral light that keeps their own colours, and stop short of washing
 * out their white paper. Title cards keep the original, dimmer and warmer setting.
 */
const CARD_LIGHT = { color: '#ffdcb0', base: 0.3, visited: 0.3, lit: 0 }
const DOCUMENT_LIGHT = { color: '#fff3e6', base: 0.68, visited: 0.12, lit: 0.08 }

function Frame({ index, open, selected, dimmed, onSelect }: FrameProps) {
  const [certificate] = useState(() => createCertificate(achievements[index]))
  const light = achievements[index].image ? DOCUMENT_LIGHT : CARD_LIGHT
  const art = useRef<THREE.MeshStandardMaterial>(null)
  const glow = useRef<THREE.MeshBasicMaterial>(null)
  const [hovered, setHovered] = useState(false)
  useCursor(open && hovered)
  const { x, y } = places[index]

  // Hung with the room, so the documents are on the wall from the first view. Visiting the
  // wall asks again, which only fetches if an earlier attempt failed.
  useEffect(() => {
    certificate.loadImage()
  }, [open, certificate])

  useFrame((_, delta) => {
    if (!art.current || !glow.current) return
    const { damp } = THREE.MathUtils
    const lit = selected || (open && hovered)
    const tone = dimmed && !lit ? 0.35 : 1
    art.current.color.setScalar(damp(art.current.color.r, tone, 6, delta))
    // The lamps come up as the visitor approaches
    const lamp = (light.base + stage.gallery * light.visited + (lit ? light.lit : 0)) * tone
    art.current.emissiveIntensity = damp(art.current.emissiveIntensity, lamp, 6, delta)
    glow.current.opacity = damp(glow.current.opacity, lit ? 0.5 : 0, 7, delta)
  })

  return (
    <group position={[x, y, 0]}>
      <mesh position-z={0.003}>
        <planeGeometry args={[frameSize.width * 1.55, frameSize.height * 1.65]} />
        <meshBasicMaterial
          ref={glow}
          map={glowTexture}
          color={palette.warm}
          transparent
          opacity={0}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>
      <mesh
        position-z={0.012}
        onPointerOver={(event) => {
          if (!open) return
          event.stopPropagation()
          setHovered(true)
        }}
        onPointerOut={() => setHovered(false)}
        onClick={(event) => {
          if (!open) return
          event.stopPropagation()
          onSelect()
        }}
      >
        <planeGeometry args={[frameSize.width - BORDER, frameSize.height - BORDER]} />
        <meshStandardMaterial
          ref={art}
          map={certificate.texture}
          roughness={0.6}
          emissive={light.color}
          emissiveMap={certificate.texture}
          emissiveIntensity={light.base}
        />
      </mesh>
    </group>
  )
}

interface WallOfFameProps {
  /** The visitor is in the room, so the wall can be approached. */
  available: boolean
  /** The visitor is standing in front of it. */
  open: boolean
  highlighted: boolean
  selected: number | null
  onOpen: () => void
  onSelect: (index: number | null) => void
}

/** A physical gallery on the left-hand wall: one frame for each achievement. */
export function WallOfFame({
  available,
  open,
  highlighted,
  selected,
  onOpen,
  onSelect,
}: WallOfFameProps) {
  const letters = useRef<THREE.MeshStandardMaterial>(null)
  const halo = useRef<THREE.MeshBasicMaterial>(null)
  const pools = useRef<THREE.MeshBasicMaterial>(null)
  const [hovered, setHovered] = useState(false)
  const lit = available && (hovered || highlighted)
  useCursor(available && hovered)

  useFrame((_, delta) => {
    if (!letters.current || !halo.current || !pools.current) return
    const { damp } = THREE.MathUtils
    // Brightens to say it can be visited, and stays bright while it is
    const level = lit ? 1 : stage.gallery * 0.6
    letters.current.emissiveIntensity = damp(
      letters.current.emissiveIntensity,
      0.42 + level * 0.4,
      7,
      delta,
    )
    halo.current.opacity = damp(halo.current.opacity, 0.26 + level * 0.2, 7, delta)
    pools.current.opacity = damp(pools.current.opacity, 0.42 + level * 0.2, 7, delta)
  })

  return (
    <group position={wall.position} rotation-y={Math.PI / 2}>
      <mesh
        position={[0, MIDDLE, -0.015]}
        receiveShadow
        onPointerOver={(event) => {
          if (!available) return
          event.stopPropagation()
          setHovered(true)
        }}
        onPointerOut={() => setHovered(false)}
        onClick={(event) => {
          if (!available && !open) return
          event.stopPropagation()
          if (available) {
            setHovered(false)
            onOpen()
          } else onSelect(null)
        }}
      >
        <boxGeometry args={[wall.width, HEIGHT, 0.03]} />
        <meshStandardMaterial map={concreteTexture} color="#4a4d55" roughness={0.78} />
      </mesh>

      <mesh geometry={lightPools}>
        <meshBasicMaterial
          ref={pools}
          map={spotlightTexture}
          color={palette.warm}
          transparent
          opacity={0.3}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>
      <mesh geometry={frameShadows}>
        <meshBasicMaterial
          map={glowTexture}
          color="#000000"
          transparent
          opacity={0.8}
          depthWrite={false}
        />
      </mesh>
      <mesh geometry={frames} material={brass} />
      <mesh geometry={lamps} material={darkMetal} />

      <mesh geometry={lettering} position-y={wall.title.y}>
        <meshStandardMaterial
          ref={letters}
          color="#e2b678"
          metalness={0.55}
          roughness={0.32}
          emissive="#ff9c3f"
          emissiveIntensity={0.42}
        />
      </mesh>
      <mesh position={[0, wall.title.y + 0.05, 0.0028]}>
        <planeGeometry args={[wall.title.width * 1.35, 0.46]} />
        <meshBasicMaterial
          ref={halo}
          map={glowTexture}
          color={palette.warm}
          transparent
          opacity={0.26}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>

      {achievements.map(({ id }, index) => (
        <Frame
          key={id}
          index={index}
          open={open}
          selected={selected === index}
          dimmed={selected !== null}
          onSelect={() => onSelect(index)}
        />
      ))}
    </group>
  )
}
