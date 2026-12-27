// The live voice interaction: the orb as a toggle, interrupting speech, sending each recording
// once and only when worth it, and quiet rate-limit handling. Run with: npm test
import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import {
  canAsk,
  canRecord,
  consoleReducer,
  createSubmissionGate,
  initialConsoleState,
  MIN_USEFUL_MS,
  MIN_VOICED_MS,
  noticeFor,
  ORB_HINT,
  orbAction,
  orbHint,
  secondsToWait,
  submissionVerdict,
  waitPhrase,
  type ConsoleAction,
  type ConsoleState,
  type OrbContext,
} from '../../src/components/vectoria/consoleState.ts'

const reduce = (...actions: ConsoleAction[]): ConsoleState => actions.reduce(consoleReducer, initialConsoleState)
const context: OrbContext = { voiceAvailable: true, recorder: 'idle', speaking: false, now: 0 }

describe('the orb as a toggle', () => {
  test('idle -> listening -> processing -> speaking -> idle, with no Send button', () => {
    let state: ConsoleState = initialConsoleState
    assert.equal(orbAction(state, context), 'start-recording')
    state = consoleReducer(state, { type: 'record' })
    assert.equal(orbAction(state, { ...context, recorder: 'recording' }), 'stop-and-send')
    state = consoleReducer(state, { type: 'submit-voice' })
    assert.equal(orbAction(state, context), 'none') // transcribing
    state = consoleReducer(state, { type: 'voice-answer', transcript: 'What is VectorTex?', answer: 'A project.' })
    assert.equal(orbAction(state, { ...context, speaking: true }), 'stop-speaking')
    assert.equal(orbAction(state, context), 'start-recording') // answer complete: listen again
  })

  test('interrupting speech needs no request and works even during a requested wait', () => {
    const limited = reduce(
      { type: 'record' },
      { type: 'submit-voice' },
      { type: 'rate-limited', notice: { message: 'Pause.', until: 60_000 }, previous: { question: 'Q', answer: 'A.', source: 'voice' } },
    )
    assert.equal(orbAction(limited, { ...context, speaking: true, now: 1000 }), 'stop-speaking')
  })
})

describe('only recordings worth sending are sent', () => {
  test('too short to be a question', () => {
    assert.equal(submissionVerdict({ durationMs: MIN_USEFUL_MS - 1, voicedMs: 900 }, true), 'too-short')
  })

  test('no speech in it: silence or room noise', () => {
    assert.equal(submissionVerdict({ durationMs: 4000, voicedMs: MIN_VOICED_MS - 100 }, false), 'silent')
  })

  test('speech heard by the live captions counts even when the meter reads low', () => {
    assert.equal(submissionVerdict({ durationMs: 4000, voicedMs: 0 }, true), 'submit')
  })

  test('without a level meter the server decides', () => {
    assert.equal(submissionVerdict({ durationMs: 4000, voicedMs: null }, false), 'submit')
  })

  test('a spoken question is sent', () => {
    assert.equal(submissionVerdict({ durationMs: 3500, voicedMs: 1800 }, false), 'submit')
  })
})

describe('no duplicate submissions', () => {
  test('a recording is sent once, and nothing else while it is on its way', () => {
    const gate = createSubmissionGate()
    const first = new Blob(['a'])
    const second = new Blob(['b'])
    assert.equal(gate.begin(first), true)
    assert.equal(gate.busy, true)
    assert.equal(gate.begin(first), false) // a double click or late callback
    assert.equal(gate.begin(second), false) // nothing else in the meantime
    gate.end()
    assert.equal(gate.begin(first), false) // never automatically again
    assert.equal(gate.begin(second), true)
  })

  test('only an explicit "Try again" resends a recording', () => {
    const gate = createSubmissionGate()
    const recording = new Blob(['a'])
    gate.begin(recording)
    gate.end()
    assert.equal(gate.begin(recording, true), true)
  })

  test('the orb ignores clicks while a recording is being sent or answered', () => {
    assert.equal(orbAction(reduce({ type: 'record' }), { ...context, recorder: 'stopping' }), 'none')
    assert.equal(orbAction(reduce({ type: 'record' }, { type: 'submit-voice' }), context), 'none')
  })
})

describe('rate limits', () => {
  const answered = reduce({ type: 'record' }, { type: 'submit-voice' }, { type: 'voice-answer', transcript: 'What is VectorTex?', answer: 'A project.' })
  const notice = noticeFor('rate-limited', 'Too many questions.', 57, 1000)

  test('a refused question leaves the previous transcript and answer in view, with a quiet note', () => {
    const sent = consoleReducer(consoleReducer(answered, { type: 'record' }), { type: 'submit-voice' })
    assert.equal(sent.question, '')
    const limited = consoleReducer(sent, {
      type: 'rate-limited',
      notice,
      previous: { question: answered.question, answer: answered.answer, source: 'voice' },
    })
    assert.deepEqual(limited, {
      status: 'answered',
      question: 'What is VectorTex?',
      answer: 'A project.',
      error: null,
      fresh: false,
      source: 'voice',
      notice,
    })
  })

  test('the note says roughly when, never a ticking countdown', () => {
    assert.equal(notice.message, 'Vectoria needs a short pause. You can ask again in about a minute.')
    assert.equal(notice.until, 1000 + 57_000)
    assert.equal(waitPhrase(5), 'in a few seconds')
    assert.equal(waitPhrase(57), 'in about a minute')
    // Never "in about 8 minutes": longer waits are just "a little later"
    assert.equal(waitPhrase(480), 'a little later')
    assert.equal(waitPhrase(7200), 'a little later')
    assert.equal(noticeFor('rate-limited', 'x', 480, 0).message, 'Vectoria needs a short pause. You can ask again a little later.')
    // Other requested waits use the server's own words
    assert.equal(noticeFor('unavailable', 'Voice questions have reached their limit for now.', 3600, 0).message, 'Voice questions have reached their limit for now.')
  })

  test('the wait is respected: no new question, no recording, no hint, until it is over', () => {
    const limited = consoleReducer(consoleReducer(answered, { type: 'submit', question: 'Q?' }), {
      type: 'rate-limited',
      notice,
      previous: { question: answered.question, answer: answered.answer, source: 'voice' },
    })
    assert.equal(secondsToWait(limited, 2000), 56)
    assert.equal(canRecord(limited, 2000), false)
    assert.equal(canAsk(limited, 'Next?', 2000), false)
    assert.equal(orbAction(limited, { ...context, now: 2000 }), 'none')
    assert.equal(orbHint(limited, false, 2000), null)
    assert.equal(canRecord(limited, notice.until), true)
    const cleared = consoleReducer(limited, { type: 'clear-notice' })
    assert.equal(cleared.notice, undefined)
    assert.equal('notice' in cleared, false)
    assert.equal(orbHint(cleared, false, notice.until), ORB_HINT)
  })

  test('a typed question refused for now also keeps the exchange', () => {
    const typed = reduce({ type: 'submit', question: 'First?' }, { type: 'answer', answer: 'First answer.' })
    const limited = consoleReducer(consoleReducer(typed, { type: 'submit', question: 'Second?' }), {
      type: 'rate-limited',
      notice,
      previous: { question: 'First?', answer: 'First answer.' },
    })
    assert.deepEqual(limited, { status: 'answered', question: 'First?', answer: 'First answer.', error: null, fresh: false, notice })
  })

  test('a late refusal cannot overwrite a newer state', () => {
    const idle = reduce({ type: 'record' }, { type: 'cancel-recording' })
    assert.equal(consoleReducer(idle, { type: 'rate-limited', notice, previous: { question: '', answer: '' } }), idle)
  })

  test('a new recording drops an expired note', () => {
    const limited = { ...answered, notice }
    const recording = consoleReducer(limited, { type: 'record' })
    assert.equal('notice' in recording, false)
  })
})

describe('typed questions are unchanged', () => {
  test('submit, answer and fail keep their exact shapes', () => {
    const thinking = reduce({ type: 'submit', question: 'What is VectorTex?' })
    assert.deepEqual(thinking, { status: 'thinking', question: 'What is VectorTex?', answer: '', error: null, fresh: false })
    const answered = consoleReducer(thinking, { type: 'answer', answer: 'A project.' })
    assert.deepEqual(answered, { status: 'answered', question: 'What is VectorTex?', answer: 'A project.', error: null, fresh: true })
    const failed = consoleReducer(thinking, { type: 'fail', error: { message: 'Oops.', retryAt: null, retryable: true } })
    assert.equal(failed.status, 'failed')
    assert.equal(canAsk(answered, 'Next?', 0), true)
  })
})
