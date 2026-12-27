/*
 * Client for the Vectoria Cloud API (vectoria-cloud), which answers questions about
 * Charlson's work through the orb.
 *
 *   GET  /health        wakes a sleeping backend
 *   POST /api/session   {session_token, expires_at, expires_in}; nothing to send
 *   POST /api/chat      Authorization: Bearer <token>, {"question": "..."} -> {answer, mode}
 *   POST /api/voice     Authorization: Bearer <token>, the raw recording -> {transcript, answer, mode}
 *
 * The session token is kept in this module's memory only (never in storage or a cookie)
 * and reused until it is about to expire or the API answers 401. A 401 gets one new
 * session and one retry, never more. Every request has a timeout and can be cancelled.
 * Errors come back as VectoriaError, with a message fit to show a visitor and, where the
 * API sent one, how many seconds to wait (Retry-After).
 *
 * The base URL is public configuration, not a secret: no credential is ever sent from here
 * other than the session token the API itself issued.
 */

export type VectoriaErrorKind =
  | 'invalid'
  | 'busy'
  | 'too-large'
  | 'rate-limited'
  | 'unavailable'
  | 'timeout'
  | 'server'
  | 'network'
  | 'session'
  | 'cancelled'
  | 'unsupported-audio'
  | 'not-understood'

/** Fallback text for each kind, used when the API sends no usable message of its own. */
export const ERROR_MESSAGES: Record<VectoriaErrorKind, string> = {
  invalid: 'Please ask a question of up to 2,000 characters.',
  busy: 'Please wait for the answer to your previous question.',
  'too-large': 'That question is too long. Please shorten it.',
  'rate-limited': "You're asking questions too quickly. Please wait a moment.",
  unavailable: "Vectoria can't answer right now. Please try again later.",
  timeout:
    'Vectoria is taking a while to respond. It may still be waking up, so please try again in a moment.',
  server: 'Something went wrong. Please try again later.',
  network: "Vectoria can't be reached right now. Check your connection and try again.",
  session: "Vectoria couldn't start a conversation. Please try again in a moment.",
  cancelled: 'The question was cancelled.',
  'unsupported-audio': "That recording format isn't supported. You can type your question instead.",
  'not-understood': "I didn't catch that. Please try again.",
}

/** For a voice question too large to send: the browser normally stops recording well before. */
export const VOICE_TOO_LARGE_MESSAGE = 'That recording is too large. Please keep voice questions under 30 seconds.'

export class VectoriaError extends Error {
  readonly kind: VectoriaErrorKind
  /** The HTTP status, when the API answered at all. */
  readonly status: number | undefined
  /** Seconds to wait before trying again, from the API's Retry-After. */
  readonly retryAfter: number | undefined

  constructor(kind: VectoriaErrorKind, message?: string, status?: number, retryAfter?: number) {
    super(message ?? ERROR_MESSAGES[kind])
    this.name = 'VectoriaError'
    this.kind = kind
    this.status = status
    this.retryAfter = retryAfter
  }

  /** Whether asking again later could succeed. */
  get retryable(): boolean {
    return (
      this.kind !== 'invalid' &&
      this.kind !== 'too-large' &&
      this.kind !== 'cancelled' &&
      this.kind !== 'unsupported-audio' &&
      // Sending the same recording again would not be understood either: record a new one
      this.kind !== 'not-understood'
    )
  }
}

export interface VectoriaAnswer {
  answer: string
  mode: string
}

export interface VectoriaVoiceAnswer extends VectoriaAnswer {
  /** What the backend heard: shown to the visitor as "You said". */
  transcript: string
}

export interface VectoriaClient {
  /** Wakes the backend (it may be asleep); true once it answered its health check. */
  wake(signal?: AbortSignal): Promise<boolean>
  /** Makes sure a session exists, creating one if needed. */
  startSession(signal?: AbortSignal): Promise<void>
  /** Asks a question in this session. */
  ask(question: string, signal?: AbortSignal): Promise<VectoriaAnswer>
  /** Asks a recorded question in this session: transcribed, then answered like a typed one. */
  askByVoice(audio: Blob, signal?: AbortSignal): Promise<VectoriaVoiceAnswer>
  /** Drops the session, so the next question starts a new one. */
  forgetSession(): void
}

export interface VectoriaClientOptions {
  baseUrl: string
  fetch?: typeof fetch
  /** Milliseconds since the epoch; replaceable in tests. */
  now?: () => number
  /** For a question: generous, since a cold model and backend can take a while. */
  requestTimeoutMs?: number
  /** For a voice question: transcription, then the answer. */
  voiceTimeoutMs?: number
  /** For creating a session. */
  sessionTimeoutMs?: number
  /** For the wake-up health check, which can take as long as a sleeping server needs to start. */
  wakeTimeoutMs?: number
}

/** A session is renewed this long before its expiry, so a question never races it. */
export const SESSION_RENEW_MARGIN_MS = 30_000
const MAX_DETAIL_LENGTH = 300
const MAX_RETRY_AFTER_SECONDS = 3600

export interface BaseUrlOptions {
  /** Accept only https: for a production build, where plain http would be blocked or unsafe. */
  requireHttps?: boolean
}

/**
 * The configured base URL in a usable form, or null: trimmed, without trailing slashes,
 * and only http or https (only https with `requireHttps`).
 */
export function normalizeBaseUrl(value: string | undefined | null, options: BaseUrlOptions = {}): string | null {
  const raw = value?.trim()
  if (!raw) return null
  try {
    const url = new URL(raw)
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
    if (options.requireHttps && url.protocol !== 'https:') return null
    if (url.username || url.password || url.search || url.hash) return null
    return url.href.replace(/\/+$/, '')
  } catch {
    return null
  }
}

/**
 * The API base URL a build may use, or null to keep the console off. A production build
 * accepts only https, since the site itself is served over https and an http API would be
 * blocked as mixed content or would send questions unencrypted. Development also accepts
 * plain http, for a local backend such as http://localhost:8000.
 */
export function apiBaseUrlFor(value: string | undefined | null, production: boolean): string | null {
  return normalizeBaseUrl(value, { requireHttps: production })
}

/** Seconds from a Retry-After header (a number of seconds or an HTTP date), or undefined. */
export function parseRetryAfter(header: string | null, now: number = Date.now()): number | undefined {
  if (!header) return undefined
  const trimmed = header.trim()
  let seconds: number
  if (/^\d+$/.test(trimmed)) {
    seconds = Number(trimmed)
  } else {
    const date = Date.parse(trimmed)
    if (Number.isNaN(date)) return undefined
    seconds = Math.ceil((date - now) / 1000)
  }
  return Math.min(Math.max(seconds, 1), MAX_RETRY_AFTER_SECONDS)
}

interface ApiResponse {
  status: number
  retryAfter: number | undefined
  body: unknown
}

/** The API's own "detail" message when it is a short string, for showing to the visitor. */
function detailOf(body: unknown): string | undefined {
  if (body && typeof body === 'object' && 'detail' in body) {
    const { detail } = body as { detail: unknown }
    if (typeof detail === 'string' && detail.trim() && detail.length <= MAX_DETAIL_LENGTH) return detail
  }
  return undefined
}

/** The error for a response that was not a success. Voice questions have a few of their own. */
function errorFor(response: ApiResponse, context: 'chat' | 'voice' = 'chat'): VectoriaError {
  const { status, retryAfter, body } = response
  const detail = detailOf(body)
  if (context === 'voice') {
    if (status === 413) return new VectoriaError('too-large', VOICE_TOO_LARGE_MESSAGE, status)
    if (status === 415) return new VectoriaError('unsupported-audio', detail, status)
    if (status === 422) return new VectoriaError('not-understood', detail, status)
  }
  switch (status) {
    case 400:
      return new VectoriaError('invalid', detail, status)
    case 401:
      return new VectoriaError('session', undefined, status)
    case 409:
      return new VectoriaError('busy', detail, status)
    case 413:
      return new VectoriaError('too-large', undefined, status)
    case 429:
      return new VectoriaError('rate-limited', detail, status, retryAfter)
    case 503:
      return new VectoriaError('unavailable', detail, status, retryAfter)
    case 504:
      return new VectoriaError('timeout', detail, status)
    default:
      return new VectoriaError('server', status >= 500 ? detail : undefined, status)
  }
}

/** Waits for `promise`, but gives up as soon as `signal` aborts, leaving the promise running. */
function untilAborted<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise
  if (signal.aborted) return Promise.reject(new VectoriaError('cancelled'))
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(new VectoriaError('cancelled'))
    signal.addEventListener('abort', onAbort, { once: true })
    promise.then(
      (value) => {
        signal.removeEventListener('abort', onAbort)
        resolve(value)
      },
      (error: unknown) => {
        signal.removeEventListener('abort', onAbort)
        reject(error)
      },
    )
  })
}

export function createVectoriaClient(options: VectoriaClientOptions): VectoriaClient {
  const baseUrl = normalizeBaseUrl(options.baseUrl)
  if (!baseUrl) throw new Error('A valid http(s) base URL is required.')
  const doFetch = options.fetch ?? globalThis.fetch.bind(globalThis)
  const now = options.now ?? Date.now
  const requestTimeoutMs = options.requestTimeoutMs ?? 45_000
  const voiceTimeoutMs = options.voiceTimeoutMs ?? 60_000
  const sessionTimeoutMs = options.sessionTimeoutMs ?? 30_000
  const wakeTimeoutMs = options.wakeTimeoutMs ?? 60_000

  let session: { token: string; expiresAt: number } | null = null
  /** The session being created, shared by everyone who needs one meanwhile. */
  let creating: Promise<string> | null = null

  /** One request, with its own timeout, cancelled with `signal`. Reads the whole body. */
  async function request(
    path: string,
    init: RequestInit,
    timeoutMs: number,
    signal?: AbortSignal,
  ): Promise<ApiResponse> {
    if (signal?.aborted) throw new VectoriaError('cancelled')
    const controller = new AbortController()
    let timedOut = false
    const timer = setTimeout(() => {
      timedOut = true
      controller.abort()
    }, timeoutMs)
    const onAbort = () => controller.abort()
    signal?.addEventListener('abort', onAbort, { once: true })
    try {
      const response = await doFetch(`${baseUrl}${path}`, {
        ...init,
        signal: controller.signal,
        cache: 'no-store',
        credentials: 'omit',
      })
      const text = await response.text()
      let body: unknown = null
      if (text) {
        try {
          body = JSON.parse(text)
        } catch {
          body = null
        }
      }
      return {
        status: response.status,
        retryAfter: parseRetryAfter(response.headers.get('Retry-After'), now()),
        body,
      }
    } catch (error) {
      if (error instanceof VectoriaError) throw error
      if (signal?.aborted) throw new VectoriaError('cancelled')
      if (timedOut) throw new VectoriaError('timeout')
      throw new VectoriaError('network')
    } finally {
      clearTimeout(timer)
      signal?.removeEventListener('abort', onAbort)
    }
  }

  function currentToken(): string | null {
    if (session && session.expiresAt - SESSION_RENEW_MARGIN_MS > now()) return session.token
    return null
  }

  /**
   * A new session. Concurrent callers share one request, and it is not tied to any
   * caller's cancellation, so a component that mounts twice (React StrictMode) or goes
   * away early never causes a second session or a wasted one.
   */
  function createSession(): Promise<string> {
    if (creating) return creating
    creating = (async () => {
      const response = await request('/api/session', { method: 'POST' }, sessionTimeoutMs)
      if (response.status !== 200) {
        const error = errorFor(response)
        // A refused session is not the visitor's fault: say so plainly
        throw error.kind === 'invalid' ? new VectoriaError('session', undefined, response.status) : error
      }
      const body = response.body as { session_token?: unknown; expires_in?: unknown } | null
      if (
        !body ||
        typeof body.session_token !== 'string' ||
        !body.session_token ||
        typeof body.expires_in !== 'number' ||
        !(body.expires_in > 0)
      ) {
        throw new VectoriaError('session', undefined, response.status)
      }
      session = { token: body.session_token, expiresAt: now() + body.expires_in * 1000 }
      return body.session_token
    })().finally(() => {
      creating = null
    })
    return creating
  }

  function sessionToken(signal?: AbortSignal): Promise<string> {
    // Already cancelled: start nothing at all
    if (signal?.aborted) return Promise.reject(new VectoriaError('cancelled'))
    const token = currentToken()
    if (token) return Promise.resolve(token)
    return untilAborted(createSession(), signal)
  }

  async function ask(question: string, signal?: AbortSignal): Promise<VectoriaAnswer> {
    let token = await sessionToken(signal)
    for (let attempt = 0; ; attempt++) {
      const response = await request(
        '/api/chat',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ question }),
        },
        requestTimeoutMs,
        signal,
      )
      if (response.status === 200) {
        const body = response.body as { answer?: unknown; mode?: unknown } | null
        if (!body || typeof body.answer !== 'string' || !body.answer.trim()) {
          throw new VectoriaError('server', undefined, 200)
        }
        return { answer: body.answer, mode: typeof body.mode === 'string' ? body.mode : 'unknown' }
      }
      if (response.status === 401) {
        if (session?.token === token) session = null
        // One new session and one retry; a second 401 is reported, never looped on
        if (attempt === 0) {
          token = await sessionToken(signal)
          continue
        }
      }
      throw errorFor(response)
    }
  }

  async function askByVoice(audio: Blob, signal?: AbortSignal): Promise<VectoriaVoiceAnswer> {
    let token = await sessionToken(signal)
    for (let attempt = 0; ; attempt++) {
      const response = await request(
        '/api/voice',
        {
          method: 'POST',
          // The recording's own type (e.g. audio/webm;codecs=opus); the body is the recording
          headers: { 'Content-Type': audio.type || 'application/octet-stream', Authorization: `Bearer ${token}` },
          body: audio,
        },
        voiceTimeoutMs,
        signal,
      )
      if (response.status === 200) {
        const body = response.body as { transcript?: unknown; answer?: unknown; mode?: unknown } | null
        if (
          !body ||
          typeof body.transcript !== 'string' ||
          !body.transcript.trim() ||
          typeof body.answer !== 'string' ||
          !body.answer.trim()
        ) {
          throw new VectoriaError('server', undefined, 200)
        }
        return {
          transcript: body.transcript,
          answer: body.answer,
          mode: typeof body.mode === 'string' ? body.mode : 'unknown',
        }
      }
      if (response.status === 401) {
        if (session?.token === token) session = null
        // As for typed questions: one new session and one retry (the same recording again)
        if (attempt === 0) {
          token = await sessionToken(signal)
          continue
        }
      }
      throw errorFor(response, 'voice')
    }
  }

  async function wake(signal?: AbortSignal): Promise<boolean> {
    try {
      const response = await request('/health', { method: 'GET' }, wakeTimeoutMs, signal)
      return response.status === 200
    } catch (error) {
      if (error instanceof VectoriaError && error.kind === 'cancelled') throw error
      return false
    }
  }

  return {
    wake,
    async startSession(signal) {
      await sessionToken(signal)
    },
    ask,
    askByVoice,
    forgetSession() {
      session = null
    },
  }
}
