// Live captions from the browser's speech recognition, against a fake recogniser. Run with: npm test
import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import {
  createLiveTranscriber,
  liveCaptionsSupported,
  transcriptText,
  type LiveEnvironment,
  type LiveTranscript,
  type RecognitionEventLike,
  type RecognitionLike,
} from '../../src/lib/liveTranscription.ts'

class FakeRecognition implements RecognitionLike {
  static instances: FakeRecognition[] = []
  static failToStart = false
  lang = ''
  continuous = false
  interimResults = false
  maxAlternatives = 0
  onresult: ((event: RecognitionEventLike) => void) | null = null
  onerror: ((event: { error?: string }) => void) | null = null
  onend: (() => void) | null = null
  starts = 0
  stopped = false
  aborted = false
  constructor() {
    FakeRecognition.instances.push(this)
  }
  start() {
    if (FakeRecognition.failToStart) throw new Error('InvalidStateError')
    this.starts++
  }
  stop() {
    this.stopped = true
  }
  abort() {
    this.aborted = true
  }
  /** Delivers the whole result list, as browsers do: [text, isFinal] pairs. */
  hear(...results: [string, boolean][]) {
    const list = results.map(([transcript, isFinal]) => Object.assign([{ transcript }], { isFinal }))
    this.onresult?.({ resultIndex: 0, results: list })
  }
}

function setup(env: Partial<LiveEnvironment> = {}) {
  FakeRecognition.instances = []
  FakeRecognition.failToStart = false
  const updates: LiveTranscript[] = []
  const transcriber = createLiveTranscriber(
    { Recognition: FakeRecognition, appleMobile: false, ...env },
    (transcript) => updates.push(transcript),
  )
  return { transcriber, updates, latest: () => FakeRecognition.instances.at(-1)! }
}

describe('live captions', () => {
  test('interim words appear as they are spoken, then settle', () => {
    const { transcriber, updates, latest } = setup()
    assert.equal(transcriber.start(), true)
    const recogniser = latest()
    assert.equal(recogniser.lang, 'en-US')
    assert.equal(recogniser.continuous, true)
    assert.equal(recogniser.interimResults, true)
    recogniser.hear(['what did', false])
    recogniser.hear(['what did Charlson do', false])
    recogniser.hear(['What did Charlson do', true], ['at Tech', false])
    assert.deepEqual(updates, [
      { final: '', interim: 'what did' },
      { final: '', interim: 'what did Charlson do' },
      { final: 'What did Charlson do', interim: 'at Tech' },
    ])
    assert.equal(transcriptText(transcriber.transcript), 'What did Charlson do at Tech')
  })

  test('stopping keeps every word heard, unfinished ones included', () => {
    const { transcriber, latest } = setup()
    transcriber.start()
    const recogniser = latest()
    recogniser.hear(['What did Charlson do', true], ['at TeccHash', false])
    transcriber.stop()
    assert.equal(recogniser.stopped, true)
    recogniser.onend?.()
    assert.deepEqual(transcriber.transcript, { final: 'What did Charlson do at TeccHash', interim: '' })
    assert.equal(transcriber.listening, false)
  })

  test('a recogniser that ends by itself mid-question is restarted, keeping earlier words', () => {
    const { transcriber, latest } = setup()
    transcriber.start()
    const recogniser = latest()
    recogniser.hear(['Tell me about', true])
    recogniser.onend?.() // Chrome ends after a pause
    assert.equal(recogniser.starts, 2)
    recogniser.hear(['VectorTex', false]) // a new session: its results start afresh
    assert.equal(transcriptText(transcriber.transcript), 'Tell me about VectorTex')
  })

  test('abort stops at once: late events change nothing', () => {
    const { transcriber, updates, latest } = setup()
    transcriber.start()
    const recogniser = latest()
    recogniser.hear(['hello', false])
    transcriber.abort()
    assert.equal(recogniser.aborted, true)
    recogniser.hear(['hello there', false])
    assert.equal(updates.length, 1)
    assert.equal(transcriber.listening, false)
  })

  test('starting again begins from an empty caption', () => {
    const { transcriber, latest } = setup()
    transcriber.start()
    latest().hear(['first question', true])
    transcriber.start()
    assert.deepEqual(transcriber.transcript, { final: '', interim: '' })
  })
})

describe('when captions are not available', () => {
  test('a browser without speech recognition (Firefox) gets none, and nothing breaks', () => {
    const env = { Recognition: undefined, appleMobile: false }
    assert.equal(liveCaptionsSupported(env), false)
    const { transcriber } = setup(env)
    assert.equal(transcriber.start(), false)
    assert.equal(transcriber.available, false)
    transcriber.stop()
    transcriber.abort()
    assert.equal(transcriptText(transcriber.transcript), '')
  })

  test('iPhone and iPad get none: their recognition competes with the recording', () => {
    assert.equal(liveCaptionsSupported({ Recognition: FakeRecognition, appleMobile: true }), false)
    const { transcriber } = setup({ appleMobile: true })
    assert.equal(transcriber.start(), false)
    assert.equal(FakeRecognition.instances.length, 0)
  })

  test('a permission, network or service error turns captions off for the visit', () => {
    for (const error of ['not-allowed', 'service-not-allowed', 'network', 'audio-capture']) {
      const { transcriber, latest } = setup()
      transcriber.start()
      latest().onerror?.({ error })
      latest().onend?.()
      assert.equal(latest().starts, 1, `${error}: not restarted`)
      assert.equal(transcriber.available, false)
      assert.equal(transcriber.start(), false)
    }
  })

  test('silence is not an error: captions carry on', () => {
    const { transcriber, latest } = setup()
    transcriber.start()
    latest().onerror?.({ error: 'no-speech' })
    assert.equal(transcriber.available, true)
  })

  test('a recogniser that refuses to start leaves captions off', () => {
    const { transcriber } = setup()
    FakeRecognition.failToStart = true
    assert.equal(transcriber.start(), false)
    assert.equal(transcriber.available, false)
  })
})

describe('live captions are off by default', () => {
  test('the flag is off unless explicitly switched on', async () => {
    const { flagEnabled } = await import('../../src/lib/featureFlags.ts')
    for (const value of [undefined, '', 'false', '0', 'off']) assert.equal(flagEnabled(value), false)
  })

  test('the console only creates a recogniser when captions are switched on', async () => {
    const { readFileSync } = await import('node:fs')
    const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')
    const config = read('../../src/lib/vectoriaConfig.ts')
    assert.match(config, /liveCaptionsEnabled: boolean = voiceEnabled && flagEnabled\(import\.meta\.env\.VITE_VECTORIA_LIVE_CAPTIONS\)/)
    const consoleSource = read('../../src/components/vectoria/VectoriaConsole.tsx')
    assert.match(consoleSource, /liveCaptions = liveCaptionsEnabled/)
    // The only place a recogniser is created, guarded by the flag
    assert.equal(consoleSource.match(/createLiveTranscriber\(/g)?.length, 1)
    assert.match(consoleSource, /if \(!voice \|\| !liveCaptions\) return\s+const transcriber = createLiveTranscriber\(/)
    assert.match(read('../../.env.example'), /^VITE_VECTORIA_LIVE_CAPTIONS=false$/m)
  })

  test('without captions, nothing is heard, so the recording speaks for itself', async () => {
    const { submissionVerdict } = await import('../../src/components/vectoria/consoleState.ts')
    assert.equal(submissionVerdict({ durationMs: 3000, voicedMs: 1500 }, false), 'submit')
    assert.equal(submissionVerdict({ durationMs: 3000, voicedMs: 0 }, false), 'silent')
  })
})
