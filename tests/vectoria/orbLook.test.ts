// The orb draws the four states of the original Windows Vectoria (vectoria_orb.py), value for
// value, switching at once; the web version's live inputs drive the original's own pulse.
// Run with: npm test
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { beforeEach, describe, test } from 'node:test'
import { vectoriaOrb } from '../../src/config/vectoriaOrb.ts'
import {
  advanceOrbActivity,
  DEFAULT_LIVE_EFFECTS,
  orbAppearance,
  pulseOrb,
  resetOrbActivity,
  setOrbActivity,
  setOrbLevel,
  shapeLevel,
  type OrbActivity,
  type OrbLive,
} from '../../src/lib/orbActivity.ts'

const { states } = vectoriaOrb
const STATES: OrbActivity[] = ['idle', 'listening', 'thinking', 'responding']

/** Runs `seconds` of frames at `fps`, returning a copy of the last live values. */
function run(seconds: number, motion = true, fps = 60): OrbLive {
  let live: Readonly<OrbLive> | undefined
  for (let i = 0; i < Math.round(seconds * fps); i++) live = advanceOrbActivity(1 / fps, motion)
  return { ...live! }
}

beforeEach(() => resetOrbActivity())

describe('the original orb, value for value (vectoria_orb.py)', () => {
  // From animate(): speed added every 30 ms tick; paintEvent(): pulse_rate, core_radius,
  // the core gradient choice, and each state's patches (colours, count, travel, patch_scale,
  // motion_speed and movement)
  const ORIGINAL = {
    idle: { speed: 0.045, pulseRate: 0.75, coreBase: 18.5, coreBreathe: 2.0, corePulse: 0, activeCore: false, travel: 5.0, patchScale: 1.0, motionSpeed: 0.52, pattern: 'drift', patches: [[255, 250, 225, 125], [255, 219, 160, 95]] },
    listening: { speed: 0.105, pulseRate: 1.65, coreBase: 18.0, coreBreathe: 0, corePulse: 5.0, activeCore: true, travel: 10.0, patchScale: 1.18, motionSpeed: 1.15, pattern: 'spread', patches: [[255, 255, 235, 200], [255, 237, 195, 165], [210, 241, 255, 115]] },
    thinking: { speed: 0.145, pulseRate: 1.15, coreBase: 19.0, coreBreathe: 0, corePulse: 3.8, activeCore: true, travel: 11.0, patchScale: 1.1, motionSpeed: 1.45, pattern: 'swirl', patches: [[255, 244, 211, 190], [255, 185, 92, 180], [255, 224, 172, 155], [255, 252, 228, 135]] },
    responding: { speed: 0.19, pulseRate: 2.15, coreBase: 18.0, coreBreathe: 0, corePulse: 6.0, activeCore: true, travel: 12.0, patchScale: 1.25, motionSpeed: 1.85, pattern: 'flow', patches: [[255, 255, 230, 225], [255, 205, 150, 205], [255, 166, 105, 180], [255, 228, 180, 170]] },
  }

  test('each state matches the original exactly (speaking is responding)', () => {
    for (const state of STATES) assert.deepEqual(states[state], ORIGINAL[state], state)
  })

  test("the phase advances at the original's rate: its speed per 30 ms tick", () => {
    const perSecond = (state: OrbActivity) => states[state].speed / vectoriaOrb.tickSeconds
    assert.equal(vectoriaOrb.tickSeconds, 0.03)
    assert.ok(Math.abs(perSecond('idle') - 1.5) < 1e-9)
    assert.ok(Math.abs(perSecond('listening') - 3.5) < 1e-9)
    assert.ok(Math.abs(perSecond('thinking') - 4.8333) < 1e-3)
    assert.ok(Math.abs(perSecond('responding') - 6.3333) < 1e-3)
    assert.equal(vectoriaOrb.breatheRate, 0.72)
  })

  test("the core gradients are the original's: idle's, and the active states' own", () => {
    assert.deepEqual(vectoriaOrb.core.stops, [
      [0, 255, 244, 207, 235],
      [0.25, 255, 203, 112, 235],
      [0.55, 255, 160, 48, 220],
      [0.82, 235, 119, 27, 155],
      [1, 255, 145, 36, 0],
    ])
    assert.deepEqual(vectoriaOrb.core.activeStops, [
      [0, 255, 255, 229, 255],
      [0.18, 255, 226, 151, 255],
      [0.48, 255, 173, 51, 245],
      [0.78, 229, 111, 20, 170],
      [1, 255, 145, 36, 0],
    ])
    assert.deepEqual([vectoriaOrb.core.offset, vectoriaOrb.core.spread], [[-5, 7], 1.8])
  })

  test('the glass shell is the same in every state, as in the original', () => {
    assert.deepEqual(vectoriaOrb.shell.stops, [
      [0, 255, 255, 255, 8],
      [0.48, 255, 225, 180, 10],
      [0.76, 255, 194, 112, 22],
      [0.91, 255, 218, 164, 48],
      [1, 255, 236, 203, 75],
    ])
    assert.deepEqual([vectoriaOrb.shell.radius, vectoriaOrb.shell.breathe, vectoriaOrb.shell.offset, vectoriaOrb.shell.spread], [34, 1, [-12, 15], 1.9])
    assert.deepEqual([vectoriaOrb.fluid.clip, vectoriaOrb.fluid.radius], [1.15, 10.5])
  })
})

describe('no pale wash', () => {
  const shader = readFileSync(new URL('../../src/components/scene/VectoriaOrb.tsx', import.meta.url), 'utf8')

  test('the colours come only from the original gradients and patches: no blending towards pale gold or white', () => {
    for (const removed of ['uBright', 'uRim', 'heart', 'mix(colour', 'colour = mix(']) assert.ok(!shader.includes(removed), `${removed} is gone`)
    assert.match(shader, /activeCore\(coreT\) : idleCore\(coreT\)/)
  })

  test('the spherical shading only ever darkens the core, weighted to where the core is', () => {
    assert.match(shader, /float shade = clamp\(0\.66 \+ 0\.6 \* lit, 0\.0, 1\.0\)/)
    assert.match(shader, /colour \*= mix\(1\.0, shade, coreMask\);/)
    // At the core's centre (facing the viewer) the light is full: the original colour exactly
    const light = [-0.45, 0.55, 0.7]
    const length = Math.hypot(...light)
    assert.ok(0.66 + 0.6 * (light[2] / length) >= 1)
    // ...and it still falls away towards the lower right: depth kept
    assert.ok(0.66 + 0.6 * 0 < 0.7)
  })

  test('the glass highlight is small and faint, in the offline warm gold, not white', () => {
    assert.match(shader, /pow\(max\(dot\(glassNormal, normalize\(vec3\(-0\.40, 0\.50, 0\.77\)\)\), 0\.0\), 60\.0\)/)
    assert.match(shader, /sheen \* 0\.28/)
    assert.ok(vectoriaOrb.core.activeStops.some(([, r, g, b]) => r === 255 && g === 226 && b === 151), 'its colour is an offline core stop')
  })

  test('the active core is cream only at its very centre, as in the original, and orange through its body', () => {
    const [, , body, edge] = vectoriaOrb.core.activeStops
    assert.deepEqual(body, [0.48, 255, 173, 51, 245])
    assert.deepEqual(edge, [0.78, 229, 111, 20, 170])
  })

  test('the orb does not grow and nothing changes around it with state: the original has neither', () => {
    assert.match(shader, /orb\.current\.scale\.setScalar\(lerp\(0\.4, 1, smoothstep\(show, 0, 1\)\)\)/)
    for (const state of STATES) {
      setOrbActivity(state)
      assert.deepEqual(orbAppearance(0, vectoriaOrb), { opacity: vectoriaOrb.opacity }, state)
    }
  })
  test('hover draws nothing around the orb (the pointer becomes a hand)', () => {
    assert.deepEqual(orbAppearance(1, vectoriaOrb), { opacity: 1 })
    assert.match(shader, /useCursor\(interactive && hovered\)/)
  })
})

describe("listening: the visitor's voice drives the original's pulse", () => {
  test('room noise gives nothing; ordinary speech reaches the pulse\'s full range', () => {
    assert.equal(shapeLevel(0.02), 0)
    assert.ok(shapeLevel(0.2) >= 0.4)
    assert.ok(shapeLevel(0.5) >= 0.68)
    assert.equal(shapeLevel(1), 1)
  })

  test('while the visitor speaks the voice stands in for the pulse; in silence the original pulse returns', () => {
    setOrbActivity('listening')
    setOrbLevel(0.5)
    const speaking = run(0.8) // the hand-over eases in at DEFAULT_LIVE_EFFECTS.mixRate
    assert.ok(speaking.mix > 0.95, `voice drives the pulse: mix ${speaking.mix}`)
    assert.ok(Math.abs(speaking.drive - speaking.level) < 1e-9)
    assert.ok(speaking.drive > 0.6)
    setOrbLevel(0)
    const silent = run(3)
    assert.ok(silent.mix < 0.05, `silence: the original pulse, mix ${silent.mix}`)
  })

  test('rises quickly to a louder voice and falls back slowly, at any frame rate', () => {
    setOrbActivity('listening')
    setOrbLevel(1)
    assert.ok(run(0.15).level > 0.8)
    setOrbLevel(0)
    assert.ok(run(0.15).level > 0.5)
    resetOrbActivity()
    setOrbActivity('listening')
    setOrbLevel(0.6)
    const slow = run(0.3, true, 30).level
    resetOrbActivity()
    setOrbActivity('listening')
    setOrbLevel(0.6)
    assert.ok(Math.abs(run(0.3, true, 120).level - slow) < 1e-6)
  })

  test('only while listening', () => {
    setOrbLevel(1)
    for (const state of ['idle', 'thinking', 'responding'] as const) {
      resetOrbActivity()
      setOrbLevel(1)
      setOrbActivity(state)
      const live = run(1)
      assert.equal(live.level, 0, state)
    }
  })
})

describe("responding: the spoken words drive the original's pulse, smoothly", () => {
  test('a word swells the pulse gently and lets it ease away: no pop', () => {
    setOrbActivity('responding')
    run(0.2)
    pulseOrb()
    const firstFrame = run(1 / 60)
    assert.ok(firstFrame.pulse > 0 && firstFrame.pulse < 0.12, `a gentle start: ${firstFrame.pulse}`)
    let peak = 0
    let previous = firstFrame.pulse
    for (let i = 0; i < 90; i++) {
      const now = run(1 / 60).pulse
      assert.ok(Math.abs(now - previous) < 0.06, 'never a jump between frames')
      previous = now
      peak = Math.max(peak, now)
    }
    assert.ok(peak > 0.3 && peak < 0.6, `a visible swell: ${peak}`)
    assert.ok(previous < peak, 'easing away')
  })

  test('words close together combine into one smooth swell, capped', () => {
    setOrbActivity('responding')
    let previous = 0
    let highest = 0
    for (let word = 0; word < 12; word++) {
      pulseOrb()
      pulseOrb() // two boundary events in the same frame
      for (let i = 0; i < 9; i++) {
        // a word every 0.15 s
        const now = run(1 / 60).pulse
        assert.ok(Math.abs(now - previous) < 0.08, `smooth at word ${word}`)
        previous = now
        highest = Math.max(highest, now)
      }
    }
    assert.ok(highest <= 1)
    assert.ok(highest > 0.6, `sustained speech swells further: ${highest}`)
  })

  test("the original speaking rhythm stays beneath the words; without words it runs alone", () => {
    setOrbActivity('responding')
    for (let i = 0; i < 10; i++) {
      pulseOrb()
      run(0.3)
    }
    const speaking = run(0.1)
    assert.ok(Math.abs(speaking.mix - DEFAULT_LIVE_EFFECTS.wordMix) < 0.05, `words drive ${speaking.mix}`)
    assert.ok(speaking.mix < 1, 'the original rhythm is never fully replaced')
    assert.ok(run(DEFAULT_LIVE_EFFECTS.wordsTimeout + 1).mix < 0.05, 'no words: the original pulse')
    resetOrbActivity()
    setOrbActivity('responding')
    assert.ok(run(3).mix < 1e-9, 'a voice with no word timing: the original pulse throughout')
  })

  test('a word outside responding does nothing, and is not kept for later', () => {
    pulseOrb()
    assert.equal(run(1 / 60).pulse, 0)
    setOrbActivity('responding')
    assert.equal(run(1 / 60).pulse, 0)
  })
})

describe('thinking and idle', () => {
  test('have no live input: exactly the original', () => {
    for (const state of ['idle', 'thinking'] as const) {
      setOrbActivity(state)
      setOrbLevel(1)
      pulseOrb()
      const live = run(1)
      assert.deepEqual([live.drive, live.mix], [0, 0], state)
    }
  })
})

describe('with reduced motion', () => {
  test('no live inputs: each state is the original, standing still', () => {
    setOrbActivity('listening')
    setOrbLevel(1)
    assert.deepEqual(run(1, false), { level: 0, pulse: 0, drive: 0, mix: 0 })
    setOrbActivity('responding')
    pulseOrb()
    assert.deepEqual(run(1, false), { level: 0, pulse: 0, drive: 0, mix: 0 })
  })

  test('the four states still differ in their still look: core gradient, size and patches', () => {
    const still = (state: OrbActivity) => {
      const s = states[state]
      return JSON.stringify([s.activeCore, s.coreBase + s.coreBreathe / 2 + s.corePulse / 2, s.patches, s.pattern])
    }
    assert.equal(new Set(STATES.map(still)).size, 4)
    assert.ok(states.listening.patches.some(([red, , blue]) => blue > red), 'listening keeps its cool patch')
  })
})

describe('the projection beam', () => {
  const source = readFileSync(new URL('../../src/components/scene/VectoriaOrb.tsx', import.meta.url), 'utf8')
  const projection = readFileSync(new URL('../../src/config/projection.ts', import.meta.url), 'utf8')
  const hex = (name: string) => {
    const match = projection.match(new RegExp(`${name}: '#([0-9a-f]{6})'`))
    assert.ok(match, name)
    return [0, 2, 4].map((i) => parseInt(match[1].slice(i, i + 2), 16))
  }
  const luminance = ([r, g, b]: number[]) => 0.2126 * r + 0.7152 * g + 0.0722 * b

  test('is a soft warm gold, lighter in tone than the orb, not white', () => {
    const orb = hex('light')
    const beam = hex('beam')
    assert.ok(luminance(beam) > luminance(orb) * 1.15, 'lighter')
    assert.ok(beam[0] === 255 && beam[1] > beam[2] && beam[2] < 140, 'still a warm amber gold, not white')
    assert.match(source, /uLight: \{ value: beamGold \}/)
  })

  test('is brightest just below the orb, fading into it and softly towards the lens', () => {
    const base = 0.1 / (0.1 + 34 * 0.0022 * 0.6) // where the orb's bottom meets the beam
    const smooth = (a: number, b: number, x: number) => {
      const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
      return t * t * (3 - 2 * t)
    }
    const light = (h: number) => (0.55 + 0.45 * smooth(0, base, h)) * (1 - smooth(base - 0.06, base + 0.12, h))
    assert.ok(light(base - 0.05) > light(0.1) && light(base - 0.05) > light(base + 0.08), 'brightest just below the orb')
    assert.ok(Math.abs(light(0) - 0.55) < 1e-9, 'gently dimmer at the lens, never gone')
    assert.equal(light(base + 0.12), 0, 'gone a little way into the orb: no wash over its amber')
    assert.match(source, /float rise = mix\(0\.55, 1\.0,/)
    assert.match(source, /float body = pow\(vFacing, 3\.2\);/)
  })

  test("keeps its geometry; the sparks keep the orb's orange", () => {
    assert.match(source, /new THREE\.CylinderGeometry\(\s+ORB_RADIUS \* 0\.7,\s+LENS_RADIUS \* 0\.8,\s+BEAM_HEIGHT,/)
    assert.match(source, /uniforms: \{ uLight: \{ value: orange \}, uShow: \{ value: 0 \}, uHeight: bufferHeight \}/)
  })
})

describe('brightness: the orb, then the beam beneath it', () => {
  const source = readFileSync(new URL('../../src/components/scene/VectoriaOrb.tsx', import.meta.url), 'utf8')
  const constant = (name: string) => {
    const match = source.match(new RegExp(`const ${name} = ([0-9.]+)`))
    assert.ok(match, name)
    return Number(match[1])
  }

  test('the orb is fully opaque: its amber at full strength, same colours', () => {
    assert.equal(vectoriaOrb.opacity, 1)
    for (const removed of ['uBright', 'heart', 'colour = mix(']) assert.ok(!source.includes(removed))
  })

  test('the beam and its sparks are soft; nothing else lights the scene', () => {
    assert.deepEqual([constant('BEAM_STRENGTH'), constant('SPARK_STRENGTH')], [0.08, 0.35])
    assert.ok(!/HALO_STRENGTH|DESK_GLOW/.test(source))
  })
})

describe("the core's luminous intensity", () => {
  const source = readFileSync(new URL('../../src/components/scene/VectoriaOrb.tsx', import.meta.url), 'utf8')
  /** The shader's lift, for a linear colour inside the core. */
  const lift = (colour: number[], gain = 1.2) => {
    const headroom = 1 / Math.max(...colour, 0.0001)
    const factor = Math.min(gain, headroom)
    return colour.map((channel) => channel * factor)
  }

  test('is lifted 1.2x in its own hue, capped at full brightness, weighted to the core', () => {
    assert.match(source, /const CORE_INTENSITY = 1\.2/)
    assert.match(source, /colour \*= mix\(1\.0, min\(\$\{glsl\(CORE_INTENSITY\)\}, headroom\), coreMask\);/)
  })

  test('never changes the hue (no yellowing, no paling) and never clips', () => {
    const shaded = [0.62, 0.22, 0.02] // a shaded amber, linear
    const lifted = lift(shaded)
    assert.ok(Math.abs(lifted[0] / lifted[1] - shaded[0] / shaded[1]) < 1e-9, 'same hue')
    assert.ok(Math.abs(lifted[0] - shaded[0] * 1.2) < 1e-9, 'brighter by the full gain')
    const full = [1, 0.35, 0.03] // already at full red: unchanged
    assert.deepEqual(lift(full), full)
    const nearFull = [0.95, 0.33, 0.03]
    assert.ok(Math.max(...lift(nearFull)) <= 1 + 1e-12, 'capped at full')
  })

  test('keeps the spherical depth: the lower right stays darker than the lit side', () => {
    const lit = lift([1, 0.35, 0.03])[0]
    const lowerRight = lift([0.66 * 0.82, 0.66 * 0.82 * 0.35, 0.66 * 0.82 * 0.03])[0]
    assert.ok(lowerRight < 0.75 * lit, `depth kept: ${lowerRight.toFixed(2)} vs ${lit}`)
  })

  test('the beam keeps its soft gold, gradient and fade towards the projector', () => {
    assert.match(source, /const BEAM_STRENGTH = 0\.08/)
    assert.match(source, /float body = pow\(vFacing, 3\.2\);/)
    assert.match(source, /float rise = mix\(0\.55, 1\.0,/)
    assert.match(readFileSync(new URL('../../src/config/projection.ts', import.meta.url), 'utf8'), /beam: '#ffca80'/)
  })
})

describe('nothing around the orb: no halo, no rings, no light spill', () => {
  const source = readFileSync(new URL('../../src/components/scene/VectoriaOrb.tsx', import.meta.url), 'utf8')
  const jsx = source.slice(source.search(/return \(\s*<group ref=\{root\}/)) // any line endings

  test('the halo and the desk glow layers are gone', () => {
    assert.ok(!source.includes('glowTexture'), 'no glow image is drawn')
    assert.ok(!/ref=\{halo\}|ref=\{pool\}/.test(source))
    assert.ok(!/meshBasicMaterial/.test(jsx), 'no glow sprite around the orb or on the desk')
  })

  test('only the beam, its sparks, the orb itself and its invisible click target remain', () => {
    const meshes = jsx.match(/<mesh\b|<points\b/g) ?? []
    assert.equal(meshes.length, 4)
    assert.match(jsx, /<mesh geometry=\{beamGeometry\} material=\{beamMaterial\}/)
    assert.match(jsx, /<mesh material=\{material\} renderOrder=\{4\}>/)
    assert.match(jsx, /<mesh\s+visible=\{false\}/)
  })

  test("the core keeps its brightness and shading, and the room's own lights are untouched", () => {
    assert.match(source, /const CORE_INTENSITY = 1\.2/)
    assert.match(source, /float shade = clamp\(0\.66 \+ 0\.6 \* lit, 0\.0, 1\.0\)/)
    const lighting = readFileSync(new URL('../../src/components/scene/Lighting.tsx', import.meta.url), 'utf8')
    assert.doesNotMatch(lighting, /projectionLight|orb/i)
  })
})
