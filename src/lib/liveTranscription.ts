/*
 * Live captions while the visitor speaks, from the browser's own speech recognition (the Web
 * Speech API's SpeechRecognition, prefixed webkitSpeechRecognition in Chrome, Edge and Safari).
 *
 * The captions are for display only. The recording made at the same time (voiceRecorder) is
 * what is sent, and the Groq transcript that comes back with the answer is authoritative: it
 * replaces the caption, and only it is used as the question. Caption text is never sent
 * anywhere by Vectoria, and never submitted as a question, so a question can't be sent twice.
 *
 * Support varies, so captions are an extra that may silently stop:
 * - Firefox has no SpeechRecognition: no captions, the recording works as before.
 * - iOS and iPadOS: captions are off. Their recognition competes with the recording for the
 *   microphone, which can silence the recording itself.
 * - Chrome and Edge run recognition on their makers' online services (the privacy notice says
 *   so); Safari on macOS uses Apple's.
 * - Any recognition error (permission, network, service unavailable) stops the captions for
 *   the rest of the visit; the recording is never affected.
 *
 * Browser APIs are passed in, so all of this can be tested without a browser.
 */

export interface RecognitionAlternativeLike {
  transcript: string
}

export interface RecognitionResultLike {
  readonly isFinal: boolean
  readonly length: number
  readonly [index: number]: RecognitionAlternativeLike
}

export interface RecognitionEventLike {
  readonly resultIndex: number
  readonly results: { readonly length: number; readonly [index: number]: RecognitionResultLike }
}

export interface RecognitionLike {
  lang: string
  continuous: boolean
  interimResults: boolean
  maxAlternatives: number
  onresult: ((event: RecognitionEventLike) => void) | null
  onerror: ((event: { error?: string }) => void) | null
  onend: (() => void) | null
  start(): void
  stop(): void
  abort(): void
}

export interface LiveEnvironment {
  Recognition?: new () => RecognitionLike
  /** iPhone, iPad or iPod (including iPadOS presenting itself as a Mac). */
  appleMobile: boolean
}

export function browserLiveEnvironment(): LiveEnvironment {
  const g = globalThis as unknown as {
    SpeechRecognition?: new () => RecognitionLike
    webkitSpeechRecognition?: new () => RecognitionLike
    navigator?: { userAgent?: string; platform?: string; maxTouchPoints?: number }
  }
  const nav = g.navigator
  const appleMobile =
    /iPad|iPhone|iPod/.test(nav?.userAgent ?? '') || (nav?.platform === 'MacIntel' && (nav?.maxTouchPoints ?? 0) > 1)
  return { Recognition: g.SpeechRecognition ?? g.webkitSpeechRecognition, appleMobile }
}

/** Whether live captions can be offered here at all. */
export function liveCaptionsSupported(env: LiveEnvironment): boolean {
  return Boolean(env.Recognition) && !env.appleMobile
}

export interface LiveTranscript {
  /** Words the recogniser has settled on. */
  final: string
  /** Words it may still change. */
  interim: string
}

export const EMPTY_TRANSCRIPT: LiveTranscript = { final: '', interim: '' }

export function transcriptText(transcript: LiveTranscript): string {
  return [transcript.final, transcript.interim].filter(Boolean).join(' ').trim()
}

/** Errors after which recognition is not tried again in this visit. */
const FATAL_ERRORS = new Set(['not-allowed', 'service-not-allowed', 'audio-capture', 'network', 'language-not-supported', 'bad-grammar'])
/** How often a recogniser that ends by itself mid-recording is restarted (Chrome stops after silences). */
const MAX_RESTARTS = 3

export interface LiveTranscriber {
  /** Whether captions can run in this browser and visit (false after a fatal error). */
  readonly available: boolean
  readonly listening: boolean
  readonly transcript: LiveTranscript
  /** Begins captioning, from empty. Returns false when captions are unavailable. */
  start(): boolean
  /** Ends captioning, keeping the words heard so far (late final results still arrive). */
  stop(): void
  /** Ends captioning at once and discards nothing already shown; no more updates. */
  abort(): void
}

export function createLiveTranscriber(
  env: LiveEnvironment,
  onUpdate: (transcript: LiveTranscript) => void,
  lang = 'en-US',
): LiveTranscriber {
  let available = liveCaptionsSupported(env)
  let recogniser: RecognitionLike | null = null
  let listening = false
  let wanted = false // the visitor is still speaking: a recogniser that ends early is restarted
  let restarts = 0
  /** Final words from earlier recogniser sessions in this recording (a restart starts afresh). */
  let carried = ''
  let transcript: LiveTranscript = EMPTY_TRANSCRIPT
  /** Bumped by every start and abort, so a stale recogniser's events are ignored. */
  let generation = 0

  const join = (...parts: string[]) => parts.map((part) => part.trim()).filter(Boolean).join(' ')

  function publish(next: LiveTranscript) {
    if (next.final === transcript.final && next.interim === transcript.interim) return
    transcript = next
    onUpdate(next)
  }

  function open(mine: number) {
    const instance = new env.Recognition!()
    instance.lang = lang
    instance.continuous = true
    instance.interimResults = true
    instance.maxAlternatives = 1
    instance.onresult = (event) => {
      if (mine !== generation) return
      let final = ''
      let interim = ''
      for (let i = 0; i < event.results.length; i++) {
        const result = event.results[i]
        const words = result?.[0]?.transcript ?? ''
        if (result.isFinal) final = join(final, words)
        else interim = join(interim, words)
      }
      publish({ final: join(carried, final), interim: interim.trim() })
    }
    instance.onerror = (event) => {
      if (mine !== generation) return
      if (event?.error && FATAL_ERRORS.has(event.error)) {
        available = false // the recording carries on without captions
        wanted = false
      }
    }
    instance.onend = () => {
      if (mine !== generation) return
      // Interim words become what was heard; anything after this starts a new session
      carried = join(transcript.final, transcript.interim)
      publish({ final: carried, interim: '' })
      if (wanted && available && restarts < MAX_RESTARTS) {
        restarts++
        try {
          instance.start()
          return
        } catch {
          // could not restart: captions stop here
        }
      }
      listening = false
      recogniser = null
    }
    recogniser = instance
    instance.start()
  }

  return {
    get available() {
      return available
    },
    get listening() {
      return listening
    },
    get transcript() {
      return transcript
    },
    start() {
      if (recogniser) this.abort()
      transcript = EMPTY_TRANSCRIPT
      carried = ''
      restarts = 0
      if (!available) return false
      const mine = ++generation
      wanted = true
      try {
        open(mine)
        listening = true
        return true
      } catch {
        available = false
        wanted = false
        recogniser = null
        return false
      }
    },
    stop() {
      wanted = false
      try {
        recogniser?.stop()
      } catch {
        // already stopped
      }
    },
    abort() {
      generation++
      wanted = false
      listening = false
      const instance = recogniser
      recogniser = null
      if (instance) {
        instance.onresult = instance.onerror = instance.onend = null
        try {
          instance.abort()
        } catch {
          // already stopped
        }
      }
    },
  }
}
