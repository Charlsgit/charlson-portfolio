import { ArrowLeft, ExternalLink, Keyboard, KeyboardOff, Mic, RotateCcw, SendHorizontal, Square } from 'lucide-react'
import {
  useEffect,
  useId,
  useLayoutEffect,
  useReducer,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
  type KeyboardEvent,
} from 'react'
import {
  browserLiveEnvironment,
  createLiveTranscriber,
  EMPTY_TRANSCRIPT,
  transcriptText,
  type LiveTranscriber,
  type LiveTranscript,
} from '../../lib/liveTranscription'
import { pulseOrb, setOrbActivity, setOrbLevel } from '../../lib/orbActivity'
import { browserSpeech, createSpeechOutput, type SpeechOutput } from '../../lib/speechOutput'
import { ERROR_MESSAGES, VectoriaError, type VectoriaClient } from '../../lib/vectoriaApi'
import { liveCaptionsEnabled, voiceEnabled } from '../../lib/vectoriaConfig'
import {
  dismissOrbHint,
  getOrbScreen,
  isOrbHintDismissed,
  setOrbHint,
  subscribeOrbActivation,
  subscribeOrbScreen,
  subscribeOrbVisit,
} from '../../lib/vectoriaInteraction'
import {
  browserEnvironment,
  createVoiceRecorder,
  VOICE_ERROR_MESSAGES,
  VoiceError,
  voiceSupport,
  type VoiceRecorder,
} from '../../lib/voiceRecorder'
import {
  activityFor,
  canAsk,
  canRetry,
  consoleLayout,
  consoleReducer,
  createSubmissionGate,
  escapeIntent,
  initialConsoleState,
  initialPanelState,
  noticeFor,
  orbAction,
  orbHint,
  panelReducer,
  statusLine,
  submissionVerdict,
  voiceDisclosure,
  voiceFallback,
  type ConsoleError,
  type ConsoleState,
  type Exchange,
  type RecorderPhase,
} from './consoleState'
import './vectoria.css'

/** How long the orb shows it is responding after an answer arrives (longer while spoken). */
const RESPONDING_MS = 6000
/** Longest question the API takes. */
const MAX_QUESTION = 2000
/** The full, self-hosted Vectoria. */
export const REPOSITORY_URL = 'https://github.com/Charlsgit/Vectoria.git'

interface VectoriaConsoleProps {
  client: VectoriaClient
  /** Whether to offer voice questions; by default VITE_VECTORIA_VOICE decides (off unless set). */
  voice?: boolean
  /** Back to the README (the same as Escape outside the question field). */
  onExit?: () => void
  /**
   * Live captions from the browser's own speech recognition; by default VITE_VECTORIA_LIVE_CAPTIONS
   * decides (off unless set). Off, SpeechRecognition is never created or started.
   */
  liveCaptions?: boolean
}

const clock = (seconds: number) => `0:${String(seconds).padStart(2, '0')}`

const exchangeOf = (state: ConsoleState): Exchange => ({
  question: state.question,
  answer: state.answer,
  ...(state.source ? { source: state.source } : {}),
})

/** The console's error for a recording that could not be made or sent. */
function voiceProblem(error: unknown): ConsoleError {
  const message = error instanceof VoiceError ? error.message : VOICE_ERROR_MESSAGES.failed
  return { message, retryAt: null, retryable: false }
}

/** The console's error for a request that failed (not a requested wait: see `waitFor`). */
function requestProblem(error: unknown): ConsoleError {
  const known = error instanceof VectoriaError ? error : null
  return { message: known?.message ?? ERROR_MESSAGES.server, retryAt: null, retryable: known ? known.retryable : true }
}

/** A request the server refused for now, with the wait it asked for; null for other failures. */
function waitFor(error: unknown): VectoriaError | null {
  return error instanceof VectoriaError && error.retryAfter && error.retryAfter > 0 ? error : null
}

/**
 * Vectoria's console, under the orb while it runs. The orb is the control: a click starts
 * listening, a second click sends what was said, and a click while an answer is spoken stops
 * it (consoleState.orbAction); a small microphone button does exactly the same. The Groq
 * transcript is shown as "You said" when the answer comes back. Only when live captions are
 * switched on (off by default) does the browser's own recognition caption the visitor while
 * they speak, until the Groq transcript replaces it. Typing is behind "Type instead". Shown by Experience
 * only in the orb view; leaving cancels any question still being answered, any recording
 * (releasing the microphone), the captions and any speech.
 */
export function VectoriaConsole({ client, voice = voiceEnabled, onExit, liveCaptions = liveCaptionsEnabled }: VectoriaConsoleProps) {
  const [state, dispatch] = useReducer(consoleReducer, initialConsoleState)
  // Voice is usable when offered, and when this browser and page can record at all
  const [panel, dispatchPanel] = useReducer(panelReducer, voice, (offered: boolean) =>
    initialPanelState(offered && voiceSupport(browserEnvironment()) === 'supported'),
  )
  const [draft, setDraft] = useState('')
  const [now, setNow] = useState(() => Date.now())
  const [phase, setPhase] = useState<RecorderPhase>('idle')
  /** When recording began; null while waiting for the microphone or not recording. */
  const [recordingSince, setRecordingSince] = useState<number | null>(null)
  /** Whether the last recording is kept, so a failed voice question can be sent again. */
  const [hasRecording, setHasRecording] = useState(false)
  const [speaking, setSpeaking] = useState(false)
  /** Live captions while the visitor speaks; display only, never sent. */
  const [live, setLive] = useState<LiveTranscript>(EMPTY_TRANSCRIPT)
  const input = useRef<HTMLInputElement>(null)
  const pending = useRef<AbortController | null>(null)
  const recorder = useRef<VoiceRecorder | null>(null)
  const captions = useRef<LiveTranscriber | null>(null)
  const speech = useRef<SpeechOutput | null>(null)
  const lastRecording = useRef<Blob | null>(null)
  const gate = useRef(createSubmissionGate())
  const limitReached = useRef<() => void>(() => {})
  const activateRef = useRef<() => void>(() => {})
  const cancelRef = useRef<() => void>(() => {})
  const inputId = useId()
  const formId = useId()
  const disclosureId = useId()
  const panelRef = useRef<HTMLElement>(null)
  const voiceUsable = voice && !panel.voiceBlocked
  /** Whether the first-click hint has gone for this visit (the visit outlives the console). */
  const hintDismissed = useSyncExternalStore(subscribeOrbVisit, isOrbHintDismissed)

  // Wake the backend and open a session as soon as the orb is up, so the first answer is
  // quicker. Failures here are not shown: asking reports them. Leaving cancels the wait.
  useEffect(() => {
    const controller = new AbortController()
    client
      .wake(controller.signal)
      .then(() => client.startSession(controller.signal))
      .catch(() => {})
    return () => controller.abort()
  }, [client])

  // Leaving the orb view cancels a question still being answered, stops any recording
  // (releasing the microphone) and captions, takes the hint away and calms the orb
  useEffect(
    () => () => {
      pending.current?.abort()
      recorder.current?.cancel()
      captions.current?.abort()
      setOrbHint(null)
      setOrbActivity('idle')
    },
    [],
  )

  // Spoken answers, only where voice is offered
  useEffect(() => {
    if (!voice) return
    const output = createSpeechOutput(browserSpeech(), {
      // In development, say which voice speaks: Microsoft Zira, or which fallback (never claimed as Zira)
      onVoiceChosen: import.meta.env.DEV ? (choice) => console.info(`[Vectoria] Speaking voice: ${choice.description}`) : undefined,
      // Each spoken word lifts the orb's glow a little (word timing, not the audio itself)
      onBoundary: () => pulseOrb(),
    })
    speech.current = output
    return () => {
      output.dispose()
      speech.current = null
    }
  }, [voice])

  // Live captions only when switched on: otherwise the browser's speech recognition (and the
  // online services behind it) is never created or started
  useEffect(() => {
    if (!voice || !liveCaptions) return
    const transcriber = createLiveTranscriber(browserLiveEnvironment(), setLive)
    captions.current = transcriber
    return () => {
      transcriber.abort()
      captions.current = null
    }
  }, [voice, liveCaptions])

  // The latest handlers, for callers outside React's render: the recorder's 30-second limit
  // finishes the question; a click on the orb acts as the microphone button does
  useEffect(() => {
    limitReached.current = () => void finishRecording()
    activateRef.current = activate
    cancelRef.current = cancelRecording
  })

  // Beside the orb when there is room, otherwise below it: set straight on the element (no
  // re-render), from the orb's place on screen, whenever it or the window changes. Before the
  // first paint, so it never appears in the wrong place first.
  useLayoutEffect(() => {
    const place = () => {
      const panel = panelRef.current
      if (!panel) return
      const layout = consoleLayout(getOrbScreen(), { width: window.innerWidth, height: window.innerHeight })
      panel.dataset.layout = layout.mode
      if (layout.mode === 'beside') {
        panel.style.setProperty('--console-left', `${layout.left}px`)
        panel.style.setProperty('--console-top', `${layout.top}px`)
        panel.style.setProperty('--console-width', `${layout.width}px`)
        panel.style.setProperty('--console-max-height', `${layout.maxHeight}px`)
      }
    }
    place()
    const unsubscribe = subscribeOrbScreen(place)
    window.addEventListener('resize', place)
    return () => {
      unsubscribe()
      window.removeEventListener('resize', place)
    }
  }, [])

  // Clicks on the orb, for as long as the console is shown
  useEffect(() => subscribeOrbActivation(() => activateRef.current()), [])

  // The orb follows the console; it reads this in its own frame loop
  useEffect(() => {
    setOrbActivity(activityFor(state, speaking))
  }, [state, speaking])

  // The hint above the orb, until the first click of this visit
  useEffect(() => {
    setOrbHint(orbHint(state, speaking, Date.now(), hintDismissed))
  }, [state, speaking, hintDismissed])

  // Opening the chat puts the cursor in its field
  useEffect(() => {
    if (panel.chatOpen) input.current?.focus()
  }, [panel.chatOpen])

  // "Responding" lasts a few seconds after an answer arrives
  useEffect(() => {
    if (!state.fresh) return
    const timer = setTimeout(() => dispatch({ type: 'settle' }), RESPONDING_MS)
    return () => clearTimeout(timer)
  }, [state.fresh])

  // A requested wait ends by itself: no countdown, just the note going away
  const noticeUntil = state.notice?.until ?? null
  useEffect(() => {
    if (noticeUntil === null) return
    const timer = setTimeout(() => {
      setNow(Date.now())
      dispatch({ type: 'clear-notice' })
    }, Math.max(0, noticeUntil - Date.now()))
    return () => clearTimeout(timer)
  }, [noticeUntil])

  // While recording, the elapsed time once a second (and only then)
  useEffect(() => {
    if (recordingSince === null) return
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [recordingSince])

  // While recording: Escape cancels the recording (before the scene's own Escape, which goes
  // back to the README), and a page sent to the background stops recording at once
  useEffect(() => {
    if (state.status !== 'recording') return
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape' || escapeIntent(false, true) !== 'cancel-recording') return
      event.preventDefault()
      event.stopImmediatePropagation()
      cancelRef.current()
    }
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') cancelRef.current()
    }
    window.addEventListener('keydown', onKeyDown, true) // capture: ahead of the scene's listener
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.removeEventListener('keydown', onKeyDown, true)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [state.status])

  /** What a click on the orb, or on the microphone button, does now. */
  function activate() {
    dismissOrbHint() // the first click of the visit ends the hint, whatever the click does
    const action = orbAction(state, { voiceAvailable: voiceUsable, recorder: phase, speaking, now: Date.now() })
    switch (action) {
      case 'start-recording':
        void startRecording()
        break
      case 'stop-and-send':
        void finishRecording()
        break
      case 'cancel-recording':
        cancelRecording()
        break
      case 'stop-speaking':
        stopSpeaking() // at once, and no request: the answer is already here
        break
      case 'open-chat':
        if (panel.chatOpen) input.current?.focus()
        else dispatchPanel({ type: 'open-chat' })
        break
    }
  }

  function stopSpeaking() {
    speech.current?.cancel()
    setSpeaking(false)
  }

  async function ask(question: string) {
    const text = question.trim()
    if (!text || state.status === 'thinking' || state.status === 'recording' || gate.current.busy) return
    stopSpeaking() // a new question replaces any answer being spoken
    const previous = exchangeOf(state)
    dispatch({ type: 'submit', question: text })
    const controller = new AbortController()
    pending.current = controller
    try {
      const { answer } = await client.ask(text, controller.signal)
      dispatch({ type: 'answer', answer })
    } catch (error) {
      if (error instanceof VectoriaError && error.kind === 'cancelled') return
      const wait = waitFor(error)
      if (wait) {
        const at = Date.now()
        setNow(at)
        dispatch({ type: 'rate-limited', notice: noticeFor(wait.kind, wait.message, wait.retryAfter!, at), previous })
        setDraft((current) => current || text) // the question is kept, to send once the wait is over
      } else {
        dispatch({ type: 'fail', error: requestProblem(error) })
      }
    } finally {
      if (pending.current === controller) pending.current = null
    }
  }

  /** Sends a recording: at most once, unless the visitor asks to try again. */
  async function sendRecording(audio: Blob, previous: Exchange, retry = false) {
    if (!gate.current.begin(audio, retry)) return
    const controller = new AbortController()
    pending.current = controller
    try {
      const { transcript, answer } = await client.askByVoice(audio, controller.signal)
      // The Groq transcript is the question that was answered: it replaces the live caption
      setLive(EMPTY_TRANSCRIPT)
      dispatch({ type: 'voice-answer', transcript, answer })
      if (speech.current?.supported) {
        setSpeaking(true)
        speech.current.speak(answer, () => setSpeaking(false))
      }
    } catch (error) {
      if (error instanceof VectoriaError && error.kind === 'cancelled') return
      setLive(EMPTY_TRANSCRIPT)
      const wait = waitFor(error)
      if (wait) {
        const at = Date.now()
        setNow(at)
        dispatch({ type: 'rate-limited', notice: noticeFor(wait.kind, wait.message, wait.retryAfter!, at), previous })
      } else {
        dispatch({ type: 'fail', error: requestProblem(error) })
      }
    } finally {
      gate.current.end()
      if (pending.current === controller) pending.current = null
    }
  }

  async function startRecording() {
    stopSpeaking()
    speech.current?.prime() // during the click, so iOS will speak the answer later
    lastRecording.current = null
    setHasRecording(false)
    setLive(EMPTY_TRANSCRIPT)
    const active =
      recorder.current ??
      (recorder.current = createVoiceRecorder(browserEnvironment(), {
        onLimitReached: () => limitReached.current(),
        // The orb follows the visitor's voice while listening
        onLevel: (level) => setOrbLevel(level),
      }))
    dispatch({ type: 'record' })
    setPhase('starting')
    try {
      await active.start()
      const started = Date.now()
      setNow(started)
      setRecordingSince(started)
      setPhase('recording')
      captions.current?.start() // after the microphone is granted: one permission prompt
    } catch (error) {
      setPhase('idle')
      setRecordingSince(null)
      if (error instanceof VoiceError && error.kind === 'cancelled') return
      dispatch({ type: 'voice-error', error: voiceProblem(error) })
      // Voice can't work here (or not until the visitor fixes it): offer typing instead
      const fallback = error instanceof VoiceError ? voiceFallback(error.kind) : 'none'
      if (fallback === 'block') dispatchPanel({ type: 'block-voice' })
      else if (fallback === 'offer-chat') dispatchPanel({ type: 'open-chat' })
    }
  }

  async function finishRecording() {
    const active = recorder.current
    if (!active || active.state !== 'recording') return
    const previous = exchangeOf(state)
    setPhase('stopping')
    captions.current?.stop() // late words still arrive while the recording is sent
    let recording
    try {
      recording = await active.stop()
    } catch (error) {
      setPhase('idle')
      setRecordingSince(null)
      captions.current?.abort()
      setLive(EMPTY_TRANSCRIPT)
      if (error instanceof VoiceError && error.kind === 'cancelled') return
      dispatch({ type: 'voice-error', error: voiceProblem(error) })
      return
    }
    setPhase('idle')
    setRecordingSince(null)
    // Not worth a request (each one counts against the visitor's limits): too short or silent
    const heard = transcriptText(captions.current?.transcript ?? EMPTY_TRANSCRIPT).length > 0
    const verdict = submissionVerdict(recording, heard)
    if (verdict !== 'submit') {
      captions.current?.abort()
      setLive(EMPTY_TRANSCRIPT)
      dispatch({ type: 'voice-error', error: voiceProblem(new VoiceError(verdict)) })
      return
    }
    lastRecording.current = recording.blob
    setHasRecording(true)
    dispatch({ type: 'submit-voice' })
    await sendRecording(recording.blob, previous)
  }

  function cancelRecording() {
    recorder.current?.cancel()
    captions.current?.abort()
    setLive(EMPTY_TRANSCRIPT)
    setPhase('idle')
    setRecordingSince(null)
    dispatch({ type: 'cancel-recording' })
  }

  function retry() {
    if (state.source === 'voice') {
      const audio = lastRecording.current
      if (!audio || gate.current.busy) return
      const previous = exchangeOf(state)
      dispatch({ type: 'submit-voice' })
      void sendRecording(audio, previous, true)
    } else {
      void ask(state.question)
    }
  }

  function toggleChat() {
    dispatchPanel({ type: 'toggle-chat' })
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    if (!canAsk(state, draft, Date.now())) return
    const question = draft
    setDraft('')
    void ask(question)
  }

  function onInputKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== 'Escape') return
    if (escapeIntent(true) === 'leave-input') {
      // Only leave the field, keeping what was typed; the scene's own Escape (back to the
      // README) needs a second press. Stopping here keeps it from reaching the window.
      event.preventDefault()
      event.stopPropagation()
      input.current?.blur()
    }
  }

  const recording = state.status === 'recording'
  const status = statusLine(state, phase, speaking)
  const sendable = canAsk(state, draft, now)
  const elapsed = recordingSince === null ? 0 : Math.max(0, Math.floor((now - recordingSince) / 1000))
  const showRetry = !!state.error?.retryable && (state.source === 'voice' ? hasRecording : !!state.question)
  // The live caption, while speaking and until the Groq transcript replaces it
  const caption = (recording || (state.status === 'thinking' && !state.question)) && (live.final || live.interim)

  return (
    <section ref={panelRef} className="vectoria-console" aria-label="Talk to Vectoria">
      <div className="vectoria-exchange">
        {/* Live caption: changes word by word, so it is not announced; the final transcript is */}
        {caption && (
          <p className={recording ? 'vectoria-live' : 'vectoria-live is-provisional'} aria-hidden="true">
            {live.final}
            {live.interim && <span className="vectoria-interim"> {live.interim}</span>}
          </p>
        )}
        {/* The latest exchange only; announced politely as it changes */}
        <div className="vectoria-announced" aria-live="polite">
          {state.question && (
            <p className="vectoria-question">
              {state.source === 'voice' ? (
                <span className="vectoria-said">You said: </span>
              ) : (
                <span className="visually-hidden">You asked: </span>
              )}
              {state.question}
            </p>
          )}
          {status && <p className="vectoria-status">{status}</p>}
          {state.answer && (
            <p className="vectoria-answer">
              <span className="visually-hidden">Vectoria: </span>
              {state.answer}
            </p>
          )}
          {state.notice && <p className="vectoria-notice">{state.notice.message}</p>}
          {state.error && (
            <div className="vectoria-error">
              <p>{state.error.message}</p>
              {showRetry && (
                <button type="button" className="vectoria-retry" disabled={!canRetry(state, now, hasRecording)} onClick={retry}>
                  <RotateCcw aria-hidden="true" />
                  Try again
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Typing: secondary, only when asked for (or when voice can't be used) */}
      {panel.chatOpen && (
        <form className="vectoria-form" id={formId} onSubmit={submit}>
          <label htmlFor={inputId} className="visually-hidden">
            Ask Vectoria a question
          </label>
          <input
            ref={input}
            id={inputId}
            className="vectoria-input"
            type="text"
            value={draft}
            maxLength={MAX_QUESTION}
            placeholder="Ask Vectoria about Charlson's work…"
            autoComplete="off"
            enterKeyHint="send"
            disabled={recording}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={onInputKeyDown}
          />
          <button type="submit" className="vectoria-send" disabled={!sendable} aria-label="Send question">
            <SendHorizontal aria-hidden="true" />
          </button>
        </form>
      )}

      <div className="vectoria-controls">
        {voiceUsable && (
          // A small twin of the orb, for keyboard and screen reader users
          <button
            type="button"
            className={recording ? 'vectoria-mic is-recording' : 'vectoria-mic'}
            aria-label="Talk to Vectoria"
            aria-describedby={disclosureId}
            aria-pressed={recording}
            disabled={state.status === 'thinking'}
            onClick={activate}
          >
            {recording ? <Square aria-hidden="true" /> : <Mic aria-hidden="true" />}
          </button>
        )}
        {recording && recordingSince !== null && (
          // Ticks every second, so it is kept out of the announcements
          <span className="vectoria-timer" aria-hidden="true">
            <span className="vectoria-dot" />
            {clock(elapsed)}
          </span>
        )}
        <button
          type="button"
          className="vectoria-quiet-button"
          aria-expanded={panel.chatOpen}
          aria-controls={panel.chatOpen ? formId : undefined}
          onClick={toggleChat}
        >
          {panel.chatOpen ? <KeyboardOff aria-hidden="true" /> : <Keyboard aria-hidden="true" />}
          <span className="vectoria-label">{panel.chatOpen ? 'Hide typing' : 'Type instead'}</span>
        </button>
        {onExit && (
          <button type="button" className="vectoria-quiet-button vectoria-exit" onClick={onExit}>
            <ArrowLeft aria-hidden="true" />
            <span className="vectoria-label">Back to README</span>
          </button>
        )}
      </div>

      <div className="vectoria-footer">
        {/* In view, under the microphone, before any recording; read out with the microphone button */}
        {voiceUsable && (
          <p id={disclosureId} className="vectoria-disclosure">
            {voiceDisclosure(liveCaptions)}
          </p>
        )}
        <a
          className="vectoria-full"
          href={REPOSITORY_URL}
          target="_blank"
          rel="noopener noreferrer"
          title="This is a portfolio assistant. The full Vectoria assistant can be cloned and run locally."
        >
          Full Vectoria on GitHub
          <ExternalLink aria-hidden="true" />
          <span className="visually-hidden"> (the self-hosted assistant; opens in a new tab)</span>
        </a>
      </div>
    </section>
  )
}
