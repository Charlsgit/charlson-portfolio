// The console's state, its visibility and Escape rules, and the orb's activity store.
// Run with: npm test
import assert from 'node:assert/strict'
import { beforeEach, describe, test } from 'node:test'
import {
  activityFor,
  canAsk,
  canRecord,
  canRetry,
  consoleReducer,
  consoleVisible,
  escapeIntent,
  initialConsoleState,
  isTranscribing,
  secondsToWait,
  type ConsoleState,
} from '../../src/components/vectoria/consoleState.ts'
import {
  advanceOrbActivity,
  getOrbActivity,
  isOrbFormed,
  resetOrbActivity,
  setOrbActivity,
  setOrbFormed,
  setOrbLevel,
  subscribeOrbFormed,
} from '../../src/lib/orbActivity.ts'
import { flagEnabled } from '../../src/lib/featureFlags.ts'

const error = (retryAt: number | null = null, retryable = true) => ({ message: 'Oops.', retryAt, retryable })

describe('console state', () => {
  test('a question, then its answer', () => {
    let state = consoleReducer(initialConsoleState, { type: 'submit', question: 'Who created you?' })
    assert.equal(state.status, 'thinking')
    assert.equal(state.question, 'Who created you?')
    state = consoleReducer(state, { type: 'answer', answer: 'Yarasani Charlson.' })
    assert.deepEqual(state, { status: 'answered', question: 'Who created you?', answer: 'Yarasani Charlson.', error: null, fresh: true })
    assert.equal(consoleReducer(state, { type: 'settle' }).fresh, false)
  })

  test('only the latest exchange is kept, never a transcript', () => {
    let state = consoleReducer(initialConsoleState, { type: 'submit', question: 'First?' })
    state = consoleReducer(state, { type: 'answer', answer: 'First answer.' })
    state = consoleReducer(state, { type: 'submit', question: 'Second?' })
    assert.equal(state.question, 'Second?')
    assert.equal(state.answer, '')
    state = consoleReducer(state, { type: 'answer', answer: 'Second answer.' })
    assert.deepEqual([state.question, state.answer], ['Second?', 'Second answer.'])
    assert.ok(!JSON.stringify(state).includes('First'))
  })

  test('a failure replaces the answer with the error', () => {
    let state = consoleReducer(initialConsoleState, { type: 'submit', question: 'Q?' })
    state = consoleReducer(state, { type: 'fail', error: error() })
    assert.equal(state.status, 'failed')
    assert.equal(state.answer, '')
    assert.equal(state.error?.message, 'Oops.')
    state = consoleReducer(state, { type: 'submit', question: 'Q?' })
    assert.equal(state.error, null)
  })

  test('late results after the state has moved on are ignored', () => {
    const answered = consoleReducer(consoleReducer(initialConsoleState, { type: 'submit', question: 'Q?' }), { type: 'answer', answer: 'A.' })
    assert.equal(consoleReducer(answered, { type: 'answer', answer: 'Late.' }), answered)
    assert.equal(consoleReducer(answered, { type: 'fail', error: error() }), answered)
    assert.equal(consoleReducer(initialConsoleState, { type: 'settle' }), initialConsoleState)
  })

  test('sending is disabled while thinking, for empty drafts and during a Retry-After wait', () => {
    const thinking = consoleReducer(initialConsoleState, { type: 'submit', question: 'Q?' })
    assert.equal(canAsk(initialConsoleState, 'Hello?', 0), true)
    assert.equal(canAsk(initialConsoleState, '   ', 0), false)
    assert.equal(canAsk(thinking, 'Another?', 0), false)
    const waiting = consoleReducer(thinking, { type: 'fail', error: error(10_000) })
    assert.equal(secondsToWait(waiting, 0), 10)
    assert.equal(secondsToWait(waiting, 9_001), 1)
    assert.equal(canAsk(waiting, 'Again?', 5_000), false)
    assert.equal(canAsk(waiting, 'Again?', 10_000), true)
  })

  test('retrying the same question', () => {
    const thinking = consoleReducer(initialConsoleState, { type: 'submit', question: 'Q?' })
    assert.equal(canRetry(consoleReducer(thinking, { type: 'fail', error: error(null, true) }), 0), true)
    assert.equal(canRetry(consoleReducer(thinking, { type: 'fail', error: error(null, false) }), 0), false)
    const waiting = consoleReducer(thinking, { type: 'fail', error: error(3_000, true) })
    assert.equal(canRetry(waiting, 1_000), false)
    assert.equal(canRetry(waiting, 3_000), true)
    assert.equal(canRetry(initialConsoleState, 0), false)
  })

  test('what the orb shows for each state', () => {
    const thinking = consoleReducer(initialConsoleState, { type: 'submit', question: 'Q?' })
    const fresh = consoleReducer(thinking, { type: 'answer', answer: 'A.' })
    const settled: ConsoleState = consoleReducer(fresh, { type: 'settle' })
    // Typing a question keeps the idle look: "listening" is for the microphone (Phase E.2)
    assert.equal(activityFor(initialConsoleState), 'idle')
    assert.equal(activityFor(thinking), 'thinking')
    assert.equal(activityFor(fresh), 'responding')
    assert.equal(activityFor(settled), 'idle')
  })
})

describe('visibility and Escape', () => {
  test('the console shows only in the orb view, formed, configured and not under the wall', () => {
    assert.equal(consoleVisible(true, true, true, false), true)
    for (const [running, formed, configured, wallOpen] of [
      [false, true, true, false],
      [true, false, true, false],
      [true, true, false, false],
      [true, true, true, true],
      [false, false, false, false],
    ] as const) {
      assert.equal(consoleVisible(running, formed, configured, wallOpen), false)
    }
  })

  test('Escape leaves the field first, then returns to the README', () => {
    assert.equal(escapeIntent(true), 'leave-input')
    assert.equal(escapeIntent(false), 'return-to-readme')
  })
})

describe('orb activity store', () => {
  beforeEach(() => {
    resetOrbActivity()
    setOrbFormed(false)
  })

  test('formed is announced only when it changes, so per-frame calls cause no re-renders', () => {
    let notifications = 0
    const unsubscribe = subscribeOrbFormed(() => notifications++)
    for (let frame = 0; frame < 600; frame++) setOrbFormed(frame >= 100 && frame < 400)
    assert.equal(notifications, 2) // false -> true at frame 100, true -> false at frame 400
    assert.equal(isOrbFormed(), false)
    unsubscribe()
    setOrbFormed(true)
    assert.equal(notifications, 2)
  })

  test('a state takes effect at once, as in the original orb', () => {
    setOrbActivity('thinking')
    assert.equal(getOrbActivity(), 'thinking')
    setOrbActivity('responding')
    assert.equal(getOrbActivity(), 'responding')
  })

  test('the live inputs are eased independently of the frame rate, in one reused object', () => {
    setOrbActivity('listening')
    setOrbLevel(0.6)
    const first = advanceOrbActivity(0.016)
    assert.equal(advanceOrbActivity(0.016), first)
    resetOrbActivity()
    setOrbActivity('listening')
    setOrbLevel(0.6)
    const once = { ...advanceOrbActivity(0.016) }
    resetOrbActivity()
    setOrbActivity('listening')
    setOrbLevel(0.6)
    advanceOrbActivity(0.008)
    const twice = advanceOrbActivity(0.008)
    assert.ok(Math.abs(once.level - twice.level) < 1e-9)
    assert.ok(once.level > 0)
  })

  test('a paused or negative frame changes nothing', () => {
    setOrbActivity('listening')
    setOrbLevel(1)
    assert.equal(advanceOrbActivity(0).level, 0)
    assert.equal(advanceOrbActivity(-1).level, 0)
  })
})

describe('voice questions in the console', () => {
  const reduce = (...actions: Parameters<typeof consoleReducer>[1][]) =>
    actions.reduce(consoleReducer, initialConsoleState)
  const answered = reduce({ type: 'submit', question: 'Typed?' }, { type: 'answer', answer: 'Typed answer.' })

  test('recording keeps the last exchange in view until the new question is sent', () => {
    const recording = consoleReducer(answered, { type: 'record' })
    assert.equal(recording.status, 'recording')
    assert.equal(recording.question, 'Typed?')
    assert.equal(recording.answer, 'Typed answer.')
    assert.equal(recording.fresh, false)
  })

  test('no recording during a question, and no second recording', () => {
    const thinking = reduce({ type: 'submit', question: 'Typed?' })
    assert.equal(consoleReducer(thinking, { type: 'record' }), thinking)
    const recording = reduce({ type: 'record' })
    assert.equal(consoleReducer(recording, { type: 'record' }), recording)
    assert.equal(canRecord(thinking, 0), false)
    assert.equal(canRecord(recording, 0), false)
    assert.equal(canRecord(initialConsoleState, 0), true)
  })

  test('no typed question while recording or while a voice question is answered', () => {
    const recording = reduce({ type: 'record' })
    assert.equal(canAsk(recording, 'Hello?', 0), false)
    const sent = consoleReducer(recording, { type: 'submit-voice' })
    assert.equal(canAsk(sent, 'Hello?', 0), false)
  })

  test('cancelling a recording goes back to what was there', () => {
    assert.deepEqual(consoleReducer(consoleReducer(answered, { type: 'record' }), { type: 'cancel-recording' }), {
      ...answered,
      fresh: false,
    })
    assert.deepEqual(reduce({ type: 'record' }, { type: 'cancel-recording' }), initialConsoleState)
    assert.equal(consoleReducer(answered, { type: 'cancel-recording' }), answered)
  })

  test('a sent recording is transcribed, then shows what was heard and the answer', () => {
    const sent = reduce({ type: 'record' }, { type: 'submit-voice' })
    assert.deepEqual(sent, { status: 'thinking', question: '', answer: '', error: null, fresh: false, source: 'voice' })
    assert.equal(isTranscribing(sent), true)
    const done = consoleReducer(sent, { type: 'voice-answer', transcript: 'What is Vectoria?', answer: 'An assistant.' })
    assert.deepEqual(done, {
      status: 'answered',
      question: 'What is Vectoria?',
      answer: 'An assistant.',
      error: null,
      fresh: true,
      source: 'voice',
    })
    assert.equal(isTranscribing(done), false)
  })

  test('a voice answer only lands on its own voice question', () => {
    const typed = reduce({ type: 'submit', question: 'Typed?' })
    assert.equal(consoleReducer(typed, { type: 'voice-answer', transcript: 'x', answer: 'y' }), typed)
    assert.equal(consoleReducer(answered, { type: 'voice-answer', transcript: 'x', answer: 'y' }), answered)
  })

  test('a typed question after a voice one has the plain typed shape', () => {
    const voiced = reduce({ type: 'record' }, { type: 'submit-voice' }, { type: 'voice-answer', transcript: 'a', answer: 'b' })
    assert.deepEqual(consoleReducer(voiced, { type: 'submit', question: 'Typed?' }), {
      status: 'thinking',
      question: 'Typed?',
      answer: '',
      error: null,
      fresh: false,
    })
  })

  test('a recording problem is shown as a voice failure, never during a question', () => {
    const failed = reduce({ type: 'record' }, { type: 'voice-error', error: error(null, false) })
    assert.equal(failed.status, 'failed')
    assert.equal(failed.source, 'voice')
    assert.equal(canRetry(failed, 0, true), false, 'not retryable: record again instead')
    assert.equal(canRecord(failed, 0), true)
    const thinking = reduce({ type: 'submit', question: 'Typed?' })
    assert.equal(consoleReducer(thinking, { type: 'voice-error', error: error() }), thinking)
  })

  test('a failed voice question is retried with the same recording, and only if it is kept', () => {
    const failed = reduce({ type: 'record' }, { type: 'submit-voice' }, { type: 'fail', error: error() })
    assert.equal(failed.source, 'voice')
    assert.equal(canRetry(failed, 0, true), true)
    assert.equal(canRetry(failed, 0, false), false)
    assert.equal(consoleReducer(failed, { type: 'submit-voice' }).status, 'thinking')
  })

  test('a Retry-After wait holds back recording and retrying alike', () => {
    const limited = reduce({ type: 'record' }, { type: 'submit-voice' }, { type: 'fail', error: error(5000) })
    assert.equal(canRecord(limited, 1000), false)
    assert.equal(canRetry(limited, 1000, true), false)
    assert.equal(canRecord(limited, 5000), true)
    assert.equal(canRetry(limited, 5000, true), true)
  })

  test('typed retries are unchanged by the recording argument', () => {
    const failed = reduce({ type: 'submit', question: 'Typed?' }, { type: 'fail', error: error() })
    assert.equal(canRetry(failed, 0), true)
    assert.equal(canRetry(failed, 0, false), true)
  })

  test('the orb listens while recording and responds while an answer is spoken', () => {
    const recording = reduce({ type: 'record' })
    assert.equal(activityFor(recording), 'listening')
    assert.equal(activityFor(reduce({ type: 'record' }, { type: 'submit-voice' }), true), 'thinking')
    assert.equal(activityFor({ ...answered, fresh: false }, true), 'responding')
    assert.equal(activityFor({ ...answered, fresh: false }, false), 'idle')
  })

  test('Escape while recording cancels the recording first', () => {
    assert.equal(escapeIntent(false, true), 'cancel-recording')
    assert.equal(escapeIntent(true, true), 'cancel-recording')
    assert.equal(escapeIntent(true), 'leave-input')
    assert.equal(escapeIntent(false), 'return-to-readme')
  })
})

describe('voice feature flag', () => {
  test('on only when explicitly enabled', () => {
    for (const value of ['true', 'TRUE', '1', 'on', 'yes', ' true ']) assert.equal(flagEnabled(value), true, value)
    for (const value of [undefined, '', 'false', '0', 'off', 'no', 'enabled?', 'truthy']) {
      assert.equal(flagEnabled(value), false, String(value))
    }
  })
})
