/*
 * Vectoria's spoken answers, with the browser's own speech synthesis.
 *
 * Vectoria speaks with Microsoft Zira, the voice of the original Windows Vectoria (pyttsx3 on
 * SAPI5, the first voice named "Zira", rate 175), whenever this browser offers it: Edge,
 * Chrome and Firefox on Windows do. Otherwise it falls back, deterministically (chooseVoice),
 * to another Microsoft English female voice, then any other English female voice, preferring
 * US English, then British, then other English. Browsers don't say which voices are female, so
 * that is read from the voice names the major platforms use. The voice actually chosen is
 * reported (onVoiceChosen), and never described as Zira when it isn't. Once a voice has
 * spoken, later answers keep it.
 *
 * Answers are spoken a sentence at a time: Chrome stops long utterances after about fifteen
 * seconds. Voices load asynchronously in some browsers, so they are chosen again when they
 * arrive ("voiceschanged"), and an answer due before any voice has loaded waits briefly for
 * them rather than starting in the browser's default voice. iOS speaks only after a user
 * gesture, so prime() is called from the click: a silent utterance unlocks speech for the
 * answer that follows.
 *
 * Browser APIs are passed in, so all of this can be tested without a browser.
 */

export interface VoiceLike {
  lang: string
  localService?: boolean
  default?: boolean
  name?: string
  voiceURI?: string
}

export interface UtteranceLike {
  text: string
  lang: string
  voice: VoiceLike | null
  volume: number
  rate: number
  pitch: number
  onend: (() => void) | null
  onerror: ((event: { error?: string }) => void) | null
  /** Word and sentence boundaries, where the browser and voice report them. */
  onboundary?: ((event: { name?: string; charIndex?: number }) => void) | null
}

export interface SynthesisLike {
  speak(utterance: UtteranceLike): void
  cancel(): void
  getVoices(): VoiceLike[]
  addEventListener?(type: 'voiceschanged', listener: () => void): void
  removeEventListener?(type: 'voiceschanged', listener: () => void): void
  /** Older engines (some Safari versions) offer only the property. */
  onvoiceschanged?: (() => void) | null
}

export interface SpeechEnvironment {
  synthesis?: SynthesisLike
  Utterance?: new (text: string) => UtteranceLike
  setTimeout?: (handler: () => void, ms: number) => unknown
  clearTimeout?: (handle: unknown) => void
}

export function browserSpeech(): SpeechEnvironment {
  const g = globalThis as unknown as {
    speechSynthesis?: SynthesisLike
    SpeechSynthesisUtterance?: new (text: string) => UtteranceLike
  }
  return {
    synthesis: g.speechSynthesis,
    Utterance: g.SpeechSynthesisUtterance,
    setTimeout: (handler, ms) => globalThis.setTimeout(handler, ms),
    clearTimeout: (handle) => globalThis.clearTimeout(handle as ReturnType<typeof setTimeout>),
  }
}

/*
 * Pace. The original set pyttsx3's rate to 175 words a minute. pyttsx3's SAPI5 driver turns
 * that into SAPI's own -10..10 scale as int(log(175 / 156.63, 1.11)) = 1 (Zira isn't in its
 * table, so it uses MSMary's constants): one step faster than Zira's normal speed, about 1.11
 * times. Browser speech rate 1 is the voice's normal speed, so Zira gets 1.1. Other voices keep
 * their own normal speed. Pitch is never changed, as in the original.
 */
export const ZIRA_RATE = 1.1
export const SPEECH_RATE = 1
export const SPEECH_PITCH = 1
/** How long an answer waits for voices that haven't loaded yet before using the default. */
export const VOICE_WAIT_MS = 750

/** Longest piece spoken in one utterance. */
export const MAX_UTTERANCE_CHARS = 200

/** The text as sentences, each short enough to be spoken in one go. */
export function splitSentences(text: string, maxLength: number = MAX_UTTERANCE_CHARS): string[] {
  const sentences = text
    .replace(/\s+/g, ' ')
    .trim()
    .split(/(?<=[.!?])\s+/)
    .filter(Boolean)
  const pieces: string[] = []
  for (const sentence of sentences) {
    if (sentence.length <= maxLength) {
      pieces.push(sentence)
      continue
    }
    // A long sentence: break at commas, then at spaces, never mid-word if avoidable
    let rest = sentence
    while (rest.length > maxLength) {
      const window = rest.slice(0, maxLength + 1)
      let cut = Math.max(window.lastIndexOf(', '), window.lastIndexOf('; '))
      if (cut > maxLength / 3) cut += 1
      else cut = window.lastIndexOf(' ')
      if (cut <= 0) cut = maxLength
      pieces.push(rest.slice(0, cut).trim())
      rest = rest.slice(cut).trim()
    }
    if (rest) pieces.push(rest)
  }
  return pieces
}

/*
 * Voice names by gender, as the major platforms ship them: Windows and Edge ("Microsoft Heera",
 * "Microsoft Neerja Online (Natural)"), Chrome ("Google UK English Female"), macOS and iOS
 * ("Veena", "Serena", "Samantha") and Android. A voice that matches neither list is "unknown".
 */
const FEMALE_NAMES = [
  // Indian English
  'heera', 'neerja', 'veena', 'isha', 'aditi', 'raveena', 'kajal',
  // British (and other UK and Commonwealth) English
  'hazel', 'susan', 'libby', 'sonia', 'mia', 'abbi', 'bella', 'hollie', 'olivia', 'kate',
  'serena', 'stephanie', 'martha', 'amy', 'emma', 'fiona', 'moira', 'karen', 'tessa', 'catherine',
  'natasha', 'clara', 'emily', 'sienna',
  // American English
  'zira', 'aria', 'jenny', 'michelle', 'ava', 'samantha', 'allison', 'victoria', 'zoe',
  'nicky', 'joanna', 'kendra', 'kimberly', 'salli', 'sara', 'nancy', 'jane', 'elizabeth',
  'ashley', 'cora', 'monica', 'amber', 'ruth', 'danielle',
]
const MALE_NAMES = [
  'prabhat', 'rishi', 'ravi', 'prakash', 'david', 'mark', 'george', 'ryan', 'guy', 'daniel', 'arthur',
  'oliver', 'alex', 'fred', 'tom', 'aaron', 'evan', 'nathan', 'lee', 'gordon', 'james', 'thomas',
  'brian', 'christopher', 'eric', 'roger', 'steffan', 'william', 'liam', 'connor', 'matthew',
  'joey', 'kevin', 'russell', 'andrew', 'davis', 'tony', 'jason', 'reed', 'rocko',
]
/** Children's voices (Edge's Ana and Maisie, for example): not for a professional assistant. */
const CHILD_NAMES = ['ana', 'maisie', 'ivy', 'justin']
const CHILD = new RegExp(`\\b(?:${CHILD_NAMES.join('|')})\\b`, 'i')
const FEMALE = new RegExp(`\\b(?:female|${FEMALE_NAMES.join('|')})\\b`, 'i')
const MALE = new RegExp(`\\b(?:male|${MALE_NAMES.join('|')})\\b`, 'i')
/** Chrome's "Google US English" is a female voice, though its name doesn't say so. */
const FEMALE_EXACT = new Set(['google us english'])

/** Microsoft Zira, in any of its forms ("Microsoft Zira Desktop - English (United States)",
 * "Microsoft Zira - English (United States)"). */
const ZIRA = /\bzira\b/i

export function isZira(voice: VoiceLike | null | undefined): boolean {
  return Boolean(voice && ZIRA.test(voice.name ?? ''))
}

export type VoiceGender = 'female' | 'male' | 'child' | 'unknown'

export function voiceGender(voice: VoiceLike): VoiceGender {
  const name = (voice.name ?? '').trim()
  if (CHILD.test(name)) return 'child'
  if (FEMALE_EXACT.has(name.toLowerCase()) || FEMALE.test(name)) return 'female'
  if (MALE.test(name)) return 'male'
  return 'unknown'
}

/** en-US first (Zira's), then en-GB, then any other English; null for other languages. */
export function languageRank(lang: string | undefined): number | null {
  const tag = (lang ?? '').replace(/_/g, '-').toLowerCase()
  if (!tag.startsWith('en')) return null
  if (tag.startsWith('en-us')) return 0
  if (tag.startsWith('en-gb')) return 1
  return 2
}

/** Natural (neural) voices sound best; Google's network voices next; the rest after. */
export function naturalness(voice: VoiceLike): number {
  const name = voice.name ?? ''
  if (/natural|neural|wavenet|premium|enhanced/i.test(name)) return 0
  if (/\bonline\b|google/i.test(name)) return 1
  return 2
}

/**
 * How close a voice is to the original: 0 Microsoft Zira, 1 another Microsoft English female
 * voice, 2 any other English female voice, then voices of unknown gender (3), children's
 * voices (4) and male voices (5).
 */
export function voiceTier(voice: VoiceLike): number {
  if (isZira(voice)) return 0
  const gender = voiceGender(voice)
  if (gender === 'female') return /\bmicrosoft\b/i.test(voice.name ?? '') ? 1 : 2
  return { unknown: 3, child: 4, male: 5 }[gender]
}

/** Among Zira's forms, the SAPI5 desktop voice the original used comes first. */
const ziraForm = (voice: VoiceLike) => (isZira(voice) && /\bdesktop\b/i.test(voice.name ?? '') ? 0 : 1)

/**
 * Vectoria's voice: Microsoft Zira if this browser has it (US English and the desktop form
 * first), else another Microsoft English female voice, else any English female voice, else
 * voices of unknown gender, children's and male voices, in that order. Within each: US English,
 * then British, then other English (Indian English has no preference), natural voices first,
 * then by name, so the same voices always give the same choice. Null when there is no English
 * voice at all (the browser's default is used then).
 */
export function chooseVoice(voices: VoiceLike[]): VoiceLike | null {
  const ranked = voices
    .map((voice) => ({ voice, language: languageRank(voice.lang) }))
    .filter((entry): entry is { voice: VoiceLike; language: number } => entry.language !== null)
    .map(({ voice, language }) => ({
      voice,
      key: [voiceTier(voice), language, ziraForm(voice), naturalness(voice), voice.localService ? 0 : 1],
      name: `${voice.name ?? ''}\u0000${voice.voiceURI ?? ''}`.toLowerCase(),
    }))
    .sort((a, b) => {
      for (let i = 0; i < a.key.length; i++) if (a.key[i] !== b.key[i]) return a.key[i] - b.key[i]
      return a.name < b.name ? -1 : a.name > b.name ? 1 : 0
    })
  return ranked[0]?.voice ?? null
}

/** What was chosen, for checking in development: never says Zira unless it is Zira. */
export interface VoiceChoice {
  voice: VoiceLike | null
  zira: boolean
  description: string
}

export function describeChoice(voice: VoiceLike | null): VoiceChoice {
  if (!voice) {
    return { voice, zira: false, description: "Browser's default voice (no English voice found; Microsoft Zira is not available)" }
  }
  const label = `"${voice.name ?? 'unnamed voice'}" (${voice.lang || 'no language'})`
  return isZira(voice)
    ? { voice, zira: true, description: `Microsoft Zira: ${label}` }
    : { voice, zira: false, description: `Fallback, Microsoft Zira is not available: ${label}` }
}

export interface SpeechOptions {
  /** Called when a voice is chosen, and again whenever the choice changes. */
  onVoiceChosen?: (choice: VoiceChoice) => void
  /**
   * Read-only: a word of the answer being spoken has begun, where the browser and voice report
   * word boundaries (Edge and Chrome with local voices such as Zira, Safari, Firefox; not
   * Chrome's online Google voices). Timing only: browsers give no access to the speech audio.
   * Nothing about speaking depends on it; errors it throws are ignored.
   */
  onBoundary?: () => void
}

const sameVoice = (a: VoiceLike, b: VoiceLike) =>
  a === b || (a.name === b.name && a.lang === b.lang && (a.voiceURI ?? '') === (b.voiceURI ?? ''))

export interface SpeechOutput {
  readonly supported: boolean
  readonly speaking: boolean
  /** The voice answers are spoken with; null until one is chosen (or none is English). */
  readonly voice: VoiceLike | null
  /** Unlocks speech where a user gesture is needed (iOS); call from a click. */
  prime(): void
  /** Speaks `text`, replacing anything being spoken; `onEnd` runs once, when it finishes or stops. */
  speak(text: string, onEnd?: () => void): void
  cancel(): void
  /** Stops listening for voices; call when the component goes away. */
  dispose(): void
}

export function createSpeechOutput(env: SpeechEnvironment, options: SpeechOptions = {}): SpeechOutput {
  const { synthesis, Utterance } = env
  const supported = Boolean(synthesis && Utterance)
  const later = env.setTimeout ?? ((handler: () => void, ms: number) => globalThis.setTimeout(handler, ms))
  const stopTimer = env.clearTimeout ?? ((handle: unknown) => globalThis.clearTimeout(handle as ReturnType<typeof setTimeout>))
  let voice: VoiceLike | null = null
  /** Set once a voice has spoken: later answers keep it while it is still available. */
  let locked = false
  let primed = false
  let speaking = false
  /** Bumped by every speak() and cancel(), so a stale utterance's end is ignored. */
  let generation = 0
  let finish: (() => void) | null = null
  /** An answer waiting for voices to load: spoken when they arrive, or after VOICE_WAIT_MS. */
  let waiting: { mine: number; pieces: string[]; timer: unknown } | null = null

  const voices = (): VoiceLike[] => {
    try {
      return synthesis?.getVoices() ?? []
    } catch {
      return []
    }
  }

  /** The voice last reported to onVoiceChosen; undefined until voices are known. */
  let reported: VoiceLike | null | undefined
  const refreshVoice = () => {
    const available = voices()
    // Keep the voice that has been speaking, as long as it is still there
    if (locked && voice && available.some((candidate) => sameVoice(candidate, voice!))) return
    voice = chooseVoice(available)
    locked = false
    if (available.length) report() // before voices load there is nothing to choose from yet
  }

  /** Tells onVoiceChosen about the voice in use, once per change. */
  function report() {
    const changed =
      reported === undefined || (reported === null ? voice !== null : voice === null || !sameVoice(reported, voice))
    if (!changed) return
    reported = voice
    options.onVoiceChosen?.(describeChoice(voice))
  }

  const onVoicesChanged = () => {
    refreshVoice()
    if (waiting && voices().length) flush()
  }

  // Voices that load late: the event where there is one, the property otherwise
  let previousHandler: (() => void) | null | undefined
  const usesProperty = supported && !synthesis!.addEventListener && 'onvoiceschanged' in synthesis!
  if (supported) {
    refreshVoice()
    if (synthesis!.addEventListener) synthesis!.addEventListener('voiceschanged', onVoicesChanged)
    else if (usesProperty) {
      previousHandler = synthesis!.onvoiceschanged
      synthesis!.onvoiceschanged = onVoicesChanged
    }
  }

  function utterance(text: string): UtteranceLike {
    const spoken = new Utterance!(text)
    spoken.voice = voice
    spoken.lang = voice?.lang ?? 'en-US'
    spoken.rate = isZira(voice) ? ZIRA_RATE : SPEECH_RATE
    spoken.pitch = SPEECH_PITCH
    spoken.volume = 1
    return spoken
  }

  function end(mine: number) {
    if (mine !== generation) return
    speaking = false
    const done = finish
    finish = null
    done?.()
  }

  function clearWaiting() {
    if (waiting) stopTimer(waiting.timer)
    waiting = null
  }

  function cancel() {
    if (!supported) return
    const wasSpeaking = speaking
    generation++
    speaking = false
    clearWaiting()
    const done = finish
    finish = null
    try {
      synthesis!.cancel()
    } catch {
      // nothing was speaking
    }
    if (wasSpeaking) done?.()
  }

  /** Speaks the waiting answer (or the given one) with the chosen voice. */
  function say(mine: number, pieces: string[]) {
    if (mine !== generation) return
    if (!voice) refreshVoice()
    if (voice) locked = true // later answers keep this voice
    report() // even the browser's default, when no voice ever loaded
    pieces.forEach((piece, index) => {
      const spoken = utterance(piece)
      const last = index === pieces.length - 1
      spoken.onend = last ? () => end(mine) : null
      // Word timing for the orb, from the answer still being spoken only
      spoken.onboundary = (event) => {
        if (mine !== generation || (event?.name && event.name !== 'word')) return
        try {
          options.onBoundary?.()
        } catch {
          // for show only: speech carries on
        }
      }
      // An error stops the answer; "interrupted" and "canceled" come from cancel() itself
      spoken.onerror = (event) => {
        if (event?.error === 'interrupted' || event?.error === 'canceled') return
        if (mine === generation) {
          try {
            synthesis!.cancel()
          } catch {
            // already stopped
          }
        }
        end(mine)
      }
      synthesis!.speak(spoken)
    })
  }

  function flush() {
    const pending = waiting
    clearWaiting()
    if (pending) say(pending.mine, pending.pieces)
  }

  return {
    supported,
    get speaking() {
      return speaking
    },
    get voice() {
      return voice
    },
    prime() {
      if (!supported || primed) return
      primed = true
      try {
        const silent = new Utterance!(' ')
        silent.volume = 0
        synthesis!.speak(silent)
      } catch {
        // priming is best effort
      }
    },
    speak(text, onEnd) {
      if (!supported) {
        onEnd?.()
        return
      }
      cancel()
      const pieces = splitSentences(text)
      if (!pieces.length) {
        onEnd?.()
        return
      }
      const mine = ++generation
      speaking = true
      finish = onEnd ?? null
      if (!voice) refreshVoice()
      const canHearOfVoices = Boolean(synthesis!.addEventListener) || usesProperty
      if (!voice && !voices().length && canHearOfVoices) {
        // No voice has loaded yet (Chrome loads them asynchronously): wait briefly for them
        waiting = { mine, pieces, timer: later(flush, VOICE_WAIT_MS) }
        return
      }
      say(mine, pieces)
    },
    cancel,
    dispose() {
      cancel()
      if (synthesis?.removeEventListener) synthesis.removeEventListener('voiceschanged', onVoicesChanged)
      else if (usesProperty && synthesis!.onvoiceschanged === onVoicesChanged) synthesis!.onvoiceschanged = previousHandler ?? null
    },
  }
}
