// Push-to-talk recording against a fake microphone, recorder and clock. Run with: npm test
import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import {
  AUDIO_BITS_PER_SECOND,
  LEVEL_FULL_SCALE,
  createVoiceRecorder,
  MAX_RECORDING_MS,
  microphoneErrorKind,
  pickMimeType,
  VOICE_ERROR_MESSAGES,
  VoiceError,
  voiceSupport,
  type AnalyserLike,
  type AudioContextLike,
  type RecorderLike,
  type StreamLike,
  type VoiceEnvironment,
  type VoiceErrorKind,
} from '../../src/lib/voiceRecorder.ts'
import { submissionVerdict } from '../../src/components/vectoria/consoleState.ts'

interface FakeOptions {
  secure?: boolean
  supported?: string[]
  /** What getUserMedia does: grant (default), fail with a DOMException name, or wait. */
  permission?: 'grant' | string | 'wait'
  /** The microphone level each meter sample reads; null for no AudioContext. */
  level?: number | null
  refuseBitrate?: boolean
  noMediaDevices?: boolean
  /** Data the recorder hands over when stopped; empty for no audio at all. */
  data?: Blob[]
}

function fakeEnvironment(options: FakeOptions = {}) {
  const supported = options.supported ?? ['audio/webm;codecs=opus']
  let clock = 0
  let nextId = 1
  const timeouts = new Map<number, { at: number; run: () => void }>()
  const intervals = new Map<number, { every: number; next: number; run: () => void }>()
  const tracks: { stopped: boolean }[] = []
  const recorders: (RecorderLike & { options?: { mimeType?: string; audioBitsPerSecond?: number } })[] = []
  const contexts: { closed: boolean }[] = []
  const requests: unknown[] = []
  let grant: ((stream: StreamLike) => void) | null = null

  const makeStream = (): StreamLike => {
    const track = { stopped: false, stop: () => (track.stopped = true) }
    tracks.push(track)
    return { getTracks: () => [track] }
  }

  class FakeRecorder implements RecorderLike {
    static isTypeSupported(type: string) {
      return supported.includes(type)
    }
    mimeType: string
    state = 'inactive'
    ondataavailable: ((event: { data: Blob }) => void) | null = null
    onstop: (() => void) | null = null
    onerror: (() => void) | null = null
    options?: { mimeType?: string; audioBitsPerSecond?: number }
    constructor(_stream: StreamLike, opts?: { mimeType?: string; audioBitsPerSecond?: number }) {
      if (options.refuseBitrate && opts?.audioBitsPerSecond) throw new Error('NotSupportedError')
      this.options = opts
      this.mimeType = opts?.mimeType ?? ''
      recorders.push(this)
    }
    start() {
      this.state = 'recording'
    }
    stop() {
      if (this.state === 'inactive') return
      this.state = 'inactive'
      // As browsers do: the data first, then stop, asynchronously
      queueMicrotask(() => {
        for (const data of options.data ?? [new Blob([new Uint8Array(64)])]) this.ondataavailable?.({ data })
        this.onstop?.()
      })
    }
  }

  class FakeAudioContext implements AudioContextLike {
    record = { closed: false }
    constructor() {
      contexts.push(this.record)
    }
    createMediaStreamSource() {
      return { connect: () => {} }
    }
    createAnalyser(): AnalyserLike {
      return {
        fftSize: 2048,
        getFloatTimeDomainData: (buffer: Float32Array) => buffer.fill(options.level ?? 0),
      }
    }
    close() {
      this.record.closed = true
      return Promise.resolve()
    }
  }

  const env: VoiceEnvironment = {
    isSecureContext: options.secure ?? true,
    getUserMedia: options.noMediaDevices
      ? undefined
      : (constraints) => {
          requests.push(constraints)
          const permission = options.permission ?? 'grant'
          if (permission === 'grant') return Promise.resolve(makeStream())
          if (permission === 'wait') return new Promise((resolve) => (grant = resolve))
          return Promise.reject(new DOMException('denied', permission))
        },
    MediaRecorder: FakeRecorder,
    AudioContext: options.level === null ? undefined : FakeAudioContext,
    now: () => clock,
    setTimeout: (run, ms) => {
      const id = nextId++
      timeouts.set(id, { at: clock + ms, run })
      return id
    },
    clearTimeout: (id) => void timeouts.delete(id as number),
    setInterval: (run, every) => {
      const id = nextId++
      intervals.set(id, { every, next: clock + every, run })
      return id
    },
    clearInterval: (id) => void intervals.delete(id as number),
  }

  /** Moves the fake clock on, running timers and intervals as they fall due. */
  const advance = (ms: number) => {
    const end = clock + ms
    for (;;) {
      const dueTimeout = [...timeouts.entries()].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0]
      const dueInterval = [...intervals.entries()].filter(([, t]) => t.next <= end).sort((a, b) => a[1].next - b[1].next)[0]
      const nextAt = Math.min(dueTimeout?.[1].at ?? Infinity, dueInterval?.[1].next ?? Infinity)
      if (nextAt === Infinity) break
      clock = nextAt
      if (dueTimeout && dueTimeout[1].at === nextAt) {
        timeouts.delete(dueTimeout[0])
        dueTimeout[1].run()
      } else if (dueInterval) {
        dueInterval[1].next += dueInterval[1].every
        dueInterval[1].run()
      }
    }
    clock = end
  }

  return {
    env,
    advance,
    tracks,
    recorders,
    contexts,
    requests,
    pendingTimers: () => timeouts.size + intervals.size,
    allReleased: () => tracks.every((t) => t.stopped) && contexts.every((c) => c.closed),
    grantNow: () => grant?.(makeStream()),
  }
}

async function failsWith(promise: Promise<unknown>, kind: VoiceErrorKind) {
  await assert.rejects(promise, (error: unknown) => {
    assert.ok(error instanceof VoiceError, `expected VoiceError, got ${String(error)}`)
    assert.equal(error.kind, kind)
    assert.equal(error.message, VOICE_ERROR_MESSAGES[kind])
    return true
  })
}

describe('voice support and formats', () => {
  test('prefers WebM/Opus, then Ogg/Opus, then MP4', () => {
    assert.equal(pickMimeType(fakeEnvironment({ supported: ['audio/webm;codecs=opus', 'audio/mp4'] }).env), 'audio/webm;codecs=opus')
    assert.equal(pickMimeType(fakeEnvironment({ supported: ['audio/ogg;codecs=opus', 'audio/mp4'] }).env), 'audio/ogg;codecs=opus')
    assert.equal(pickMimeType(fakeEnvironment({ supported: ['audio/mp4'] }).env), 'audio/mp4')
    assert.equal(pickMimeType(fakeEnvironment({ supported: ['audio/wav'] }).env), null)
  })

  test('needs a secure page, a microphone API and a supported format', () => {
    assert.equal(voiceSupport(fakeEnvironment().env), 'supported')
    assert.equal(voiceSupport(fakeEnvironment({ secure: false }).env), 'insecure')
    assert.equal(voiceSupport(fakeEnvironment({ noMediaDevices: true }).env), 'unsupported')
    assert.equal(voiceSupport(fakeEnvironment({ supported: [] }).env), 'unsupported')
  })

  test('maps microphone failures to what the visitor can do', () => {
    const named = (name: string) => new DOMException('x', name)
    assert.equal(microphoneErrorKind(named('NotAllowedError')), 'permission-denied')
    assert.equal(microphoneErrorKind(named('SecurityError')), 'insecure')
    assert.equal(microphoneErrorKind(named('NotFoundError')), 'no-microphone')
    assert.equal(microphoneErrorKind(named('NotReadableError')), 'microphone-busy')
    assert.equal(microphoneErrorKind(new Error('?')), 'failed')
    assert.equal(microphoneErrorKind(null), 'failed')
  })
})

describe('voice recorder', () => {
  test('records audio only, at a modest bitrate, and gives back a typed recording', async () => {
    const fake = fakeEnvironment({ level: 0.1 })
    const recorder = createVoiceRecorder(fake.env)
    await recorder.start()
    assert.equal(recorder.state, 'recording')
    assert.deepEqual(fake.requests, [
      { audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 }, video: false },
    ])
    assert.deepEqual(fake.recorders[0].options, { mimeType: 'audio/webm;codecs=opus', audioBitsPerSecond: AUDIO_BITS_PER_SECOND })
    fake.advance(2500)
    const recording = await recorder.stop()
    assert.equal(recording.mimeType, 'audio/webm;codecs=opus')
    assert.equal(recording.blob.type, 'audio/webm;codecs=opus')
    assert.ok(recording.blob.size > 0)
    assert.equal(recording.durationMs, 2500)
    assert.equal(recorder.state, 'idle')
    assert.ok(fake.allReleased(), 'microphone released after stop')
    assert.equal(fake.pendingTimers(), 0)
  })

  test('falls back to the format alone when the bitrate is refused', async () => {
    const fake = fakeEnvironment({ refuseBitrate: true, level: 0.1 })
    const recorder = createVoiceRecorder(fake.env)
    await recorder.start()
    assert.deepEqual(fake.recorders[0].options, { mimeType: 'audio/webm;codecs=opus' })
    recorder.cancel()
  })

  test('refuses to start twice', async () => {
    const fake = fakeEnvironment()
    const recorder = createVoiceRecorder(fake.env)
    await recorder.start()
    await failsWith(recorder.start(), 'busy')
    recorder.cancel()
  })

  test('reports an insecure page or an unsupported browser without asking for the microphone', async () => {
    const insecure = fakeEnvironment({ secure: false })
    await failsWith(createVoiceRecorder(insecure.env).start(), 'insecure')
    const unsupported = fakeEnvironment({ supported: [] })
    await failsWith(createVoiceRecorder(unsupported.env).start(), 'unsupported')
    assert.equal(insecure.requests.length + unsupported.requests.length, 0)
  })

  test('reports denied permission and a missing microphone, and can try again', async () => {
    const denied = fakeEnvironment({ permission: 'NotAllowedError' })
    const recorder = createVoiceRecorder(denied.env)
    await failsWith(recorder.start(), 'permission-denied')
    assert.equal(recorder.state, 'idle')
    await failsWith(createVoiceRecorder(fakeEnvironment({ permission: 'NotFoundError' }).env).start(), 'no-microphone')
  })

  test('stops by itself at the 30-second limit, telling the caller', async () => {
    const fake = fakeEnvironment({ level: 0.1 })
    let reached = 0
    const recorder = createVoiceRecorder(fake.env, { onLimitReached: () => reached++ })
    await recorder.start()
    fake.advance(MAX_RECORDING_MS - 1)
    assert.equal(reached, 0)
    fake.advance(1)
    assert.equal(reached, 1)
    const recording = await recorder.stop()
    assert.equal(recording.durationMs, MAX_RECORDING_MS)
    assert.ok(fake.allReleased())
  })

  test('without a limit callback, the limit throws the recording away and releases the microphone', async () => {
    const fake = fakeEnvironment({ level: 0.1 })
    const recorder = createVoiceRecorder(fake.env)
    await recorder.start()
    fake.advance(MAX_RECORDING_MS)
    assert.equal(recorder.state, 'idle')
    assert.ok(fake.allReleased())
  })

  test('a recording shorter than half a second is refused', async () => {
    const fake = fakeEnvironment({ level: 0.1 })
    const recorder = createVoiceRecorder(fake.env)
    await recorder.start()
    fake.advance(300)
    await failsWith(recorder.stop(), 'too-short')
    assert.ok(fake.allReleased())
  })

  test('a silent recording is refused before it is sent', async () => {
    const fake = fakeEnvironment({ level: 0.001 })
    const recorder = createVoiceRecorder(fake.env)
    await recorder.start()
    fake.advance(3000)
    await failsWith(recorder.stop(), 'silent')
    assert.ok(fake.allReleased())
  })

  test('without a level meter, silence is left to the backend', async () => {
    const fake = fakeEnvironment({ level: null })
    const recorder = createVoiceRecorder(fake.env)
    await recorder.start()
    fake.advance(3000)
    const recording = await recorder.stop()
    assert.ok(recording.blob.size > 0)
  })

  test('speech-level audio is measured, so room noise is not sent as a question', async () => {
    const speech = fakeEnvironment({ level: 0.1 })
    const speaking = createVoiceRecorder(speech.env)
    await speaking.start()
    speech.advance(2000)
    assert.equal((await speaking.stop()).voicedMs, 2000)
    // Above the silence threshold, below speech: recorded, but with no voiced time
    const noise = fakeEnvironment({ level: 0.012 })
    const hum = createVoiceRecorder(noise.env)
    await hum.start()
    noise.advance(3000)
    const recording = await hum.stop()
    assert.equal(recording.voicedMs, 0)
    assert.equal(submissionVerdict(recording, false), 'silent')
    assert.ok(noise.allReleased(), 'microphone released')
  })

  test('without a level meter the voiced time is unknown', async () => {
    const fake = fakeEnvironment({ level: null })
    const recorder = createVoiceRecorder(fake.env)
    await recorder.start()
    fake.advance(2000)
    assert.equal((await recorder.stop()).voicedMs, null)
  })

  test('a recording with no data is a failure', async () => {
    const fake = fakeEnvironment({ level: 0.1, data: [] })
    const recorder = createVoiceRecorder(fake.env)
    await recorder.start()
    fake.advance(2000)
    await failsWith(recorder.stop(), 'failed')
  })

  test('cancel throws the recording away and releases everything', async () => {
    const fake = fakeEnvironment({ level: 0.1 })
    const recorder = createVoiceRecorder(fake.env)
    await recorder.start()
    fake.advance(1000)
    recorder.cancel()
    assert.equal(recorder.state, 'idle')
    assert.equal(fake.recorders[0].state, 'inactive')
    assert.ok(fake.allReleased())
    assert.equal(fake.pendingTimers(), 0)
    recorder.cancel() // safe to repeat
  })

  test('cancelled while the permission prompt is open: the microphone is released as soon as it arrives', async () => {
    const fake = fakeEnvironment({ permission: 'wait' })
    const recorder = createVoiceRecorder(fake.env)
    const starting = recorder.start()
    assert.equal(recorder.state, 'starting')
    recorder.cancel()
    fake.grantNow()
    await failsWith(starting, 'cancelled')
    assert.equal(fake.recorders.length, 0, 'never started recording')
    assert.ok(fake.allReleased())
  })

  test('cancelled while stopping: the recording is thrown away', async () => {
    const fake = fakeEnvironment({ level: 0.1 })
    const recorder = createVoiceRecorder(fake.env)
    await recorder.start()
    fake.advance(2000)
    const stopping = recorder.stop()
    assert.equal(recorder.state, 'stopping')
    recorder.cancel()
    await failsWith(stopping, 'cancelled')
    assert.equal(recorder.state, 'idle')
    assert.ok(fake.allReleased())
  })

  test('stop without a recording releases anything left', async () => {
    const fake = fakeEnvironment()
    const recorder = createVoiceRecorder(fake.env)
    await failsWith(recorder.stop(), 'too-short')
    assert.equal(recorder.state, 'idle')
  })

  test('can record again after a recording', async () => {
    const fake = fakeEnvironment({ level: 0.1 })
    const recorder = createVoiceRecorder(fake.env)
    await recorder.start()
    fake.advance(1000)
    await recorder.stop()
    await recorder.start()
    fake.advance(1000)
    await recorder.stop()
    assert.equal(fake.tracks.length, 2)
    assert.ok(fake.allReleased())
  })
})

describe('microphone level for the orb (read-only)', () => {
  test('reported from the existing meter while recording, scaled 0..1, and 0 once released', async () => {
    const fake = fakeEnvironment({ level: LEVEL_FULL_SCALE / 2 })
    const levels: number[] = []
    const recorder = createVoiceRecorder(fake.env, { onLevel: (level) => levels.push(level) })
    await recorder.start()
    fake.advance(1000)
    assert.ok(levels.length >= 9, `about ten a second: ${levels.length}`)
    assert.ok(levels.every((level) => Math.abs(level - 0.5) < 1e-6)) // the meter works in 32-bit floats
    await recorder.stop()
    assert.equal(levels.at(-1), 0)
  })

  test('loud input is capped at 1', async () => {
    const fake = fakeEnvironment({ level: 0.9 })
    const levels: number[] = []
    const recorder = createVoiceRecorder(fake.env, { onLevel: (level) => levels.push(level) })
    await recorder.start()
    fake.advance(300)
    recorder.cancel()
    assert.ok(levels.slice(0, -1).every((level) => level === 1))
    assert.equal(levels.at(-1), 0) // cancelling releases too
  })

  test('a failing listener never affects the recording', async () => {
    const fake = fakeEnvironment({ level: 0.1 })
    const recorder = createVoiceRecorder(fake.env, {
      onLevel: () => {
        throw new Error('listener broke')
      },
    })
    await recorder.start()
    fake.advance(2000)
    const recording = await recorder.stop()
    assert.ok(recording.blob.size > 0)
    assert.equal(recording.voicedMs, 2000)
    assert.ok(fake.allReleased())
  })

  test('without a level meter nothing is reported, and recording works as before', async () => {
    const fake = fakeEnvironment({ level: null })
    const levels: number[] = []
    const recorder = createVoiceRecorder(fake.env, { onLevel: (level) => levels.push(level) })
    await recorder.start()
    fake.advance(2000)
    await recorder.stop()
    assert.deepEqual(levels, [0]) // only the release
  })
})

