/*
 * Push-to-talk recording for Vectoria's voice questions.
 *
 * start() asks for the microphone (audio only) and records; stop() ends the recording and
 * gives it back; cancel() throws it away. Nothing records until start() is called from a
 * click, and nothing keeps recording after stop(), cancel(), an error or the 30-second limit:
 * every ending stops all microphone tracks and closes the level meter, so the browser's
 * recording indicator goes out.
 *
 * The format is the first the browser can record, in the order the backend accepts:
 * WebM/Opus (Chrome, Edge, Firefox), Ogg/Opus (Firefox), MP4/AAC (Safari). A light level
 * meter, sampled ten times a second (not every frame), catches recordings with no sound at
 * all, so they are never uploaded.
 *
 * Browser APIs and timers are passed in, so all of this can be tested without a browser.
 */

export type VoiceErrorKind =
  | 'unsupported'
  | 'insecure'
  | 'permission-denied'
  | 'no-microphone'
  | 'microphone-busy'
  | 'too-short'
  | 'silent'
  | 'busy'
  | 'cancelled'
  | 'failed'

export const VOICE_ERROR_MESSAGES: Record<VoiceErrorKind, string> = {
  unsupported: "Voice questions aren't supported in this browser. You can type your question instead.",
  insecure: 'Voice questions need a secure (https) page with microphone access allowed.',
  'permission-denied': 'Microphone access was blocked. Allow it in your browser to ask by voice, or type your question.',
  'no-microphone': 'No microphone was found. You can type your question instead.',
  'microphone-busy': 'The microphone is in use by another app. Close it and try again.',
  'too-short': 'That recording was too short. Click the orb, speak, then click it again.',
  silent: "I didn't hear anything. Check your microphone and try again.",
  busy: 'A recording is already in progress.',
  cancelled: 'The recording was cancelled.',
  failed: "The recording couldn't be made. Please try again.",
}

export class VoiceError extends Error {
  readonly kind: VoiceErrorKind

  constructor(kind: VoiceErrorKind) {
    super(VOICE_ERROR_MESSAGES[kind])
    this.name = 'VoiceError'
    this.kind = kind
  }
}

/** Recordings stop themselves here: the backend answers questions up to 30 seconds. */
export const MAX_RECORDING_MS = 30_000
export const MIN_RECORDING_MS = 500
/** Below this RMS level throughout, a recording is taken to be silence (full scale is 1). */
export const SILENCE_RMS = 0.008
/** Level at which a sample counts as voiced (speech, not room noise), for `voicedMs`. */
export const SPEECH_RMS = 0.02
/** Voice needs little: about 120 KB for 30 seconds, far under the backend's 1 MiB. */
export const AUDIO_BITS_PER_SECOND = 32_000
const LEVEL_SAMPLE_MS = 100

/** In the order the backend accepts them: audio/webm, audio/ogg, audio/mp4. */
export const MIME_CANDIDATES = [
  'audio/webm;codecs=opus',
  'audio/ogg;codecs=opus',
  'audio/mp4;codecs=mp4a.40.2',
  'audio/mp4',
] as const

export interface Recording {
  blob: Blob
  mimeType: string
  durationMs: number
  /** How long the level was at speech level (SPEECH_RMS), in ms; null without a level meter. */
  voicedMs: number | null
}

/* The small parts of the browser's APIs used here, so tests can supply fakes */

export interface TrackLike {
  stop(): void
}
export interface StreamLike {
  getTracks(): TrackLike[]
}
export interface RecorderLike {
  readonly mimeType: string
  readonly state: string
  ondataavailable: ((event: { data: Blob }) => void) | null
  onstop: (() => void) | null
  onerror: (() => void) | null
  start(): void
  stop(): void
}
export interface RecorderConstructor {
  new (stream: StreamLike, options?: { mimeType?: string; audioBitsPerSecond?: number }): RecorderLike
  isTypeSupported(type: string): boolean
}
export interface AnalyserLike {
  fftSize: number
  getFloatTimeDomainData(buffer: Float32Array): void
}
export interface AudioContextLike {
  createMediaStreamSource(stream: StreamLike): { connect(node: AnalyserLike): void }
  createAnalyser(): AnalyserLike
  close(): Promise<void>
}

export interface VoiceEnvironment {
  isSecureContext: boolean
  getUserMedia?: (constraints: { audio: Record<string, boolean | number>; video: false }) => Promise<StreamLike>
  MediaRecorder?: RecorderConstructor
  AudioContext?: new () => AudioContextLike
  now(): number
  setTimeout(handler: () => void, ms: number): unknown
  clearTimeout(handle: unknown): void
  setInterval(handler: () => void, ms: number): unknown
  clearInterval(handle: unknown): void
}

/** The real browser's environment; parts it lacks are simply absent. */
export function browserEnvironment(): VoiceEnvironment {
  const g = globalThis as unknown as {
    isSecureContext?: boolean
    navigator?: { mediaDevices?: { getUserMedia?: VoiceEnvironment['getUserMedia'] } }
    MediaRecorder?: RecorderConstructor
    AudioContext?: new () => AudioContextLike
    webkitAudioContext?: new () => AudioContextLike
  }
  const devices = g.navigator?.mediaDevices
  return {
    isSecureContext: g.isSecureContext ?? false,
    getUserMedia: devices?.getUserMedia ? (constraints) => devices.getUserMedia!(constraints) : undefined,
    MediaRecorder: g.MediaRecorder,
    AudioContext: g.AudioContext ?? g.webkitAudioContext,
    now: () => Date.now(),
    setTimeout: (handler, ms) => globalThis.setTimeout(handler, ms),
    clearTimeout: (handle) => globalThis.clearTimeout(handle as ReturnType<typeof setTimeout>),
    setInterval: (handler, ms) => globalThis.setInterval(handler, ms),
    clearInterval: (handle) => globalThis.clearInterval(handle as ReturnType<typeof setInterval>),
  }
}

/** The first format this browser can record, or null. */
export function pickMimeType(env: VoiceEnvironment): string | null {
  const Recorder = env.MediaRecorder
  if (!Recorder || typeof Recorder.isTypeSupported !== 'function') return null
  return MIME_CANDIDATES.find((type) => {
    try {
      return Recorder.isTypeSupported(type)
    } catch {
      return false
    }
  }) ?? null
}

export type VoiceSupport = 'supported' | 'insecure' | 'unsupported'

export function voiceSupport(env: VoiceEnvironment): VoiceSupport {
  if (!env.isSecureContext) return 'insecure'
  if (!env.getUserMedia || !env.MediaRecorder || !pickMimeType(env)) return 'unsupported'
  return 'supported'
}

/** What getUserMedia's failure means for the visitor. */
export function microphoneErrorKind(error: unknown): VoiceErrorKind {
  const name = (error as { name?: unknown } | null)?.name
  switch (name) {
    case 'NotAllowedError':
    case 'PermissionDeniedError':
      return 'permission-denied'
    case 'SecurityError':
      return 'insecure'
    case 'NotFoundError':
    case 'DevicesNotFoundError':
    case 'OverconstrainedError':
      return 'no-microphone'
    case 'NotReadableError':
    case 'TrackStartError':
    case 'AbortError':
      return 'microphone-busy'
    default:
      return 'failed'
  }
}

export type RecorderState = 'idle' | 'starting' | 'recording' | 'stopping'

export interface VoiceRecorder {
  readonly state: RecorderState
  start(): Promise<void>
  stop(): Promise<Recording>
  cancel(): void
}

export interface VoiceRecorderOptions {
  maxMs?: number
  minMs?: number
  /** Called when the time limit is reached; the caller then stops (and sends) the recording. */
  onLimitReached?: () => void
  /**
   * Read-only: the microphone level from the existing meter while recording, 0 (silent) to 1
   * (LEVEL_FULL_SCALE or louder), about ten times a second, and 0 when the microphone is
   * released. Nothing about the recording depends on it; errors it throws are ignored.
   */
  onLevel?: (level: number) => void
}

/** Microphone level (RMS) reported as 1 by onLevel: ordinary speech reaches it. */
export const LEVEL_FULL_SCALE = 0.15

export function createVoiceRecorder(env: VoiceEnvironment, options: VoiceRecorderOptions = {}): VoiceRecorder {
  const maxMs = options.maxMs ?? MAX_RECORDING_MS
  const minMs = options.minMs ?? MIN_RECORDING_MS

  let state: RecorderState = 'idle'
  let stream: StreamLike | null = null
  let recorder: RecorderLike | null = null
  let context: AudioContextLike | null = null
  let chunks: Blob[] = []
  let startedAt = 0
  let peakLevel: number | null = null
  let voicedSamples = 0
  let limitTimer: unknown = null
  let levelTimer: unknown = null
  /** Bumped by cancel(), so a start() still waiting for permission knows to give up. */
  let generation = 0

  function clearTimers() {
    if (limitTimer !== null) env.clearTimeout(limitTimer)
    if (levelTimer !== null) env.clearInterval(levelTimer)
    limitTimer = levelTimer = null
  }

  /** Stops every microphone track and closes the level meter. Safe to call more than once. */
  function reportLevel(value: number) {
    try {
      options.onLevel?.(value)
    } catch {
      // the level is for show only: recording carries on
    }
  }

  function release() {
    clearTimers()
    if (stream) reportLevel(0)
    for (const track of stream?.getTracks() ?? []) {
      try {
        track.stop()
      } catch {
        // already stopped
      }
    }
    stream = null
    const closing = context
    context = null
    closing?.close().catch(() => {})
  }

  function startLevelMeter(source: StreamLike) {
    peakLevel = null
    voicedSamples = 0
    if (!env.AudioContext) return
    try {
      context = new env.AudioContext()
      const analyser = context.createAnalyser()
      analyser.fftSize = 1024
      context.createMediaStreamSource(source).connect(analyser)
      const buffer = new Float32Array(analyser.fftSize)
      peakLevel = 0
      levelTimer = env.setInterval(() => {
        analyser.getFloatTimeDomainData(buffer)
        let sum = 0
        for (const sample of buffer) sum += sample * sample
        const level = Math.sqrt(sum / buffer.length)
        peakLevel = Math.max(peakLevel ?? 0, level)
        if (level >= SPEECH_RMS) voicedSamples++
        reportLevel(Math.min(1, level / LEVEL_FULL_SCALE))
      }, LEVEL_SAMPLE_MS)
    } catch {
      // Without a level meter silence is left to the backend to detect
      peakLevel = null
      const closing = context
      context = null
      closing?.close().catch(() => {})
    }
  }

  async function start(): Promise<void> {
    if (state !== 'idle') throw new VoiceError('busy')
    const support = voiceSupport(env)
    if (support !== 'supported') throw new VoiceError(support)
    const mimeType = pickMimeType(env)!
    const mine = ++generation
    state = 'starting'
    let granted: StreamLike
    try {
      granted = await env.getUserMedia!({
        audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 },
        video: false,
      })
    } catch (error) {
      if (mine === generation) state = 'idle'
      throw new VoiceError(microphoneErrorKind(error))
    }
    stream = granted
    if (mine !== generation) {
      // Cancelled while the permission prompt was open: release at once
      release()
      throw new VoiceError('cancelled')
    }
    try {
      try {
        recorder = new env.MediaRecorder!(granted, { mimeType, audioBitsPerSecond: AUDIO_BITS_PER_SECOND })
      } catch {
        recorder = new env.MediaRecorder!(granted, { mimeType }) // some browsers refuse the bitrate
      }
      chunks = []
      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) chunks.push(event.data)
      }
      recorder.start()
    } catch {
      recorder = null
      release()
      state = 'idle'
      throw new VoiceError('failed')
    }
    startedAt = env.now()
    startLevelMeter(granted)
    limitTimer = env.setTimeout(() => {
      limitTimer = null
      if (options.onLimitReached) options.onLimitReached()
      else cancel()
    }, maxMs)
    state = 'recording'
  }

  async function stop(): Promise<Recording> {
    if (state !== 'recording' || !recorder) {
      cancel()
      throw new VoiceError('too-short')
    }
    state = 'stopping'
    const mine = generation // cancel() while stopping throws the recording away
    clearTimers()
    const durationMs = Math.min(env.now() - startedAt, maxMs)
    const active = recorder
    recorder = null
    const peak = peakLevel
    const voicedMs = peak === null ? null : voicedSamples * LEVEL_SAMPLE_MS
    try {
      await new Promise<void>((resolve, reject) => {
        active.onstop = () => resolve()
        active.onerror = () => reject(new VoiceError('failed'))
        if (active.state === 'inactive') resolve()
        else active.stop()
      })
    } finally {
      active.onstop = active.onerror = null
      if (mine === generation) {
        release()
        state = 'idle'
      }
    }
    if (mine !== generation) throw new VoiceError('cancelled')
    const blob = new Blob(chunks, { type: active.mimeType || pickMimeType(env) || '' })
    chunks = []
    if (durationMs < minMs) throw new VoiceError('too-short')
    if (peak !== null && peak < SILENCE_RMS) throw new VoiceError('silent')
    if (blob.size === 0) throw new VoiceError('failed')
    return { blob, mimeType: blob.type, durationMs, voicedMs }
  }

  function cancel(): void {
    generation++
    const active = recorder
    recorder = null
    if (active) {
      active.ondataavailable = active.onstop = active.onerror = null
      try {
        if (active.state !== 'inactive') active.stop()
      } catch {
        // already stopped
      }
    }
    chunks = []
    release()
    state = 'idle'
  }

  return {
    get state() {
      return state
    },
    start,
    stop,
    cancel,
  }
}
