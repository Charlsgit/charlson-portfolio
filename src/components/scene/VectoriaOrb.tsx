import { useCursor } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useRef, useState } from 'react'
import * as THREE from 'three'
import { projector } from '../../config/projector'
import { vectoriaOrb } from '../../config/vectoriaOrb'
import { orbPosition } from '../../experience/stage'
import { projectionLooks } from '../../config/projection'
import { createHoloMaterial, timeUniform } from '../../lib/materials'
import { motionScale } from '../../lib/motion'
import { projectionLight } from '../../lib/projectionLight'
import { createRandom } from '../../lib/random'
import { glowTexture } from '../../lib/textures'

const { shell, core, fluid, metresPerPixel, hover } = vectoriaOrb
/** Half the side of the square it is drawn on, in the original's pixels. */
const HALF = 56
const ORB_RADIUS = shell.radius * metresPerPixel
/** The projector's lens, where its light comes from. */
const LENS = new THREE.Vector3(...projector.position)
LENS.y += projector.lens
const LENS_RADIUS = 0.042
/** Middle of the orb, floating above the lens. */
const PLACE = LENS.clone().setY(LENS.y + hover + ORB_RADIUS)
orbPosition.copy(PLACE)
/** Height of the compact beam, from the lens into the bottom of the orb. */
const BEAM_HEIGHT = hover + ORB_RADIUS * 0.6
const PARTICLES = 16

const glsl = (n: number) => n.toFixed(4)
const orange = new THREE.Color(projectionLooks.vectoria.light)

/** A GLSL function giving the colour of a Qt gradient at `t`, straight alpha, 0 to 1. */
function gradient(name: string, stops: typeof shell.stops) {
  const colour = ([, r, g, b, a]: (typeof stops)[number]) =>
    `vec4(${[r, g, b, a].map((c) => glsl(c / 255)).join(', ')})`
  const steps = stops
    .slice(1)
    .map(
      (stop, i) =>
        `if (t <= ${glsl(stop[0])}) return mix(${colour(stops[i])}, ${colour(stop)}, ` +
        `(t - ${glsl(stops[i][0])}) / ${glsl(stop[0] - stops[i][0])});`,
    )
  return `vec4 ${name}(float t) {
    t = clamp(t, 0.0, 1.0);
    ${steps.join('\n    ')}
    return ${colour(stops[stops.length - 1])};
  }`
}

const vec2 = ([x, y]: number[]) => `vec2(${glsl(x)}, ${glsl(y)})`

const material = new THREE.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  uniforms: {
    uPhase: { value: 0 },
    uShow: { value: 0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vPixel;
    void main() {
      vPixel = (uv - 0.5) * ${glsl(HALF * 2)};
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    varying vec2 vPixel;
    uniform float uPhase, uShow;

    ${gradient('shellColour', shell.stops)}
    ${gradient('coreColour', core.stops)}

    /** Inside a circle, with an edge one pixel soft as QPainter's antialiasing. */
    float disc(vec2 p, float radius) {
      return clamp(radius - length(p) + 0.5, 0.0, 1.0);
    }

    /** QPainter's source-over, on premultiplied colour. */
    vec4 over(vec4 below, vec4 colour) {
      return vec4(colour.rgb * colour.a, colour.a) + below * (1.0 - colour.a);
    }

    void main() {
      vec2 p = vPixel;
      float pulse = (sin(uPhase * ${glsl(vectoriaOrb.pulseRate)}) + 1.0) / 2.0;
      float breathe = (sin(uPhase * ${glsl(vectoriaOrb.breatheRate)}) + 1.0) / 2.0;
      float coreRadius = ${glsl(core.radius)} + breathe * ${glsl(core.breathe)};
      float shellRadius = ${glsl(shell.radius)} + breathe * ${glsl(shell.breathe)};
      vec4 paint = vec4(0.0);

      // Glass shell
      vec4 glass = shellColour(
        length(p - ${vec2(shell.offset)}) / (shellRadius * ${glsl(shell.spread)}));
      glass.a *= disc(p, shellRadius);
      paint = over(paint, glass);

      // Core
      float coreReach = coreRadius * ${glsl(core.spread)};
      vec4 glow = coreColour(length(p - ${vec2(core.offset)}) / coreReach);
      glow.a *= disc(p, coreReach);
      paint = over(paint, glow);

      // Light drifting inside the core
      float inside = disc(p, coreRadius * ${glsl(fluid.clip)});
      ${fluid.colors
        .map(
          ([r, g, b, a], i) => /* glsl */ `
      {
        float angle = uPhase * ${glsl(fluid.speed)} + ${glsl((i * 2 * Math.PI) / fluid.colors.length)};
        vec2 centre = vec2(
          sin(angle * 0.8 + ${glsl(i)}) * ${glsl(fluid.travel)},
          -cos(angle * 0.7 + ${glsl(i * 1.4)}) * ${glsl(fluid.travel * 0.7)});
        float radius = ${glsl(fluid.radius)} + pulse * 3.0 + ${glsl((i % 2) * 1.5)};
        float alpha = ${glsl(a / 255)} * (0.72 + pulse * 0.28);
        float t = length(p - centre - vec2(-0.25, 0.3) * radius) / (radius * 1.5);
        float fade = t < 0.42 ? mix(1.0, 0.62, t / 0.42) : mix(0.62, 0.0, (t - 0.42) / 0.58);
        vec4 spot = vec4(${[r, g, b].map((c) => glsl(c / 255)).join(', ')},
          alpha * clamp(fade, 0.0, 1.0) * disc(p - centre, radius) * inside);
        paint = over(paint, spot);
      }`,
        )
        .join('')}

      float alpha = paint.a * uShow;
      if (alpha < 0.002) discard;
      // The original paints in sRGB; the renderer expects linear colour
      vec3 colour = pow(paint.rgb / max(paint.a, 0.0001), vec3(2.2));
      gl_FragColor = vec4(colour, alpha);
      #include <colorspace_fragment>
    }
  `,
})

/** Soft column of light from the lens up to the orb, brightest where it faces the viewer. */
const beamMaterial = createHoloMaterial({
  side: THREE.DoubleSide,
  uniforms: { uLight: { value: orange }, uShow: { value: 0 } },
  vertexShader: /* glsl */ `
    varying float vHeight;
    varying float vFacing;
    void main() {
      vHeight = uv.y;
      vec4 world = modelMatrix * vec4(position, 1.0);
      vec3 normal = normalize(mat3(modelMatrix) * normal);
      vFacing = abs(dot(normal, normalize(cameraPosition - world.xyz)));
      gl_Position = projectionMatrix * viewMatrix * world;
    }
  `,
  fragmentShader: /* glsl */ `
    varying float vHeight;
    varying float vFacing;
    uniform vec3 uLight;
    uniform float uShow;
    void main() {
      // No hard outline: the sides, seen edge-on, fade out
      float body = pow(vFacing, 2.6);
      // Strongest at the lens, thinning all the way up and gone before it reaches the orb,
      // so the orb stays the brightest thing there
      float light = 0.15 * pow(1.0 - vHeight, 1.6) * body * (1.0 - smoothstep(0.4, 0.85, vHeight));
      gl_FragColor = vec4(uLight * light * uShow, 1.0);
      #include <colorspace_fragment>
    }
  `,
})
const beamGeometry = new THREE.CylinderGeometry(
  ORB_RADIUS * 0.7,
  LENS_RADIUS * 0.8,
  BEAM_HEIGHT,
  32,
  1,
  true,
).translate(0, BEAM_HEIGHT / 2, 0)

/** Sparks of light rising from the lens to the orb. */
function createParticles() {
  const random = createRandom(7)
  const geometry = new THREE.BufferGeometry()
  const seeds = Array.from({ length: PARTICLES }, () => [random(), random(), random()]).flat()
  const origins = new Float32Array(PARTICLES * 3)
  geometry.setAttribute('position', new THREE.BufferAttribute(origins, 3))
  geometry.setAttribute('aSeed', new THREE.Float32BufferAttribute(seeds, 3))
  return geometry
}
const particleGeometry = createParticles()
const bufferHeight = { value: 1 }
const particleMaterial = createHoloMaterial({
  uniforms: { uLight: { value: orange }, uShow: { value: 0 }, uHeight: bufferHeight },
  vertexShader: /* glsl */ `
    attribute vec3 aSeed;
    uniform float uTime, uHeight;
    varying float vLight;
    void main() {
      // Each rises at its own pace, drifting round the beam's axis
      float t = fract(uTime * (0.16 + aSeed.x * 0.14) + aSeed.y);
      float angle = aSeed.z * 6.2832 + t * 1.6;
      float radius = mix(${glsl(LENS_RADIUS * 0.7)}, ${glsl(ORB_RADIUS * 0.45)}, t)
        * (0.35 + aSeed.x * 0.65);
      vec3 place = vec3(cos(angle) * radius, t * ${glsl(BEAM_HEIGHT)}, sin(angle) * radius);
      vLight = smoothstep(0.0, 0.15, t) * (1.0 - smoothstep(0.45, 0.8, t));
      vec4 view = modelViewMatrix * vec4(place, 1.0);
      gl_Position = projectionMatrix * view;
      gl_PointSize = 0.007 * uHeight * projectionMatrix[1][1] * 0.5 / -view.z;
    }
  `,
  fragmentShader: /* glsl */ `
    uniform vec3 uLight;
    uniform float uShow;
    varying float vLight;
    void main() {
      float r = length(gl_PointCoord - 0.5) * 2.0;
      float spark = pow(max(0.0, 1.0 - r), 2.0);
      gl_FragColor = vec4(uLight * spark * vLight * uShow * 0.45, 1.0);
      #include <colorspace_fragment>
    }
  `,
})

const { smoothstep, lerp } = THREE.MathUtils

/**
 * Vectoria's orb, floating above the desk projector when the project is run, on a narrow
 * column of its orange light. It faces the viewer, as the flat original does on the desktop.
 */
interface VectoriaOrbProps {
  /** Returns to the README when the orb is clicked; absent while it is not running. */
  onReturn?: () => void
}

export function VectoriaOrb({ onReturn }: VectoriaOrbProps) {
  const [hovered, setHovered] = useState(false)
  useCursor(Boolean(onReturn) && hovered)
  const root = useRef<THREE.Group>(null)
  const orb = useRef<THREE.Group>(null)
  const halo = useRef<THREE.MeshBasicMaterial>(null)
  const pool = useRef<THREE.MeshBasicMaterial>(null)

  useFrame(({ camera, gl }, delta) => {
    if (!root.current || !orb.current || !halo.current || !pool.current) return
    const beam = projectionLight.beam
    const show = projectionLight.orb
    root.current.visible = beam > 0 || show > 0
    if (!root.current.visible) return
    bufferHeight.value = gl.domElement.height
    beamMaterial.uniforms.uShow.value = beam
    particleMaterial.uniforms.uShow.value = beam
    pool.current.opacity = beam * 0.3

    orb.current.visible = show > 0
    material.uniforms.uPhase.value += delta * vectoriaOrb.phasePerSecond * motionScale
    material.uniforms.uShow.value = show
    orb.current.quaternion.copy(camera.quaternion)
    orb.current.scale.setScalar(lerp(0.4, 1, smoothstep(show, 0, 1)))
    // Floats, a few millimetres up and down
    orb.current.position.y =
      PLACE.y - LENS.y + Math.sin(timeUniform.value * 1.1) * 0.004 * motionScale
    orbPosition.copy(LENS).add(orb.current.position)
    halo.current.opacity = show * 0.32
  })

  const size = HALF * 2 * metresPerPixel
  return (
    <group ref={root} position={LENS} visible={false}>
      <mesh geometry={beamGeometry} material={beamMaterial} renderOrder={2} />
      <points
        geometry={particleGeometry}
        material={particleMaterial}
        frustumCulled={false}
        renderOrder={2}
      />
      {/* Glow on the desk around the projector */}
      <mesh rotation-x={-Math.PI / 2} position-y={-projector.lens + 0.002} renderOrder={2}>
        <planeGeometry args={[0.42, 0.42]} />
        <meshBasicMaterial
          ref={pool}
          map={glowTexture}
          color={orange}
          transparent
          opacity={0}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>
      <group ref={orb}>
        {/* Orange light in the air around it */}
        <mesh position-z={-0.01} renderOrder={3}>
          <planeGeometry args={[size * 2.6, size * 2.6]} />
          <meshBasicMaterial
            ref={halo}
            map={glowTexture}
            color={orange}
            transparent
            opacity={0}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </mesh>
        <mesh material={material} renderOrder={4}>
          <planeGeometry args={[size, size]} />
        </mesh>
        {/* Invisible target, the size of the orb's shell; only there while it runs */}
        {onReturn && (
          <mesh
            visible={false}
            onPointerOver={(event) => {
              event.stopPropagation()
              setHovered(true)
            }}
            onPointerOut={() => setHovered(false)}
            onClick={(event) => {
              event.stopPropagation()
              // Not while it is still forming
              if (projectionLight.orb < 0.9) return
              setHovered(false)
              onReturn()
            }}
          >
            <sphereGeometry args={[ORB_RADIUS * 1.1, 16, 12]} />
          </mesh>
        )}
      </group>
    </group>
  )
}
