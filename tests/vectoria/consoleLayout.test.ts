// Where the console sits: on the right of the window, clear of the orb and its hint, where there
// is room, at the bottom otherwise; and the
// console's controls: no Voice & privacy section, one short voice disclosure. Run with: npm test
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, test } from 'node:test'
import {
  BESIDE,
  CAPTIONS_DISCLOSURE,
  consoleLayout,
  VOICE_DISCLOSURE,
  voiceDisclosure,
  type ConsoleLayout,
} from '../../src/components/vectoria/consoleState.ts'
import { getOrbScreen, setOrbScreen, subscribeOrbScreen } from '../../src/lib/vectoriaInteraction.ts'

const beside = (layout: ConsoleLayout) => {
  assert.equal(layout.mode, 'beside')
  return layout as Extract<ConsoleLayout, { mode: 'beside' }>
}

// The orb and its hint as the orb view projects them (camera and projector geometry), per window
const ORB_1135x525 = { x: 601, y: 256, radius: 31, hintY: 213 }
const ORB_1322x576 = { x: 698, y: 281, radius: 34, hintY: 233 }
const ORB_1920x1080 = { x: 1029, y: 528, radius: 63, hintY: 437 }
const ORB_1024x768 = { x: 557, y: 376, radius: 41, hintY: 317 }
const ORB_800x360 = { x: 423, y: 176, radius: 21, hintY: 146 }

type Box = { left: number; right: number; top: number; bottom: number }
const intersects = (a: Box, b: Box) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
const boxes = (orb: typeof ORB_1135x525, layout: Extract<ConsoleLayout, { mode: 'beside' }>) => ({
  console: { left: layout.left, right: layout.left + layout.width, top: layout.top, bottom: layout.top + layout.maxHeight },
  hint: { left: orb.x - 145, right: orb.x + 145, top: orb.hintY - 15, bottom: orb.hintY + 15 },
  orb: { left: orb.x - orb.radius, right: orb.x + orb.radius, top: orb.y - orb.radius, bottom: orb.y + orb.radius },
})

describe('console placement', () => {
  test('a large desktop: anchored right, from 43% down, half the height at most', () => {
    const layout = beside(consoleLayout(ORB_1920x1080, { width: 1920, height: 1080 }))
    assert.deepEqual(layout, { mode: 'beside', left: 1920 - 48 - 440, top: Math.round(1080 * 0.43), width: 440, maxHeight: 540 })
  })

  test('it never overlaps the orb or its hint, and stays in the window', () => {
    for (const [orb, viewport] of [
      [ORB_1135x525, { width: 1135, height: 525 }],
      [ORB_1322x576, { width: 1322, height: 576 }],
      [ORB_1920x1080, { width: 1920, height: 1080 }],
      [ORB_1024x768, { width: 1024, height: 768 }],
    ] as const) {
      const layout = beside(consoleLayout(orb, viewport))
      const box = boxes(orb, layout)
      assert.equal(intersects(box.console, box.hint), false, `${viewport.width}x${viewport.height}: hint`)
      assert.equal(intersects(box.console, box.orb), false, `${viewport.width}x${viewport.height}: orb`)
      assert.ok(box.console.right <= viewport.width - BESIDE.minRight)
      assert.ok(box.console.bottom <= viewport.height - BESIDE.margin)
    }
  })

  test('where it would reach under the hint (1135x525, 1322x576), it moves down below it', () => {
    for (const [orb, viewport] of [
      [ORB_1135x525, { width: 1135, height: 525 }],
      [ORB_1322x576, { width: 1322, height: 576 }],
    ] as const) {
      const layout = beside(consoleLayout(orb, viewport))
      assert.ok(layout.top > viewport.height * BESIDE.topShare, 'lower than 43vh')
      assert.equal(layout.top, Math.round(orb.hintY + BESIDE.hintHalfHeight + BESIDE.gap))
    }
  })

  test('rather than cover the orb, it narrows; without room it goes to the bottom', () => {
    const close = { x: 1300, y: 400, radius: 40, hintY: 345 }
    const narrowed = consoleLayout(close, { width: 1700, height: 900 })
    assert.equal(narrowed.mode, 'beside')
    if (narrowed.mode === 'beside') assert.ok(narrowed.left >= close.x + close.radius + BESIDE.gap)
    assert.deepEqual(consoleLayout({ ...close, x: 1500 }, { width: 1700, height: 900 }), { mode: 'below' })
  })

  test('narrow and short screens keep the bottom layout', () => {
    assert.deepEqual(consoleLayout(ORB_800x360, { width: 800, height: 360 }), { mode: 'below' }) // short landscape
    assert.deepEqual(consoleLayout({ x: 300, y: 400, radius: 30, hintY: 350 }, { width: 640, height: 900 }), { mode: 'below' }) // phone
    assert.deepEqual(consoleLayout(null, { width: 1920, height: 1080 }), { mode: 'below' }) // orb not reported yet
  })
})

describe('the orb on screen', () => {
  test('listeners hear real moves only', () => {
    let heard = 0
    const unsubscribe = subscribeOrbScreen(() => heard++)
    setOrbScreen({ x: 100, y: 100, radius: 20, hintY: 70 })
    setOrbScreen({ x: 100.4, y: 100.2, radius: 20.1, hintY: 70.3 }) // floating, not moving
    setOrbScreen({ x: 140, y: 100, radius: 20, hintY: 70 }) // the window was resized
    assert.deepEqual(getOrbScreen(), { x: 140, y: 100, radius: 20, hintY: 70 })
    setOrbScreen(null)
    setOrbScreen(null)
    unsubscribe()
    assert.equal(heard, 3)
  })
})

describe('console controls', () => {
  const source = readFileSync(new URL('../../src/components/vectoria/VectoriaConsole.tsx', import.meta.url), 'utf8')

  test('the old Voice & privacy section stays gone: no expandable section, no heading', () => {
    assert.doesNotMatch(source, /Voice (&|&amp;) privacy/i)
    assert.doesNotMatch(source, /<details/)
    assert.doesNotMatch(source, /<summary/)
  })

  test('one short voice disclosure sits under the microphone, wherever voice is offered', () => {
    // Shown only with voice, as a single paragraph in the footer, after the controls
    assert.match(source, /\{voiceUsable && \(\s+<p id=\{disclosureId\} className="vectoria-disclosure">\s+\{voiceDisclosure\(liveCaptions\)\}\s+<\/p>\s+\)\}/)
    assert.equal(source.match(/voiceDisclosure\(/g)?.length, 1)
    const controls = source.indexOf('<div className="vectoria-controls">')
    const footer = source.indexOf('<div className="vectoria-footer">')
    const disclosure = source.indexOf('className="vectoria-disclosure"')
    assert.ok(controls > 0 && controls < footer && footer < disclosure)
    // Screen reader users hear it with the microphone button, before they press it
    assert.match(source, /aria-label="Talk to Vectoria"\s+aria-describedby=\{disclosureId\}/)
  })

  test('the disclosure says where the audio goes, without speaking for Groq', () => {
    assert.equal(
      VOICE_DISCLOSURE,
      'When you use voice, your recording is sent to Groq for transcription. Vectoria does not store your audio.',
    )
    assert.equal(voiceDisclosure(false), VOICE_DISCLOSURE)
    // No promise about what Groq keeps: that is Groq's to say
    assert.doesNotMatch(VOICE_DISCLOSURE, /Groq (never|does not|doesn't|won't)/i)
    assert.doesNotMatch(VOICE_DISCLOSURE, /never (stored|kept|retained)/i)
  })

  test('with live captions on, it also says the browser hears the visitor', () => {
    assert.equal(voiceDisclosure(true), `${VOICE_DISCLOSURE} ${CAPTIONS_DISCLOSURE}`)
    assert.match(CAPTIONS_DISCLOSURE, /browser's speech recognition/)
  })

  test('the disclosure is readable: a full line, in the console\'s own small print', () => {
    const css = readFileSync(new URL('../../src/components/vectoria/vectoria.css', import.meta.url), 'utf8')
    const rule = css.match(/\.vectoria-disclosure \{([^}]*)\}/)?.[1] ?? ''
    assert.match(rule, /flex-basis: 100%/)
    assert.doesNotMatch(rule, /display: none|opacity: 0[;.]|font-size/)
    // The footer's own size: 12px, 11px only in short landscape windows
    assert.match(css, /\.vectoria-footer \{[^}]*font-size: 12px/)
  })

  test('the microphone, typing, the way back and the full Vectoria link remain', () => {
    assert.match(source, /aria-label="Talk to Vectoria"/)
    assert.match(source, /'Hide typing' : 'Type instead'/)
    assert.match(source, /Back to README/)
    assert.match(source, /Full Vectoria on GitHub/)
  })
})
