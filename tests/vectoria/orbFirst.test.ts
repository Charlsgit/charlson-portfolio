// The orb-first interaction: what a click on the orb does, the hint above it, voice falling
// back to typing, the chat toggle, the orb-to-console link and the way back. Run with: npm test
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, test } from 'node:test'
import {
  canAsk,
  consoleReducer,
  escapeIntent,
  initialConsoleState,
  initialPanelState,
  ORB_HINT,
  orbAction,
  orbHint,
  panelReducer,
  statusLine,
  voiceFallback,
  type ConsoleAction,
  type ConsoleState,
  type OrbContext,
} from '../../src/components/vectoria/consoleState.ts'
import {
  getOrbHint,
  requestOrbActivation,
  setOrbHint,
  subscribeOrbActivation,
  subscribeOrbHint,
} from '../../src/lib/vectoriaInteraction.ts'

const reduce = (...actions: ConsoleAction[]): ConsoleState => actions.reduce(consoleReducer, initialConsoleState)
const idle: OrbContext = { voiceAvailable: true, recorder: 'idle', speaking: false, now: 0 }
const error = (retryAt: number | null = null) => ({ message: 'Oops.', retryAt, retryable: true })

describe('orb activation', () => {
  test('a click on the idle orb starts listening', () => {
    assert.equal(orbAction(initialConsoleState, idle), 'start-recording')
    const answered = reduce({ type: 'submit', question: 'Q?' }, { type: 'answer', answer: 'A.' })
    assert.equal(orbAction(answered, idle), 'start-recording')
  })

  test('a second click sends what was said; before the microphone is granted it cancels', () => {
    const recording = reduce({ type: 'record' })
    assert.equal(orbAction(recording, { ...idle, recorder: 'recording' }), 'stop-and-send')
    assert.equal(orbAction(recording, { ...idle, recorder: 'starting' }), 'cancel-recording')
    assert.equal(orbAction(recording, { ...idle, recorder: 'stopping' }), 'none')
  })

  test('clicks while an answer is pending do nothing', () => {
    assert.equal(orbAction(reduce({ type: 'submit', question: 'Q?' }), idle), 'none')
    assert.equal(orbAction(reduce({ type: 'record' }, { type: 'submit-voice' }), idle), 'none')
  })

  test('a click while an answer is spoken stops the speech', () => {
    const answered = reduce({ type: 'record' }, { type: 'submit-voice' }, { type: 'voice-answer', transcript: 'Q', answer: 'A.' })
    assert.equal(orbAction(answered, { ...idle, speaking: true }), 'stop-speaking')
  })

  test('without voice the orb opens the chat', () => {
    assert.equal(orbAction(initialConsoleState, { ...idle, voiceAvailable: false }), 'open-chat')
  })

  test('a Retry-After wait holds the orb back too', () => {
    const limited = reduce({ type: 'record' }, { type: 'submit-voice' }, { type: 'fail', error: error(5000) })
    assert.equal(orbAction(limited, { ...idle, now: 1000 }), 'none')
    assert.equal(orbAction(limited, { ...idle, now: 5000 }), 'start-recording')
  })

  test('the orb and typing never run at once', () => {
    const recording = reduce({ type: 'record' })
    assert.equal(canAsk(recording, 'Typed?', 0), false)
    const typing = reduce({ type: 'submit', question: 'Typed?' })
    assert.equal(orbAction(typing, idle), 'none')
  })
})

describe('hint and status', () => {
  test('the hint invites the first click, and is gone after it for the rest of the visit', () => {
    assert.equal(ORB_HINT, "Click the orb to start talking. Click again when you're finished.")
    assert.equal(orbHint(initialConsoleState, false), ORB_HINT)
    assert.equal(orbHint(initialConsoleState, false, 0, true), null) // dismissed: the first click came
    const answered = reduce({ type: 'submit', question: 'Q?' }, { type: 'answer', answer: 'A.' })
    assert.equal(orbHint(answered, false, 0, true), null)
    // Not while busy (a typed question, speech) even before the first click
    assert.equal(orbHint(reduce({ type: 'submit', question: 'Q?' }), false), null)
    assert.equal(orbHint(initialConsoleState, true), null)
    const failed = reduce({ type: 'submit', question: 'Q?' }, { type: 'fail', error: error() })
    assert.equal(orbHint(failed, false), ORB_HINT)
  })

  test('the status line names each stage: listening, transcribing, thinking, responding', () => {
    const recording = reduce({ type: 'record' })
    assert.match(statusLine(recording, 'starting', false) ?? '', /Waiting for the microphone/)
    assert.match(statusLine(recording, 'recording', false) ?? '', /^Listening/)
    assert.match(statusLine(recording, 'stopping', false) ?? '', /Sending/)
    const sent = consoleReducer(recording, { type: 'submit-voice' })
    assert.match(statusLine(sent, 'idle', false) ?? '', /Transcribing/)
    assert.match(statusLine(reduce({ type: 'submit', question: 'Q?' }), 'idle', false) ?? '', /Thinking/)
    assert.match(statusLine(initialConsoleState, 'idle', true) ?? '', /Speaking/)
    assert.equal(statusLine(initialConsoleState, 'idle', false), null)
  })
})

describe('voice fallback and the chat', () => {
  test('the chat starts closed, with or without voice', () => {
    assert.deepEqual(initialPanelState(true), { chatOpen: false, voiceBlocked: false })
    assert.deepEqual(initialPanelState(false), { chatOpen: false, voiceBlocked: true })
  })

  test('Type instead opens and closes the chat; the exchange is untouched', () => {
    const open = panelReducer(initialPanelState(true), { type: 'toggle-chat' })
    assert.equal(open.chatOpen, true)
    assert.equal(panelReducer(open, { type: 'toggle-chat' }).chatOpen, false)
    assert.equal(panelReducer(open, { type: 'open-chat' }), open)
  })

  test('voice that can never work here hands over to the chat for good', () => {
    for (const kind of ['unsupported', 'insecure']) assert.equal(voiceFallback(kind), 'block')
    const blocked = panelReducer(initialPanelState(true), { type: 'block-voice' })
    assert.deepEqual(blocked, { chatOpen: true, voiceBlocked: true })
    assert.equal(orbAction(initialConsoleState, { ...idle, voiceAvailable: !blocked.voiceBlocked }), 'open-chat')
  })

  test('problems the visitor can fix offer the chat but keep voice', () => {
    for (const kind of ['permission-denied', 'no-microphone', 'microphone-busy']) assert.equal(voiceFallback(kind), 'offer-chat')
    for (const kind of ['too-short', 'silent', 'cancelled', 'failed']) assert.equal(voiceFallback(kind), 'none')
    const offered = panelReducer(initialPanelState(true), { type: 'open-chat' })
    assert.deepEqual(offered, { chatOpen: true, voiceBlocked: false })
  })
})

describe('orb and console link', () => {
  test('orb clicks reach the console only while it listens', () => {
    let clicks = 0
    const unsubscribe = subscribeOrbActivation(() => clicks++)
    requestOrbActivation()
    requestOrbActivation()
    unsubscribe()
    requestOrbActivation()
    assert.equal(clicks, 2)
  })

  test('the hint store notifies changes only', () => {
    let heard = 0
    const unsubscribe = subscribeOrbHint(() => heard++)
    setOrbHint(ORB_HINT)
    setOrbHint(ORB_HINT)
    assert.equal(getOrbHint(), ORB_HINT)
    setOrbHint(null)
    unsubscribe()
    setOrbHint(ORB_HINT)
    assert.equal(heard, 2)
    setOrbHint(null)
  })
})

describe('the way back', () => {
  test('Escape cancels a recording first, then leaves the field, then goes back to the README', () => {
    assert.equal(escapeIntent(false, true), 'cancel-recording')
    assert.equal(escapeIntent(true, false), 'leave-input')
    assert.equal(escapeIntent(false, false), 'return-to-readme')
  })

  test('the orb starts the interaction instead of going back to the README', () => {
    const experience = readFileSync(new URL('../../src/components/scene/Experience.tsx', import.meta.url), 'utf8')
    assert.match(experience, /<VectoriaOrb onActivate=\{running \? requestOrbActivation : undefined\} \/>/)
    assert.doesNotMatch(experience, /onReturn/)
    // The visible way back is the console's own button, wired to the same toggle as Escape
    assert.match(experience, /<VectoriaConsole client=\{vectoriaClient\} onExit=\{toggleRun\} \/>/)
  })
})
