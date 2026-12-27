/*
 * The console's state, as pure functions so it can be tested without a browser. It keeps
 * only the latest question and answer: never a transcript.
 *
 * Voice questions add a "recording" status and mark their states with source "voice"; typed
 * questions keep exactly the states they always had. One question at a time: nothing can be
 * typed and sent while recording or while an answer is pending, and nothing recorded then.
 */

import type { OrbActivity } from '../../lib/orbActivity'
import type { OrbScreen } from '../../lib/vectoriaInteraction'

export type ConsoleStatus = 'ready' | 'recording' | 'thinking' | 'answered' | 'failed'

export interface ConsoleError {
  message: string
  /** When asking again becomes possible (ms since the epoch), from Retry-After; null for now. */
  retryAt: number | null
  /** Whether the same question may be asked again (not for a question that was refused). */
  retryable: boolean
}

/**
 * A gentle wait, when the server asks for one (429, or 503 with Retry-After). Unlike an error it
 * replaces nothing: the previous question and answer stay in view.
 */
export interface ConsoleNotice {
  message: string
  /** When asking again becomes possible (ms since the epoch). */
  until: number
}

/** The question and answer on show, as kept across a refused request. */
export interface Exchange {
  question: string
  answer: string
  source?: 'voice'
}

export interface ConsoleState {
  status: ConsoleStatus
  question: string
  answer: string
  error: ConsoleError | null
  /** The answer has only just arrived: the orb shows it is responding. */
  fresh: boolean
  /** Present for a voice question: its question is the transcript, once it is known. */
  source?: 'voice'
  /** Present while the server asks the visitor to wait. */
  notice?: ConsoleNotice
}

export type ConsoleAction =
  | { type: 'submit'; question: string }
  | { type: 'answer'; answer: string }
  | { type: 'fail'; error: ConsoleError }
  | { type: 'settle' }
  | { type: 'record' }
  | { type: 'cancel-recording' }
  | { type: 'submit-voice' }
  | { type: 'voice-answer'; transcript: string; answer: string }
  | { type: 'voice-error'; error: ConsoleError }
  | { type: 'rate-limited'; notice: ConsoleNotice; previous: Exchange }
  | { type: 'clear-notice' }

export const initialConsoleState: ConsoleState = {
  status: 'ready',
  question: '',
  answer: '',
  error: null,
  fresh: false,
}

export function consoleReducer(state: ConsoleState, action: ConsoleAction): ConsoleState {
  switch (action.type) {
    case 'submit':
      // A new question replaces the last exchange entirely
      return { status: 'thinking', question: action.question, answer: '', error: null, fresh: false }
    case 'answer':
      if (state.status !== 'thinking') return state
      return { ...state, status: 'answered', answer: action.answer, error: null, fresh: true }
    case 'fail':
      if (state.status !== 'thinking') return state
      return { ...state, status: 'failed', answer: '', error: action.error, fresh: false }
    case 'settle':
      return state.fresh ? { ...state, fresh: false } : state
    case 'record':
      // The last exchange stays in view while recording; a new one replaces it once sent
      if (state.status === 'thinking' || state.status === 'recording') return state
      return { ...withoutNotice(state), status: 'recording', error: null, fresh: false }
    case 'cancel-recording':
      if (state.status !== 'recording') return state
      return { ...state, status: state.answer ? 'answered' : 'ready' }
    case 'submit-voice':
      // From a finished recording, or to send the same recording again after a failure
      if (state.status !== 'recording' && state.status !== 'failed') return state
      return { status: 'thinking', question: '', answer: '', error: null, fresh: false, source: 'voice' }
    case 'voice-answer':
      if (state.status !== 'thinking' || state.source !== 'voice') return state
      return { ...state, status: 'answered', question: action.transcript, answer: action.answer, fresh: true }
    case 'voice-error':
      // A recording that could not be made or sent: nothing reached the backend
      if (state.status === 'thinking') return state
      return { status: 'failed', question: '', answer: '', error: action.error, fresh: false, source: 'voice' }
    case 'rate-limited': {
      // The request was refused before anything was asked: back to what was on show, with a
      // quiet note about the wait instead of an error
      if (state.status !== 'thinking') return state
      const { question, answer, source } = action.previous
      return {
        status: answer ? 'answered' : 'ready',
        question,
        answer,
        error: null,
        fresh: false,
        ...(source ? { source } : {}),
        notice: action.notice,
      }
    }
    case 'clear-notice':
      return withoutNotice(state)
  }
}

function withoutNotice(state: ConsoleState): ConsoleState {
  if (!state.notice) return state
  const copy = { ...state }
  delete copy.notice
  return copy
}

/**
 * What the orb shows for the console's state; `speaking` while an answer is being spoken.
 * Typing a question keeps the idle look: "listening" means the microphone is recording.
 */
export function activityFor(state: ConsoleState, speaking: boolean = false): OrbActivity {
  if (state.status === 'thinking') return 'thinking'
  if (state.status === 'recording') return 'listening'
  if (speaking) return 'responding'
  if (state.status === 'answered' && state.fresh) return 'responding'
  return 'idle'
}

/** Seconds left before asking again is allowed; 0 when it is allowed now. */
export function secondsToWait(state: ConsoleState, now: number): number {
  const retryAt = state.error?.retryAt ?? state.notice?.until
  return retryAt ? Math.max(0, Math.ceil((retryAt - now) / 1000)) : 0
}

/** Whether a new question may be sent now. */
export function canAsk(state: ConsoleState, draft: string, now: number): boolean {
  return (
    state.status !== 'thinking' &&
    state.status !== 'recording' &&
    draft.trim().length > 0 &&
    secondsToWait(state, now) === 0
  )
}

/** Whether a voice question may be started now: never during another question. */
export function canRecord(state: ConsoleState, now: number): boolean {
  return state.status !== 'thinking' && state.status !== 'recording' && secondsToWait(state, now) === 0
}

/** The voice question was sent and its transcript has not come back yet. */
export function isTranscribing(state: ConsoleState): boolean {
  return state.status === 'thinking' && state.source === 'voice' && !state.question
}

/**
 * Whether the last question may be asked again now. A voice question is retried by sending
 * the same recording again, so it needs `recordingAvailable`.
 */
export function canRetry(state: ConsoleState, now: number, recordingAvailable: boolean = false): boolean {
  if (state.status !== 'failed' || !state.error?.retryable || secondsToWait(state, now) !== 0) return false
  return state.source === 'voice' ? recordingAvailable : !!state.question
}

/** Shown only in the orb view, once the orb has formed, with the API configured, and not over the wall. */
export function consoleVisible(running: boolean, orbFormed: boolean, configured: boolean, wallOpen: boolean): boolean {
  return running && orbFormed && configured && !wallOpen
}

/**
 * What Escape does: while recording it cancels the recording (nothing is sent); from the
 * question field it only leaves the field (keeping what was typed); anywhere else it is the
 * scene's own Escape, back to the README.
 */
export function escapeIntent(
  inputFocused: boolean,
  recording: boolean = false,
): 'cancel-recording' | 'leave-input' | 'return-to-readme' {
  if (recording) return 'cancel-recording'
  return inputFocused ? 'leave-input' : 'return-to-readme'
}

/* --- Orb-first interaction ------------------------------------------------------------------
 * The orb is the main control: clicking it (or the microphone button, which mirrors it) starts
 * listening, sends what was said, or stops a spoken answer. Typing is secondary: the chat
 * opens only when asked for, or when voice cannot be used.
 */

/** The invitation shown above the orb, until the visitor's first click of each visit. */
export const ORB_HINT = "Click the orb to start talking. Click again when you're finished."

/**
 * Where a recording goes, shown with the microphone wherever voice is offered, so it is in view
 * before the first recording. It says only what Vectoria does: what Groq does with the audio is
 * governed by Groq's own terms, which this does not speak for.
 */
export const VOICE_DISCLOSURE =
  'When you use voice, your recording is sent to Groq for transcription. Vectoria does not store your audio.'

/** Added only when live captions are on: the browser's own speech recognition hears the visitor too. */
export const CAPTIONS_DISCLOSURE = "Live captions use your browser's speech recognition, which may send audio to its provider."

/** The voice disclosure for this console. */
export function voiceDisclosure(liveCaptions: boolean): string {
  return liveCaptions ? `${VOICE_DISCLOSURE} ${CAPTIONS_DISCLOSURE}` : VOICE_DISCLOSURE
}

/** What the recorder is doing, as the console sees it. */
export type RecorderPhase = 'idle' | 'starting' | 'recording' | 'stopping'

export type OrbAction =
  | 'start-recording'
  | 'stop-and-send'
  | 'cancel-recording' // still waiting for microphone permission
  | 'stop-speaking'
  | 'open-chat' // voice is not available here
  | 'none'

export interface OrbContext {
  /** Voice is offered and usable in this browser. */
  voiceAvailable: boolean
  recorder: RecorderPhase
  speaking: boolean
  now: number
}

/** What a click on the orb (or the microphone button) does now. */
export function orbAction(state: ConsoleState, context: OrbContext): OrbAction {
  if (state.status === 'recording') {
    if (context.recorder === 'starting') return 'cancel-recording'
    if (context.recorder === 'recording') return 'stop-and-send'
    return 'none' // stopping: the recording is on its way
  }
  if (state.status === 'thinking') return 'none'
  if (context.speaking) return 'stop-speaking'
  if (!context.voiceAvailable) return 'open-chat'
  return canRecord(state, context.now) ? 'start-recording' : 'none'
}

/**
 * The hint above the orb: shown from the start of each visit (Run Project) until the visitor
 * first clicks the orb (`dismissed`), and never after that in the visit. Not while a typed
 * question is being answered, while speaking, or during a requested wait.
 */
export function orbHint(state: ConsoleState, speaking: boolean, now = 0, dismissed = false): string | null {
  if (dismissed || speaking) return null
  if (state.status === 'recording' || state.status === 'thinking') return null
  if (secondsToWait(state, now) > 0) return null
  return ORB_HINT
}

/** What Vectoria is doing, in a word or two; null when it is not doing anything. */
export function statusLine(state: ConsoleState, recorder: RecorderPhase, speaking: boolean): string | null {
  if (state.status === 'recording') {
    if (recorder === 'starting') return 'Waiting for the microphone…'
    if (recorder === 'stopping') return 'Sending…'
    return 'Listening…'
  }
  if (isTranscribing(state)) return 'Transcribing…'
  if (state.status === 'thinking') return 'Thinking…'
  if (speaking) return 'Speaking…'
  return null
}

/* --- Sending recordings: never too short, never silent, never twice ------------------------- */

/** Shortest recording worth sending: a spoken question takes longer than this. */
export const MIN_USEFUL_MS = 1000
/** Least speech-level audio in a recording worth sending, when the level was measured. */
export const MIN_VOICED_MS = 300

export interface RecordingSummary {
  durationMs: number
  /** Speech-level audio, in ms; null when the browser could not measure it. */
  voicedMs: number | null
}

/**
 * Whether a finished recording is worth a request: every request counts against the visitor's
 * voice and question limits, even when nothing was said. Live captions that heard words are
 * taken as proof of speech even when the level meter disagrees (quiet microphones).
 */
export function submissionVerdict(recording: RecordingSummary, heardWords: boolean): 'submit' | 'too-short' | 'silent' {
  if (recording.durationMs < MIN_USEFUL_MS) return 'too-short'
  if (!heardWords && recording.voicedMs !== null && recording.voicedMs < MIN_VOICED_MS) return 'silent'
  return 'submit'
}

/**
 * One request at a time, and each recording sent once: a second click, a double event or a
 * late callback can't send it again. Only an explicit "Try again" resends a recording.
 */
export interface SubmissionGate {
  readonly busy: boolean
  /** True when `recording` may be sent now; the gate is then busy until `end`. */
  begin(recording: object, retry?: boolean): boolean
  end(): void
}

export function createSubmissionGate(): SubmissionGate {
  let busy = false
  const sent = new WeakSet<object>()
  return {
    get busy() {
      return busy
    },
    begin(recording, retry = false) {
      if (busy || (sent.has(recording) && !retry)) return false
      busy = true
      sent.add(recording)
      return true
    },
    end() {
      busy = false
    },
  }
}

/* --- Waits the server asks for --------------------------------------------------------------- */

/** A wait, roughly: never a ticking countdown, and never a long number of minutes. */
export function waitPhrase(seconds: number): string {
  if (seconds <= 10) return 'in a few seconds'
  if (seconds <= 90) return 'in about a minute'
  return 'a little later'
}

/** The quiet note for a refused request: friendly for rate limits, the server's words otherwise. */
export function noticeFor(kind: string, message: string, retryAfterSeconds: number, now: number): ConsoleNotice {
  const text = kind === 'rate-limited' ? `Vectoria needs a short pause. You can ask again ${waitPhrase(retryAfterSeconds)}.` : message
  return { message: text, until: now + retryAfterSeconds * 1000 }
}

/** The console's panel: whether the chat is open, and whether voice has been ruled out. */
export interface PanelState {
  chatOpen: boolean
  voiceBlocked: boolean
}

export type PanelAction = { type: 'toggle-chat' } | { type: 'open-chat' } | { type: 'block-voice' }

/** The chat starts closed, whatever happens with voice: it opens only when asked for. */
export function initialPanelState(voiceAvailable: boolean): PanelState {
  return { chatOpen: false, voiceBlocked: !voiceAvailable }
}

export function panelReducer(state: PanelState, action: PanelAction): PanelState {
  switch (action.type) {
    case 'toggle-chat':
      return { ...state, chatOpen: !state.chatOpen }
    case 'open-chat':
      return state.chatOpen ? state : { ...state, chatOpen: true }
    case 'block-voice':
      // Voice can't work here: the orb opens the chat from now on, and opens it now
      return { chatOpen: true, voiceBlocked: true }
  }
}

/**
 * What a microphone problem means for the panel: "block" when voice can never work in this
 * browser or page (the chat takes over), "offer-chat" when the visitor may fix it (permission,
 * a missing or busy microphone: the chat opens, and the orb still tries voice next time), and
 * "none" for problems with one recording (too short, silent).
 */
export function voiceFallback(kind: string): 'block' | 'offer-chat' | 'none' {
  if (kind === 'unsupported' || kind === 'insecure') return 'block'
  if (kind === 'permission-denied' || kind === 'no-microphone' || kind === 'microphone-busy') return 'offer-chat'
  return 'none'
}

/* --- Where the console sits ------------------------------------------------------------------ */

/**
 * The desktop layout: anchored to the right of the window, from 43% of its height down, at most
 * half its height tall. Kept `gap` clear of the orb and of the hint above it (the hint, centred
 * over the orb, is at most `hintHalfWidth` either side of it and `hintHalfHeight` above and
 * below its middle). Below `minViewport`, or without `minWidth` by `minHeight` of room, the
 * console goes to the bottom instead.
 */
export const BESIDE = {
  rightShare: 0.03,
  minRight: 16,
  maxRight: 48,
  widthShare: 0.34,
  maxWidth: 440,
  topShare: 0.43,
  heightShare: 0.5,
  gap: 24,
  margin: 16,
  hintHalfWidth: 150,
  hintHalfHeight: 24, // two short lines (vectoriaInteraction.ORB_HINT_HALF_HEIGHT)
  minWidth: 280,
  minHeight: 180,
  minViewport: 720,
}

export type ConsoleLayout =
  | { mode: 'beside'; left: number; top: number; width: number; maxHeight: number }
  | { mode: 'below' }

/**
 * Where the console goes: on the right of the window when it can sit there clear of the orb and
 * its hint, otherwise at the bottom (below the orb, which never reaches it). It moves down below
 * the hint if it would otherwise reach under it, and narrows rather than cover the orb.
 */
export function consoleLayout(
  orb: OrbScreen | null,
  viewport: { width: number; height: number },
): ConsoleLayout {
  const { width: vw, height: vh } = viewport
  if (!orb || vw < BESIDE.minViewport) return { mode: 'below' }
  const right = Math.min(BESIDE.maxRight, Math.max(BESIDE.minRight, vw * BESIDE.rightShare))
  let width = Math.min(vw * BESIDE.widthShare, BESIDE.maxWidth)
  let left = vw - right - width
  let top = vh * BESIDE.topShare
  // Never over the orb: narrower instead
  const clearOfOrb = orb.x + orb.radius + BESIDE.gap
  if (left < clearOfOrb) {
    left = clearOfOrb
    width = vw - right - left
  }
  // Never under the hint: lower instead
  const hintRight = orb.x + BESIDE.hintHalfWidth
  const hintBottom = orb.hintY + BESIDE.hintHalfHeight
  if (left < hintRight + BESIDE.gap) top = Math.max(top, hintBottom + BESIDE.gap)
  const maxHeight = Math.min(vh * BESIDE.heightShare, vh - top - BESIDE.margin)
  if (width < BESIDE.minWidth || maxHeight < BESIDE.minHeight) return { mode: 'below' }
  return { mode: 'beside', left: Math.round(left), top: Math.round(top), width: Math.floor(width), maxHeight: Math.floor(maxHeight) }
}
