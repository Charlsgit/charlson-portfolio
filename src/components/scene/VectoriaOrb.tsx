import { Html, useCursor } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useRef, useState, useSyncExternalStore } from 'react'
import * as THREE from 'three'
import { projector } from '../../config/projector'
import { vectoriaOrb, type OrbState, type PatchPattern } from '../../config/vectoriaOrb'
import { orbPosition } from '../../experience/stage'
import { projectionLooks } from '../../config/projection'
import { createHoloMaterial, timeUniform } from '../../lib/materials'
import { motionScale } from '../../lib/motion'
import {
  advanceOrbActivity,
  getOrbActivity,
  isOrbFormed,
  ORB_FORMED,
  orbAppearance,
  type OrbActivity,
  setOrbFormed,
  subscribeOrbFormed,
} from '../../lib/orbActivity'
import { projectionLight } from '../../lib/projectionLight'
import { createRandom } from '../../lib/random'
import {
  getOrbHint,
  ORB_HINT_GAP,
  ORB_HINT_HALF_HEIGHT,
  setOrbScreen,
  subscribeOrbHint,
} from '../../lib/vectoriaInteraction'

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
/** The hint hangs from the top of the orb's glass, ORB_HINT_GAP pixels above it (see the CSS). */
const HINT_ANCHOR = ORB_RADIUS
/** Scratch vectors for projecting the orb onto the screen, for the console beside it. */
const onScreen = new THREE.Vector3()
const hintOnScreen = new THREE.Vector3()
const cameraUp = new THREE.Vector3()
const edgeOnScreen = new THREE.Vector3()
const cameraRight = new THREE.Vector3()
orbPosition.copy(PLACE)
/** Height of the compact beam, from the lens into the bottom of the orb. */
const BEAM_HEIGHT = hover + ORB_RADIUS * 0.6
const PARTICLES = 16

const glsl = (n: number) => n.toFixed(4)
const orange = new THREE.Color(projectionLooks.vectoria.light)
/** The beam's own lighter, warmer gold (the sparks and desk glow keep the orb's orange). */
const beamGold = new THREE.Color(projectionLooks.vectoria.beam)
/** Where the beam meets the bottom of the orb, as a share of the beam's height. */
const ORB_BASE = hover / BEAM_HEIGHT
/*
 * Around the orb, only the projection beam and its sparks: no halo, no glow on the desk, no
 * light cast on the surroundings. The orb's own drawing (its glass, core and shading) is the
 * only light at the orb itself.
 */
/**
 * The core's luminous intensity: its colour is lifted by up to this much in its own hue, never
 * beyond full brightness in any channel (so it can't turn yellow or pale). Shading still
 * darkens the lower right and the rim relative to the lit side.
 */
const CORE_INTENSITY = 1.2
/** The beam at its brightest, just below the orb: clearly visible, softer than the orb. */
const BEAM_STRENGTH = 0.08
const SPARK_STRENGTH = 0.35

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

/** The patch movement of each state, as the shader numbers them (paintEvent's branches). */
const PATTERNS: Record<PatchPattern, number> = { drift: 0, spread: 1, swirl: 2, flow: 3 }

/**
 * The original's paintEvent, for whichever state is shown: the shell; the core, its radius and
 * gradient set by the state; and the state's patches of light, each moving as the original
 * moves them. `uDrive` and `uMix` let the web version's live inputs (the visitor's voice, the
 * spoken words) stand in for the original's pulse; at `uMix` 0 it is the original's own.
 */
const material = new THREE.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  uniforms: {
    uPhase: { value: 0 },
    uShow: { value: 0 },
    uOpacity: { value: vectoriaOrb.opacity },
    uPulseRate: { value: vectoriaOrb.states.idle.pulseRate },
    uCoreBase: { value: vectoriaOrb.states.idle.coreBase },
    uCoreBreathe: { value: vectoriaOrb.states.idle.coreBreathe },
    uCorePulse: { value: vectoriaOrb.states.idle.corePulse },
    uActive: { value: 0 },
    uPatch: { value: Array.from({ length: fluid.maxPatches }, () => new THREE.Vector4()) },
    uCount: { value: 0 },
    uTravel: { value: 0 },
    uPatchScale: { value: 1 },
    uMotion: { value: 0 },
    uPattern: { value: 0 },
    uDrive: { value: 0 },
    uMix: { value: 0 },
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
    uniform float uPhase, uShow, uOpacity;
    uniform float uPulseRate, uCoreBase, uCoreBreathe, uCorePulse, uActive;
    uniform vec4 uPatch[${fluid.maxPatches}];
    uniform float uCount, uTravel, uPatchScale, uMotion, uPattern;
    uniform float uDrive, uMix;

    ${gradient('shellColour', shell.stops)}
    ${gradient('idleCore', core.stops)}
    ${gradient('activeCore', core.activeStops)}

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
      // The original's pulse, or the live input standing in for it
      float pulse = mix((sin(uPhase * uPulseRate) + 1.0) / 2.0, uDrive, uMix);
      float breathe = (sin(uPhase * ${glsl(vectoriaOrb.breatheRate)}) + 1.0) / 2.0;
      float coreRadius = uCoreBase + breathe * uCoreBreathe + pulse * uCorePulse;
      float shellRadius = ${glsl(shell.radius)} + breathe * ${glsl(shell.breathe)};
      vec4 paint = vec4(0.0);

      // Glass shell, the same in every state
      vec4 glass = shellColour(
        length(p - ${vec2(shell.offset)}) / (shellRadius * ${glsl(shell.spread)}));
      glass.a *= disc(p, shellRadius);
      paint = over(paint, glass);

      // Core: idle's translucent gradient, or the brighter one of every other state
      float coreReach = coreRadius * ${glsl(core.spread)};
      float coreT = length(p - ${vec2(core.offset)}) / coreReach;
      vec4 glow = uActive > 0.5 ? activeCore(coreT) : idleCore(coreT);
      glow.a *= disc(p, coreReach);
      paint = over(paint, glow);
      // Where the core is (its own opacity), for its spherical shading below
      float coreMask = glow.a;

      // The state's patches of light, clipped to the core
      float inside = disc(p, coreRadius * ${glsl(fluid.clip)});
      for (int i = 0; i < ${fluid.maxPatches}; i++) {
        float fi = float(i);
        if (fi >= uCount) break;
        float angle = uPhase * uMotion + fi * (6.28318530718 / uCount);
        vec2 centre;
        if (uPattern < 0.5) {
          // Idle: a slow drift
          centre = vec2(sin(angle * 0.8 + fi) * uTravel, -cos(angle * 0.7 + fi * 1.4) * uTravel * 0.7);
        } else if (uPattern < 1.5) {
          // Listening: spreading with the pulse
          float spread = 0.45 + pulse * 0.75;
          centre = vec2(sin(angle + fi) * uTravel * spread, -cos(angle * 0.8 + fi) * uTravel * spread);
        } else if (uPattern < 2.5) {
          // Thinking: a directional swirl
          centre = vec2(cos(angle) * uTravel, -sin(angle * 1.35) * uTravel * 0.78);
        } else {
          // Speaking: a faster, irregular flow
          centre = vec2(sin(angle * 0.92 + fi) * uTravel, -cos(angle * 1.18 + fi * 1.3) * uTravel * 0.82);
        }
        float radius = (${glsl(fluid.radius)} + pulse * 3.0 + mod(fi, 2.0) * 1.5) * uPatchScale;
        vec4 tint = uPatch[i];
        float alpha = min(1.0, tint.a * (0.72 + pulse * 0.28));
        float t = length(p - centre - vec2(-0.25, 0.3) * radius) / (radius * 1.5);
        float fade = t < 0.42 ? mix(1.0, 0.62, t / 0.42) : mix(0.62, 0.0, (t - 0.42) / 0.58);
        paint = over(paint, vec4(tint.rgb, alpha * clamp(fade, 0.0, 1.0) * disc(p - centre, radius) * inside));
      }

      // A small, soft highlight where the curved glass would catch light from the upper left,
      // in the active core's own warm gold, away from the core's bright centre
      float onGlass = dot(p, p) / (shellRadius * shellRadius);
      if (onGlass < 1.0) {
        vec3 glassNormal = vec3(p / shellRadius, sqrt(1.0 - onGlass));
        float sheen = pow(max(dot(glassNormal, normalize(vec3(-0.40, 0.50, 0.77))), 0.0), 60.0);
        paint = over(paint, vec4(${[255, 226, 151].map((c) => glsl(c / 255)).join(', ')}, sheen * 0.28));
      }

      float alpha = paint.a * uShow * uOpacity;
      if (alpha < 0.002) discard;
      // The original paints in sRGB; the renderer expects linear colour
      vec3 colour = pow(paint.rgb / max(paint.a, 0.0001), vec3(2.2));
      // Spherical shading of the core: as a ball lit from the upper left, its centre and upper
      // left keep the original colours exactly, and it falls away into deeper amber towards
      // its lower right and its rim, which also sets it apart from the glass. Only ever darker
      // than drawn: no colour is paled.
      float across = min(dot(p, p) / (coreReach * coreReach), 1.0);
      vec3 coreNormal = vec3(p / coreReach, sqrt(1.0 - across));
      float lit = max(dot(coreNormal, normalize(vec3(-0.45, 0.55, 0.70))), 0.0);
      float shade = clamp(0.66 + 0.6 * lit, 0.0, 1.0) * mix(1.0, 0.82, smoothstep(0.55, 1.0, sqrt(across)));
      colour *= mix(1.0, shade, coreMask);
      // The core's luminous intensity: brighter in exactly its own hue (every channel scaled
      // alike), capped where its brightest channel is full, so nothing turns yellow or pale
      float headroom = 1.0 / max(max(colour.r, colour.g), max(colour.b, 0.0001));
      colour *= mix(1.0, min(${glsl(CORE_INTENSITY)}, headroom), coreMask);
      gl_FragColor = vec4(colour, alpha);
      #include <colorspace_fragment>
    }
  `,
})

/** Sets the shader to a state's values (only when the state changes). */
function applyState(state: OrbState) {
  const u = material.uniforms
  u.uPulseRate.value = state.pulseRate
  u.uCoreBase.value = state.coreBase
  u.uCoreBreathe.value = state.coreBreathe
  u.uCorePulse.value = state.corePulse
  u.uActive.value = state.activeCore ? 1 : 0
  const patches = u.uPatch.value as THREE.Vector4[]
  patches.forEach((patch, i) => {
    const colour = state.patches[i]
    if (colour) patch.set(colour[0] / 255, colour[1] / 255, colour[2] / 255, colour[3] / 255)
    else patch.set(0, 0, 0, 0)
  })
  u.uCount.value = state.patches.length
  u.uTravel.value = state.travel
  u.uPatchScale.value = state.patchScale
  u.uMotion.value = state.motionSpeed
  u.uPattern.value = PATTERNS[state.pattern]
}
applyState(vectoriaOrb.states.idle)

/**
 * Soft column of light from the lens up to the orb, brightest where it faces the viewer and
 * just below the orb, which it lights from beneath.
 */
const beamMaterial = createHoloMaterial({
  side: THREE.DoubleSide,
  uniforms: { uLight: { value: beamGold }, uShow: { value: 0 } },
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
      float body = pow(vFacing, 3.2);
      // A soft, even column: a little brighter just below the orb, which it lights from beneath,
      // gently dimmer down to the lens (to 55%, never gone), fading out a little way into the
      // orb, so it supports the sphere without competing with it or washing over its amber
      float rise = mix(0.55, 1.0, smoothstep(0.0, ${glsl(ORB_BASE)}, vHeight));
      float intoOrb = 1.0 - smoothstep(${glsl(ORB_BASE - 0.06)}, ${glsl(ORB_BASE + 0.12)}, vHeight);
      float light = ${glsl(BEAM_STRENGTH)} * rise * body * intoOrb;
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
      gl_FragColor = vec4(uLight * spark * vLight * uShow * ${glsl(SPARK_STRENGTH)}, 1.0);
      #include <colorspace_fragment>
    }
  `,
})

const { smoothstep, lerp } = THREE.MathUtils

/**
 * Vectoria's orb, floating above the desk projector when the project is run, on a narrow
 * column of its orange light. It faces the viewer, as the flat original does on the desktop.
 * While it runs it is Vectoria's main control: clicking it starts the interaction (see
 * VectoriaConsole), and the console's hint shows above it while it is idle.
 */
interface VectoriaOrbProps {
  /** Called when the formed orb is clicked; absent while it is not running. */
  onActivate?: () => void
}

export function VectoriaOrb({ onActivate }: VectoriaOrbProps) {
  const [hovered, setHovered] = useState(false)
  const interactive = Boolean(onActivate)
  useCursor(interactive && hovered)
  // Re-renders only when these change, never per frame
  const formed = useSyncExternalStore(subscribeOrbFormed, isOrbFormed)
  const hint = useSyncExternalStore(subscribeOrbHint, getOrbHint)
  /** 0 to 1: how far into its hover look the orb is. */
  const hover = useRef(0)
  /** The state the shader is set to. */
  const shown = useRef<OrbActivity>('idle')
  const root = useRef<THREE.Group>(null)
  const orb = useRef<THREE.Group>(null)

  useFrame(({ camera, gl, size }, delta) => {
    if (!root.current || !orb.current) return
    const beam = projectionLight.beam
    const show = projectionLight.orb
    root.current.visible = beam > 0 || show > 0
    // Whether the console may show: only while running, once formed. Listeners hear changes only.
    setOrbFormed(interactive && show >= ORB_FORMED)
    if (!root.current.visible) {
      setOrbScreen(null)
      return
    }
    // Where it rests on screen (not its few millimetres of floating), for the console beside
    // it; listeners hear only real moves, in practice when the window is resized
    cameraRight.setFromMatrixColumn(camera.matrixWorld, 0)
    cameraUp.setFromMatrixColumn(camera.matrixWorld, 1)
    onScreen.copy(PLACE).project(camera)
    edgeOnScreen.copy(PLACE).addScaledVector(cameraRight, ORB_RADIUS).project(camera)
    hintOnScreen.copy(PLACE).addScaledVector(cameraUp, HINT_ANCHOR).project(camera)
    const screenX = size.left + ((onScreen.x + 1) / 2) * size.width
    setOrbScreen({
      x: screenX,
      y: size.top + ((1 - onScreen.y) / 2) * size.height,
      radius: Math.abs(size.left + ((edgeOnScreen.x + 1) / 2) * size.width - screenX),
      // The middle of the hint: its bottom is ORB_HINT_GAP above the glass, and it is at most
      // twice ORB_HINT_HALF_HEIGHT tall
      hintY: size.top + ((1 - hintOnScreen.y) / 2) * size.height - ORB_HINT_GAP - ORB_HINT_HALF_HEIGHT,
    })
    bufferHeight.value = gl.domElement.height
    // What Vectoria is doing, drawn as the original draws it; it switches at once, as the
    // original does. With motion allowed, the voice and the spoken words drive its pulse.
    const activity = getOrbActivity()
    const state = vectoriaOrb.states[activity]
    if (activity !== shown.current) {
      shown.current = activity
      applyState(state)
    }
    const live = advanceOrbActivity(delta, motionScale > 0)
    beamMaterial.uniforms.uShow.value = beam
    particleMaterial.uniforms.uShow.value = beam

    orb.current.visible = show > 0
    // The original's phase: the state's speed per 30 ms tick, carrying on across states
    material.uniforms.uPhase.value += (delta / vectoriaOrb.tickSeconds) * state.speed * motionScale
    material.uniforms.uDrive.value = live.drive
    material.uniforms.uMix.value = live.mix
    material.uniforms.uShow.value = show
    // The orb's opacity; it does not change with state (the original has no state glow)
    const pointing = interactive && hovered ? 1 : 0
    hover.current += (pointing - hover.current) * (1 - Math.exp(-delta * vectoriaOrb.hoverEasing))
    const lit = orbAppearance(hover.current, vectoriaOrb)
    material.uniforms.uOpacity.value = lit.opacity
    orb.current.quaternion.copy(camera.quaternion)
    orb.current.scale.setScalar(lerp(0.4, 1, smoothstep(show, 0, 1)))
    // Floats, a few millimetres up and down
    orb.current.position.y =
      PLACE.y - LENS.y + Math.sin(timeUniform.value * 1.1) * 0.004 * motionScale
    orbPosition.copy(LENS).add(orb.current.position)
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
      <group ref={orb}>
        {/* The orb itself: its glass, core and shading; nothing drawn around it */}
        <mesh material={material} renderOrder={4}>
          <planeGeometry args={[size, size]} />
        </mesh>
        {/* The invitation, above the formed, idle orb. Below the stage's veil (z-index 2), like
            the console, so a cut always covers it. */}
        {interactive && formed && hint && (
          <Html position={[0, HINT_ANCHOR, 0]} zIndexRange={[1, 0]} pointerEvents="none">
            <p className="vectoria-orb-hint">{hint}</p>
          </Html>
        )}
        {/* Invisible target, the size of the orb's shell; only there while it runs */}
        {onActivate && (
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
              onActivate()
            }}
          >
            <sphereGeometry args={[ORB_RADIUS * 1.1, 16, 12]} />
          </mesh>
        )}
      </group>
    </group>
  )
}
