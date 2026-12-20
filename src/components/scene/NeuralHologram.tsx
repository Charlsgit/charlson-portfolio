import { useFrame } from '@react-three/fiber'
import { useRef } from 'react'
import * as THREE from 'three'
import { panelCurve, projector } from '../../config/projector'
import { palette } from '../../config/theme'
import { stage } from '../../experience/stage'
import { createHoloMaterial, timeUniform } from '../../lib/materials'
import { projectionLight, updateProjectionLight } from '../../lib/projectionLight'
import { createRandom } from '../../lib/random'

/*
 * A layered neural network projected above the desk. Two draw calls, with the signals
 * animated in shaders, so the CPU does no per-node work.
 */

const LAYERS = [4, 6, 6, 3]
const LAYER_GAP = 0.125
const NODE_GAP = 0.062

function createNetwork() {
  const random = createRandom(42)
  const layers = LAYERS.map((count, layer) =>
    Array.from(
      { length: count },
      (_, i) =>
        new THREE.Vector3(
          (layer - (LAYERS.length - 1) / 2) * LAYER_GAP,
          (i - (count - 1) / 2) * NODE_GAP,
          // Staggered in depth, so the network has volume as it turns
          (i % 2 ? 1 : -1) * 0.045,
        ),
    ),
  )
  const nodes = layers.flat()

  const linePositions: number[] = []
  const lineT: number[] = []
  const lineSeeds: number[] = []
  layers.slice(0, -1).forEach((layer, index) => {
    for (const from of layer) {
      for (const to of layers[index + 1]) {
        const seed = random()
        linePositions.push(...from.toArray(), ...to.toArray())
        lineT.push(0, 1)
        lineSeeds.push(seed, seed)
      }
    }
  })

  const points = new THREE.BufferGeometry().setFromPoints(nodes)
  points.setAttribute(
    'aSize',
    new THREE.Float32BufferAttribute(nodes.map(() => random(0.044, 0.058)), 1),
  )
  points.setAttribute(
    'aSeed',
    new THREE.Float32BufferAttribute(nodes.map(() => random()), 1),
  )

  const lines = new THREE.BufferGeometry()
  lines.setAttribute('position', new THREE.Float32BufferAttribute(linePositions, 3))
  lines.setAttribute('aT', new THREE.Float32BufferAttribute(lineT, 1))
  lines.setAttribute('aSeed', new THREE.Float32BufferAttribute(lineSeeds, 1))
  return { points, lines }
}
const network = createNetwork()

const colors = {
  uCyan: { value: new THREE.Color(palette.cyan) },
  uBlue: { value: new THREE.Color(palette.blue) },
  uViolet: { value: new THREE.Color(palette.violet) },
}

/** Drawing-buffer height: node sizes are in metres, but gl_PointSize is in pixels. */
const bufferHeight = { value: 1 }
/** Points keep their size when their group shrinks, so the scale is passed on to them. */
const coreScale = { value: 1 }

const pointMaterial = createHoloMaterial({
  uniforms: { ...colors, uHeight: bufferHeight, uScale: coreScale },
  vertexShader: /* glsl */ `
    attribute float aSize;
    attribute float aSeed;
    uniform float uTime, uHeight, uScale;
    varying float vSeed;
    varying float vPulse;
    void main() {
      vSeed = aSeed;
      vPulse = 0.65 + 0.35 * sin(uTime * (0.6 + aSeed) + aSeed * 40.0);
      vec4 view = modelViewMatrix * vec4(position, 1.0);
      gl_Position = projectionMatrix * view;
      gl_PointSize = aSize * uScale * uHeight * projectionMatrix[1][1] * 0.5 / -view.z;
    }
  `,
  fragmentShader: /* glsl */ `
    uniform vec3 uCyan, uViolet;
    varying float vSeed;
    varying float vPulse;
    void main() {
      float r = length(gl_PointCoord - 0.5) * 2.0;
      float light = (1.0 - smoothstep(0.14, 0.32, r)) * 0.9 + pow(max(0.0, 1.0 - r), 2.5) * 0.55;
      gl_FragColor = vec4(mix(uCyan, uViolet, step(0.82, vSeed)) * light * vPulse, 1.0);
      #include <colorspace_fragment>
    }
  `,
})

const lineMaterial = createHoloMaterial({
  uniforms: colors,
  vertexShader: /* glsl */ `
    attribute float aT;
    attribute float aSeed;
    varying float vT;
    varying float vSeed;
    void main() {
      vT = aT;
      vSeed = aSeed;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform float uTime;
    uniform vec3 uCyan, uBlue;
    varying float vT;
    varying float vSeed;
    void main() {
      // A signal crosses each link, then rests before the next one
      float head = fract(uTime * (0.1 + vSeed * 0.1) + vSeed * 7.0) * 2.5;
      float signal = 1.0 - smoothstep(0.0, 0.16, abs(vT - head));
      gl_FragColor = vec4(uBlue * 0.2 + uCyan * (0.03 + signal * 0.8), 1.0);
      #include <colorspace_fragment>
    }
  `,
})

const LENS_RADIUS = 0.042
/** Steps along the beam, and around each rounded corner of the panel. */
const BEAM_STEPS = 64
const CORNER_STEPS = 6
const BEAM_ROWS = 12

/**
 * The beam as a grid: `uv.x` runs along the panel from its left end to its right end, and
 * `uv.y` from the lens to the panel. `aFoot` is where each column meets the panel's outline,
 * relative to the projector, so the light follows its curve and corners from end to end.
 */
const beam = (() => {
  const { panel, position, lens } = projector
  const { width, height, radius, center, yaw } = panel
  const across = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw))
  const outward = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw))
  const foot = (x: number) => {
    const corner = Math.max(0, Math.abs(x) - (width / 2 - radius))
    const rise = radius - Math.sqrt(Math.max(0, radius * radius - corner * corner))
    return new THREE.Vector3(...center)
      .sub(new THREE.Vector3(...position))
      .addScaledVector(across, x)
      .addScaledVector(outward, panelCurve(x))
      .setY(center[1] - height / 2 + rise - position[1])
  }

  const straight = width / 2 - radius
  const corner = Array.from(
    { length: CORNER_STEPS },
    (_, i) => straight + radius * Math.sin(((i + 1) / CORNER_STEPS) * (Math.PI / 2)),
  )
  const columns = [
    ...corner.map((x) => -x).reverse(),
    ...Array.from({ length: BEAM_STEPS + 1 }, (_, i) => (i / BEAM_STEPS) * 2 * straight - straight),
    ...corner,
  ]

  const geometry = new THREE.PlaneGeometry(1, 1, columns.length - 1, BEAM_ROWS)
  const { uv } = geometry.attributes
  const feet: number[] = []
  for (let i = 0; i < uv.count; i++) {
    const x = columns[i % columns.length]
    uv.setX(i, x / width + 0.5)
    feet.push(...foot(x).toArray())
  }
  geometry.setAttribute('aFoot', new THREE.Float32BufferAttribute(feet, 3))

  return {
    geometry,
    uniforms: {
      uLens: { value: new THREE.Vector3(0, lens, 0) },
      uLensHalf: { value: across.clone().multiplyScalar(LENS_RADIUS) },
      uFoot: { value: foot(0) },
    },
  }
})()
const beamProgress = { value: 0 }
const beamFade = { value: 1 }

/** A sheet of light fanning out from the lens until it becomes the panel's lower edge. */
const beamMaterial = createHoloMaterial({
  side: THREE.DoubleSide,
  uniforms: { ...colors, ...beam.uniforms, uProgress: beamProgress, uFade: beamFade },
  vertexShader: /* glsl */ `
    attribute vec3 aFoot;
    varying vec2 vUv;
    uniform vec3 uLens, uLensHalf, uFoot;
    uniform float uProgress;
    void main() {
      vUv = uv;
      float side = uv.x * 2.0 - 1.0;
      // Reaches out and widens together with the panel that it feeds
      vec3 far = mix(uLens, uFoot, uProgress) + (aFoot - uFoot) * mix(0.08, 1.0, uProgress);
      vec3 sheet = mix(uLens + uLensHalf * side, far, uv.y);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(sheet, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    varying vec2 vUv;
    uniform vec3 uCyan;
    uniform float uFade;
    void main() {
      // Bright at the lens, thinning as it spreads, then gathering where it meets the glass
      float light = mix(0.42, 0.1, sqrt(vUv.y)) + pow(vUv.y, 6.0) * 0.06;
      // The outer sides dissolve into the air, ever less so towards the panel's ends
      float side = min(vUv.x, 1.0 - vUv.x);
      float soft = smoothstep(0.0, 0.004 + 0.24 * (1.0 - vUv.y), side);
      gl_FragColor = vec4(uCyan * light * soft * uFade, 1.0);
      #include <colorspace_fragment>
    }
  `,
})

const housing = new THREE.CylinderGeometry(0.06, 0.07, 0.022, 32)

/**
 * The desk projector and its neural network. Dark until a project is projected: then the
 * network blooms, and settles into a small core under the documentation panel.
 */
export function NeuralHologram() {
  const light = useRef<THREE.Group>(null)
  const core = useRef<THREE.Group>(null)
  const lens = useRef<THREE.MeshBasicMaterial>(null)

  useFrame(({ gl }) => {
    bufferHeight.value = gl.domElement.height
    updateProjectionLight()
    beamFade.value = projectionLight.readme
    lens.current?.color.copy(projectionLight.lens)
    if (!light.current || !core.current) return
    const t = timeUniform.value
    const bloom = THREE.MathUtils.smoothstep(stage.projection, 0, 0.3)
    const settle = THREE.MathUtils.smoothstep(stage.projection, 0.3, 0.75)
    light.current.visible = stage.projection > 0
    beamProgress.value = THREE.MathUtils.smoothstep(stage.projection, 0.2, 0.7)
    coreScale.value = Math.max(0.001, bloom * (1 - settle * 0.68) * projectionLight.readme)
    core.current.scale.setScalar(coreScale.value)
    core.current.position.y = 0.34 - settle * 0.215 + Math.sin(t * 0.7) * 0.004
    core.current.rotation.y = 0.45 + t * 0.35
  })

  return (
    <group position={projector.position}>
      <mesh geometry={housing} position-y={0.011} castShadow>
        <meshStandardMaterial color="#1b1e24" metalness={0.8} roughness={0.35} />
      </mesh>
      <group ref={light} visible={false}>
        <mesh position-y={projector.lens} rotation-x={-Math.PI / 2}>
          <circleGeometry args={[LENS_RADIUS, 28]} />
          <meshBasicMaterial ref={lens} color={palette.cyan} />
        </mesh>
        <mesh geometry={beam.geometry} material={beamMaterial} frustumCulled={false} />
        <group ref={core}>
          <lineSegments geometry={network.lines} material={lineMaterial} />
          <points geometry={network.points} material={pointMaterial} />
        </group>
      </group>
    </group>
  )
}
