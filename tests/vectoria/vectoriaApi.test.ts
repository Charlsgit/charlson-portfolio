// The Vectoria Cloud client against a scripted fetch. Run with: npm test
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, test } from 'node:test'
import {
  apiBaseUrlFor,
  createVectoriaClient,
  ERROR_MESSAGES,
  normalizeBaseUrl,
  parseRetryAfter,
  SESSION_RENEW_MARGIN_MS,
  VectoriaError,
  VOICE_TOO_LARGE_MESSAGE,
  type VectoriaClient,
} from '../../src/lib/vectoriaApi.ts'

const BASE = 'https://vectoria.example'

interface Call {
  url: string
  method: string
  headers: Record<string, string>
  body: string | null
  /** The raw body as sent (a Blob for voice questions). */
  payload: BodyInit | null | undefined
  credentials: RequestCredentials | undefined
  signal: AbortSignal | null | undefined
}

type Reply = Response | Error | ((call: Call) => Response | Promise<Response>)

function json(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  })
}

const sessionReply = (token = 'token-1', expiresIn = 1800) =>
  json(200, { session_token: token, expires_at: '2030-01-01T00:00:00Z', expires_in: expiresIn })

/** A fetch that answers each path from its own queue, and records every call. */
function scriptedFetch(routes: Record<string, Reply[]>) {
  const calls: Call[] = []
  const fetch = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = String(input)
    const path = new URL(url).pathname
    const headers = Object.fromEntries(new Headers(init.headers).entries())
    const call: Call = {
      url,
      method: init.method ?? 'GET',
      headers,
      body: typeof init.body === 'string' ? init.body : null,
      payload: init.body,
      credentials: init.credentials,
      signal: init.signal,
    }
    calls.push(call)
    const queue = routes[path]
    if (!queue || queue.length === 0) throw new Error(`unexpected request to ${path}`)
    const reply = queue.shift()!
    if (reply instanceof Error) throw reply
    return typeof reply === 'function' ? reply(call) : reply
    // The global fetch's type: plain `typeof fetch` here would name this constant itself
  }) as typeof globalThis.fetch
  return { fetch, calls, count: (path: string) => calls.filter((c) => new URL(c.url).pathname === path).length }
}

/** A fetch that never answers until its signal aborts, as a stalled request would. */
const stalled = (call: Call) =>
  new Promise<Response>((_, reject) => {
    call.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))
  })

function client(
  routes: Record<string, Reply[]>,
  extra: { now?: () => number; requestTimeoutMs?: number; voiceTimeoutMs?: number } = {},
) {
  const script = scriptedFetch(routes)
  const api: VectoriaClient = createVectoriaClient({ baseUrl: BASE, fetch: script.fetch, ...extra })
  return { api, ...script }
}

async function rejects(promise: Promise<unknown>, kind: string, check?: (error: VectoriaError) => void) {
  await assert.rejects(promise, (error: unknown) => {
    assert.ok(error instanceof VectoriaError, `expected VectoriaError, got ${String(error)}`)
    assert.equal(error.kind, kind)
    check?.(error)
    return true
  })
}

describe('configuration', () => {
  test('normalizeBaseUrl accepts only plain http(s) URLs', () => {
    assert.equal(normalizeBaseUrl('https://example.hf.space/'), 'https://example.hf.space')
    assert.equal(normalizeBaseUrl('  http://localhost:8000  '), 'http://localhost:8000')
    assert.equal(normalizeBaseUrl('https://example.com/api//'), 'https://example.com/api')
    for (const bad of [undefined, null, '', '   ', 'not a url', 'ftp://example.com', 'javascript:alert(1)',
      'https://user:pass@example.com', 'https://example.com/?token=x', 'https://example.com/#x']) {
      assert.equal(normalizeBaseUrl(bad), null, String(bad))
    }
  })

  test('a production build accepts only https API URLs', () => {
    assert.equal(apiBaseUrlFor('https://user-space.hf.space', true), 'https://user-space.hf.space')
    assert.equal(apiBaseUrlFor(' https://user-space.hf.space/ ', true), 'https://user-space.hf.space')
    for (const http of ['http://user-space.hf.space', 'http://localhost:8000', 'http://127.0.0.1:8000', 'HTTP://example.com']) {
      assert.equal(apiBaseUrlFor(http, true), null, http)
    }
    // Everything else invalid stays invalid
    for (const bad of [undefined, '', 'not a url', 'ftp://example.com', 'https://user:pass@example.com']) {
      assert.equal(apiBaseUrlFor(bad, true), null, String(bad))
    }
  })

  test('development also accepts a local http backend', () => {
    assert.equal(apiBaseUrlFor('http://localhost:8000', false), 'http://localhost:8000')
    assert.equal(apiBaseUrlFor('http://127.0.0.1:8000/', false), 'http://127.0.0.1:8000')
    assert.equal(apiBaseUrlFor('https://user-space.hf.space', false), 'https://user-space.hf.space')
    assert.equal(apiBaseUrlFor('ftp://localhost', false), null)
    assert.equal(normalizeBaseUrl('http://localhost:8000', { requireHttps: true }), null)
  })

  test('the build decides by its mode, and a rejected URL keeps the console off, with a warning', () => {
    const config = readFileSync(new URL('../../src/lib/vectoriaConfig.ts', import.meta.url), 'utf8')
    assert.match(config, /const configured = apiBaseUrlFor\(import\.meta\.env\.VITE_VECTORIA_API_URL, import\.meta\.env\.PROD\)/)
    // No client without a usable URL, and voice and captions need the client
    assert.match(config, /vectoriaClient: VectoriaClient \| null = configured\s+\? createVectoriaClient\(\{ baseUrl: configured \}\)\s+: null/)
    assert.match(config, /voiceEnabled: boolean = vectoriaClient !== null &&/)
    // Said in every build, not only in development: a silent missing console is hard to diagnose
    assert.match(config, /if \(import\.meta\.env\.VITE_VECTORIA_API_URL && !configured\) \{\s+console\.warn\(/)
    assert.match(config, /must be an https URL in a production build/)
  })

  test('a client needs a valid base URL', () => {
    assert.throws(() => createVectoriaClient({ baseUrl: 'nope' }))
  })

  test('parseRetryAfter reads seconds and dates, within bounds', () => {
    const now = Date.parse('2030-01-01T00:00:00Z')
    assert.equal(parseRetryAfter('12', now), 12)
    assert.equal(parseRetryAfter(' 5 ', now), 5)
    assert.equal(parseRetryAfter('0', now), 1)
    assert.equal(parseRetryAfter('999999', now), 3600)
    assert.equal(parseRetryAfter('Tue, 01 Jan 2030 00:00:30 GMT', now), 30)
    assert.equal(parseRetryAfter(null, now), undefined)
    assert.equal(parseRetryAfter('soon', now), undefined)
  })
})

describe('sessions', () => {
  test('a session is created once and reused, with the token only in the Authorization header', async () => {
    const { api, calls, count } = client({
      '/api/session': [sessionReply('secret-token')],
      '/api/chat': [json(200, { answer: 'One.', mode: 'general' }), json(200, { answer: 'Two.', mode: 'knowledge' })],
    })
    assert.deepEqual(await api.ask('First?'), { answer: 'One.', mode: 'general' })
    assert.deepEqual(await api.ask('Second?'), { answer: 'Two.', mode: 'knowledge' })
    assert.equal(count('/api/session'), 1)
    const chat = calls.filter((c) => c.url.endsWith('/api/chat'))
    for (const call of chat) {
      assert.equal(call.method, 'POST')
      assert.equal(call.headers.authorization, 'Bearer secret-token')
      assert.equal(call.headers['content-type'], 'application/json')
      assert.equal(call.credentials, 'omit')
      assert.ok(!call.url.includes('secret-token'))
      assert.ok(!call.body?.includes('secret-token'))
    }
    assert.deepEqual(JSON.parse(chat[0].body!), { question: 'First?' })
    assert.equal(calls[0].method, 'POST')
    assert.equal(calls[0].body, null)
  })

  test('concurrent callers (React StrictMode mounting twice) share one session request', async () => {
    let release!: () => void
    const gate = new Promise<void>((resolve) => (release = resolve))
    const { api, count } = client({
      '/api/session': [async () => {
        await gate
        return sessionReply()
      }],
    })
    const first = api.startSession()
    const second = api.startSession()
    release()
    await Promise.all([first, second])
    assert.equal(count('/api/session'), 1)
  })

  test('a caller that goes away does not cancel the shared session request', async () => {
    let release!: () => void
    const gate = new Promise<void>((resolve) => (release = resolve))
    const { api, count } = client({
      '/api/session': [async () => {
        await gate
        return sessionReply('kept')
      }],
      '/api/chat': [(call) => {
        assert.equal(call.headers.authorization, 'Bearer kept')
        return json(200, { answer: 'Yes.', mode: 'general' })
      }],
    })
    const leaving = new AbortController()
    const first = api.startSession(leaving.signal)
    leaving.abort() // the first mount unmounts
    await rejects(first, 'cancelled')
    const second = api.startSession() // the second mount
    release()
    await second
    await api.ask('Still there?')
    assert.equal(count('/api/session'), 1)
  })

  test('a session about to expire is renewed before asking', async () => {
    let now = 1_000_000
    const { api, count } = client(
      {
        '/api/session': [sessionReply('old', 60), sessionReply('new', 60)],
        '/api/chat': [
          json(200, { answer: 'A.', mode: 'general' }),
          (call) => {
            assert.equal(call.headers.authorization, 'Bearer new')
            return json(200, { answer: 'B.', mode: 'general' })
          },
        ],
      },
      { now: () => now },
    )
    await api.ask('One?')
    now += 60_000 - SESSION_RENEW_MARGIN_MS + 1
    await api.ask('Two?')
    assert.equal(count('/api/session'), 2)
  })

  test('forgetSession starts a new one next time', async () => {
    const { api, count } = client({ '/api/session': [sessionReply('a'), sessionReply('b')] })
    await api.startSession()
    api.forgetSession()
    await api.startSession()
    assert.equal(count('/api/session'), 2)
  })

  test('session creation failures', async () => {
    await rejects(client({ '/api/session': [json(429, { detail: 'Too many requests. Please try again later.' }, { 'Retry-After': '40' })] }).api.startSession(),
      'rate-limited', (e) => {
        assert.equal(e.retryAfter, 40)
        assert.equal(e.message, 'Too many requests. Please try again later.')
      })
    await rejects(client({ '/api/session': [json(503, { detail: 'Down.' })] }).api.startSession(), 'unavailable')
    await rejects(client({ '/api/session': [json(200, { nothing: true })] }).api.startSession(), 'session')
    await rejects(client({ '/api/session': [json(200, { session_token: 'x', expires_in: -5 })] }).api.startSession(), 'session')
  })
})

describe('401 renewal', () => {
  test('a 401 gets one new session and one retry', async () => {
    const { api, count } = client({
      '/api/session': [sessionReply('expired'), sessionReply('fresh')],
      '/api/chat': [
        json(401, { detail: 'Your session is missing, invalid or expired. Please start a new session.' }),
        (call) => {
          assert.equal(call.headers.authorization, 'Bearer fresh')
          return json(200, { answer: 'Recovered.', mode: 'general' })
        },
      ],
    })
    assert.equal((await api.ask('Hello?')).answer, 'Recovered.')
    assert.equal(count('/api/session'), 2)
    assert.equal(count('/api/chat'), 2)
  })

  test('a second 401 is reported, never retried again', async () => {
    const { api, count } = client({
      '/api/session': [sessionReply('a'), sessionReply('b')],
      '/api/chat': [json(401, {}), json(401, {})],
    })
    await rejects(api.ask('Hello?'), 'session', (e) => assert.equal(e.message, ERROR_MESSAGES.session))
    assert.equal(count('/api/chat'), 2)
    assert.equal(count('/api/session'), 2)
  })
})

describe('errors', () => {
  const cases: [number, Record<string, string>, unknown, string, string | null, number | undefined][] = [
    [400, {}, { detail: 'Please ask a question of up to 2,000 characters.' }, 'invalid', 'Please ask a question of up to 2,000 characters.', undefined],
    [409, {}, { detail: 'Please wait for the answer to your previous question.' }, 'busy', 'Please wait for the answer to your previous question.', undefined],
    [413, {}, { detail: 'Request body too large.' }, 'too-large', ERROR_MESSAGES['too-large'], undefined],
    [429, { 'Retry-After': '12' }, { detail: "You're asking questions too quickly. Please wait a moment." }, 'rate-limited', "You're asking questions too quickly. Please wait a moment.", 12],
    [503, { 'Retry-After': '5' }, { detail: 'Vectoria is starting up. Please try again in a moment.' }, 'unavailable', 'Vectoria is starting up. Please try again in a moment.', 5],
    [504, {}, { detail: 'Vectoria took too long to answer. Please try again.' }, 'timeout', 'Vectoria took too long to answer. Please try again.', undefined],
    [500, {}, { detail: 'Something went wrong. Please try again later.' }, 'server', 'Something went wrong. Please try again later.', undefined],
    [502, {}, { detail: "Vectoria can't answer right now. Please try again later." }, 'server', "Vectoria can't answer right now. Please try again later.", undefined],
    [418, {}, { detail: 'I am a teapot' }, 'server', ERROR_MESSAGES.server, undefined],
    [500, {}, { detail: 'x'.repeat(400) }, 'server', ERROR_MESSAGES.server, undefined],
    [503, {}, '<html>proxy error</html>', 'unavailable', ERROR_MESSAGES.unavailable, undefined],
  ]
  for (const [status, headers, body, kind, message, retryAfter] of cases) {
    test(`${status} -> ${kind}`, async () => {
      const reply = typeof body === 'string' ? new Response(body, { status, headers }) : json(status, body, headers)
      const { api } = client({ '/api/session': [sessionReply()], '/api/chat': [reply] })
      await rejects(api.ask('Q?'), kind, (e) => {
        assert.equal(e.status, status)
        if (message) assert.equal(e.message, message)
        assert.equal(e.retryAfter, retryAfter)
      })
    })
  }

  test('a malformed answer is a server error', async () => {
    for (const body of [{ answer: '' }, { answer: 5 }, {}, null]) {
      const { api } = client({ '/api/session': [sessionReply()], '/api/chat': [json(200, body)] })
      await rejects(api.ask('Q?'), 'server')
    }
  })

  test('a network failure has its own message', async () => {
    const { api } = client({ '/api/session': [sessionReply()], '/api/chat': [new TypeError('Failed to fetch')] })
    await rejects(api.ask('Q?'), 'network', (e) => assert.equal(e.message, ERROR_MESSAGES.network))
  })

  test('a request that takes too long times out (a cold start, for example)', async () => {
    const { api } = client({ '/api/session': [sessionReply()], '/api/chat': [stalled] }, { requestTimeoutMs: 20 })
    await rejects(api.ask('Q?'), 'timeout', (e) => assert.match(e.message, /waking up/))
  })

  test('which errors are worth retrying', () => {
    assert.equal(new VectoriaError('invalid').retryable, false)
    assert.equal(new VectoriaError('too-large').retryable, false)
    assert.equal(new VectoriaError('cancelled').retryable, false)
    for (const kind of ['busy', 'rate-limited', 'unavailable', 'timeout', 'server', 'network', 'session'] as const) {
      assert.equal(new VectoriaError(kind).retryable, true, kind)
    }
  })
})

describe('cancellation', () => {
  test('aborting cancels the request in flight', async () => {
    let seen: AbortSignal | null | undefined
    const { api } = client({
      '/api/session': [sessionReply()],
      '/api/chat': [(call) => {
        seen = call.signal
        return stalled(call)
      }],
    })
    const leaving = new AbortController()
    const asking = api.ask('Q?', leaving.signal)
    await new Promise((resolve) => setTimeout(resolve, 10))
    leaving.abort()
    await rejects(asking, 'cancelled')
    assert.equal(seen?.aborted, true)
  })

  test('an already aborted signal sends nothing', async () => {
    const { api, calls } = client({ '/api/session': [sessionReply()] })
    const signal = AbortSignal.abort()
    await rejects(api.ask('Q?', signal), 'cancelled')
    assert.equal(calls.length, 0)
  })
})

describe('waking', () => {
  test('wake reports whether the backend answered', async () => {
    const ok = client({ '/health': [json(200, { status: 'ok' })] })
    assert.equal(await ok.api.wake(), true)
    assert.equal(ok.calls[0].method, 'GET')
    assert.equal(await client({ '/health': [new TypeError('offline')] }).api.wake(), false)
    assert.equal(await client({ '/health': [json(503, {})] }).api.wake(), false)
  })

  test('cancelling a wake-up is reported as such', async () => {
    const { api } = client({ '/health': [stalled] })
    const leaving = new AbortController()
    const waking = api.wake(leaving.signal)
    leaving.abort()
    await rejects(waking, 'cancelled')
  })
})

describe('askByVoice', () => {
  const recording = (type = 'audio/webm;codecs=opus') => new Blob([new Uint8Array([1, 2, 3, 4])], { type })
  const voiceReply = (transcript = 'What is Vectoria?', answer = 'A voice assistant.') =>
    json(200, { transcript, answer, mode: 'grounded' })

  test('posts the raw recording with its type and the session token', async () => {
    const audio = recording()
    const { api, calls } = client({ '/api/session': [sessionReply('tok')], '/api/voice': [voiceReply()] })
    const result = await api.askByVoice(audio)
    assert.deepEqual(result, { transcript: 'What is Vectoria?', answer: 'A voice assistant.', mode: 'grounded' })
    const voice = calls.find((c) => c.url === `${BASE}/api/voice`)!
    assert.equal(voice.method, 'POST')
    assert.equal(voice.headers['content-type'], 'audio/webm;codecs=opus')
    assert.equal(voice.headers.authorization, 'Bearer tok')
    assert.equal(voice.payload, audio)
    assert.equal(voice.credentials, 'omit')
  })

  test('keeps the Ogg and MP4 types as recorded', async () => {
    for (const type of ['audio/ogg;codecs=opus', 'audio/mp4']) {
      const { api, calls } = client({ '/api/session': [sessionReply()], '/api/voice': [voiceReply()] })
      await api.askByVoice(recording(type))
      assert.equal(calls.find((c) => c.url.endsWith('/api/voice'))!.headers['content-type'], type)
    }
  })

  test('reuses the session already open for typed questions', async () => {
    const { api, count } = client({
      '/api/session': [sessionReply()],
      '/api/chat': [json(200, { answer: 'Typed.', mode: 'grounded' })],
      '/api/voice': [voiceReply()],
    })
    await api.ask('Hello?')
    await api.askByVoice(recording())
    assert.equal(count('/api/session'), 1)
  })

  test('after a 401, opens one new session and sends the same recording once more', async () => {
    const audio = recording()
    const { api, calls, count } = client({
      '/api/session': [sessionReply('old'), sessionReply('new')],
      '/api/voice': [json(401, { detail: 'expired' }), voiceReply()],
    })
    const result = await api.askByVoice(audio)
    assert.equal(result.answer, 'A voice assistant.')
    assert.equal(count('/api/session'), 2)
    const sent = calls.filter((c) => c.url.endsWith('/api/voice'))
    assert.deepEqual(
      sent.map((c) => c.headers.authorization),
      ['Bearer old', 'Bearer new'],
    )
    assert.ok(sent.every((c) => c.payload === audio))
  })

  test('a second 401 is a session error, with no third attempt', async () => {
    const { api, count } = client({
      '/api/session': [sessionReply('a'), sessionReply('b')],
      '/api/voice': [json(401, {}), json(401, {})],
    })
    await rejects(api.askByVoice(recording()), 'session')
    assert.equal(count('/api/voice'), 2)
  })

  test('maps the voice-specific statuses', async () => {
    const cases: [Response, string, string | undefined, boolean][] = [
      [json(413, { detail: 'too big' }), 'too-large', VOICE_TOO_LARGE_MESSAGE, false],
      [json(415, { detail: 'Send a WebM, Ogg or MP4 audio recording.' }), 'unsupported-audio', 'Send a WebM, Ogg or MP4 audio recording.', false],
      [json(422, { detail: "I didn't catch that. Please try again." }), 'not-understood', "I didn't catch that. Please try again.", false],
      [json(422, {}), 'not-understood', ERROR_MESSAGES['not-understood'], false],
      [json(400, { detail: 'That recording is too short. Please try again.' }), 'invalid', 'That recording is too short. Please try again.', false],
    ]
    for (const [reply, kind, message, retryable] of cases) {
      const { api } = client({ '/api/session': [sessionReply()], '/api/voice': [reply] })
      await rejects(api.askByVoice(recording()), kind, (error) => {
        assert.equal(error.message, message)
        assert.equal(error.retryable, retryable, kind)
      })
    }
  })

  test('rate limits and voice being off carry their message and Retry-After', async () => {
    const limited = client({
      '/api/session': [sessionReply()],
      '/api/voice': [json(429, { detail: 'Too many voice questions.' }, { 'Retry-After': '42' })],
    })
    await rejects(limited.api.askByVoice(recording()), 'rate-limited', (error) => {
      assert.equal(error.message, 'Too many voice questions.')
      assert.equal(error.retryAfter, 42)
    })
    const off = "Voice questions aren't available right now. You can still type your question."
    const disabled = client({ '/api/session': [sessionReply()], '/api/voice': [json(503, { detail: off })] })
    await rejects(disabled.api.askByVoice(recording()), 'unavailable', (error) => assert.equal(error.message, off))
  })

  test('the typed-question meaning of 413 and 422 is unchanged', async () => {
    const { api } = client({ '/api/session': [sessionReply()], '/api/chat': [json(413, {})] })
    await rejects(api.ask('Hello?'), 'too-large', (error) => assert.equal(error.message, ERROR_MESSAGES['too-large']))
  })

  test('an answer without a transcript or answer is a server error', async () => {
    for (const body of [{ answer: 'x' }, { transcript: 'x' }, { transcript: '  ', answer: 'x' }, null]) {
      const { api } = client({ '/api/session': [sessionReply()], '/api/voice': [json(200, body)] })
      await rejects(api.askByVoice(recording()), 'server')
    }
  })

  test('times out on its own, longer limit', async () => {
    const { api } = client({ '/api/session': [sessionReply()], '/api/voice': [stalled] }, { voiceTimeoutMs: 20 })
    await rejects(api.askByVoice(recording()), 'timeout')
  })

  test('can be cancelled', async () => {
    const controller = new AbortController()
    const { api } = client({ '/api/session': [sessionReply()], '/api/voice': [stalled] })
    const pending = api.askByVoice(recording(), controller.signal)
    setTimeout(() => controller.abort(), 5)
    await rejects(pending, 'cancelled')
  })

  test('a network failure is reported as such', async () => {
    const { api } = client({ '/api/session': [sessionReply()], '/api/voice': [new TypeError('Failed to fetch')] })
    await rejects(api.askByVoice(recording()), 'network')
  })
})
