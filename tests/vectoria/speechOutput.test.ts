// Spoken answers against a fake speech synthesis. Run with: npm test
import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import {
  chooseVoice,
  createSpeechOutput,
  describeChoice,
  isZira,
  languageRank,
  MAX_UTTERANCE_CHARS,
  SPEECH_PITCH,
  SPEECH_RATE,
  splitSentences,
  VOICE_WAIT_MS,
  voiceGender,
  voiceTier,
  ZIRA_RATE,
  type VoiceChoice,
  type SynthesisLike,
  type UtteranceLike,
  type VoiceLike,
} from '../../src/lib/speechOutput.ts'

function fakeSynthesis(initialVoices: VoiceLike[] = [{ lang: 'en-US', localService: true, default: true, name: 'Local' }]) {
  let voices = initialVoices
  const spoken: UtteranceLike[] = []
  const listeners = new Set<() => void>()
  let cancels = 0
  class Utterance implements UtteranceLike {
    text: string
    lang = ''
    voice: VoiceLike | null = null
    volume = 1
    rate = 1
    pitch = 1
    onend: (() => void) | null = null
    onerror: ((event: { error?: string }) => void) | null = null
    constructor(text: string) {
      this.text = text
    }
  }
  const synthesis: SynthesisLike = {
    speak: (utterance) => void spoken.push(utterance),
    cancel: () => void cancels++,
    getVoices: () => voices,
    addEventListener: (_type, listener) => void listeners.add(listener),
    removeEventListener: (_type, listener) => void listeners.delete(listener),
  }
  return {
    env: { synthesis, Utterance },
    spoken,
    listeners,
    cancels: () => cancels,
    loadVoices(next: VoiceLike[]) {
      voices = next
      for (const listener of listeners) listener()
    },
  }
}

describe('sentence splitting', () => {
  test('splits at sentence ends and tidies spaces', () => {
    assert.deepEqual(splitSentences('Hello there.  How are you?\nFine!'), ['Hello there.', 'How are you?', 'Fine!'])
  })

  test('nothing to say gives nothing', () => {
    assert.deepEqual(splitSentences('   '), [])
  })

  test('long sentences break at commas, then at spaces, within the limit', () => {
    const long = `${'word '.repeat(30).trim()}, ${'more '.repeat(40).trim()}.`
    const pieces = splitSentences(long)
    assert.ok(pieces.length > 1)
    assert.ok(pieces.every((piece) => piece.length <= MAX_UTTERANCE_CHARS))
    assert.ok(pieces[0].endsWith(','))
    assert.equal(pieces.join(' ').replace(/\s+/g, ' '), long)
  })

  test('a single unbroken word longer than the limit is still cut', () => {
    const pieces = splitSentences('x'.repeat(450), 200)
    assert.deepEqual(pieces.map((p) => p.length), [200, 200, 50])
  })
})

const v = (name: string, lang: string, extra: Partial<VoiceLike> = {}): VoiceLike => ({ name, lang, localService: true, ...extra })

// Voices as the platforms ship them
const HEERA = v('Microsoft Heera - English (India)', 'en-IN')
const NEERJA = v('Microsoft Neerja Online (Natural) - English (India)', 'en-IN', { localService: false })
const PRABHAT = v('Microsoft Prabhat - English (India)', 'en-IN')
const HAZEL = v('Microsoft Hazel - English (United Kingdom)', 'en-GB')
const GEORGE = v('Microsoft George - English (United Kingdom)', 'en-GB')
const ZIRA = v('Microsoft Zira - English (United States)', 'en-US')
const DAVID = v('Microsoft David - English (United States)', 'en-US', { default: true })
const GOOGLE_US = v('Google US English', 'en-US', { localService: false })
const GOOGLE_UK_FEMALE = v('Google UK English Female', 'en-GB', { localService: false })
const GOOGLE_UK_MALE = v('Google UK English Male', 'en-GB', { localService: false })
const VEENA = v('Veena', 'en-IN')
const SAMANTHA = v('Samantha', 'en-US')
const DANIEL = v('Daniel', 'en-GB')
const ANA = v('Microsoft Ana Online (Natural) - English (United States)', 'en-US', { localService: false })

// Microsoft Zira as Windows browsers list it: Firefox (SAPI5), Chrome and Edge (OneCore)
const ZIRA_DESKTOP = v('Microsoft Zira Desktop - English (United States)', 'en-US')
const ARIA = v('Microsoft Aria Online (Natural) - English (United States)', 'en-US', { localService: false })
const SONIA = v('Microsoft Sonia Online (Natural) - English (United Kingdom)', 'en-GB', { localService: false })

describe('voice choice', () => {
  test('Microsoft Zira comes first, whatever else is installed', () => {
    assert.equal(chooseVoice([DAVID, HEERA, NEERJA, HAZEL, ARIA, GOOGLE_UK_FEMALE, ZIRA]), ZIRA)
    assert.equal(chooseVoice([SAMANTHA, VEENA, ZIRA, DANIEL]), ZIRA)
  })

  test('Indian English is never preferred over Zira (the original voice)', () => {
    assert.equal(chooseVoice([NEERJA, HEERA, ZIRA]), ZIRA)
    assert.equal(languageRank('en-IN'), languageRank('en-AU')) // no special preference
  })

  test('among Zira forms: US English, then the SAPI5 desktop voice the original used', () => {
    assert.equal(chooseVoice([ZIRA, ZIRA_DESKTOP]), ZIRA_DESKTOP)
    assert.equal(chooseVoice([v('Microsoft Zira - English (United Kingdom)', 'en-GB'), ZIRA]), ZIRA)
    assert.ok(isZira(ZIRA) && isZira(ZIRA_DESKTOP) && isZira(v('zira', 'en-US')))
    assert.equal(isZira(v('Microsoft Zirah', 'en-US')), false)
  })

  test('without Zira: other Microsoft English female voices, natural ones first, US English first', () => {
    assert.equal(chooseVoice([GOOGLE_US, SAMANTHA, HAZEL, ARIA, SONIA, DAVID]), ARIA)
    assert.equal(chooseVoice([GOOGLE_US, SAMANTHA, HAZEL, SONIA, DAVID]), SONIA)
    assert.equal(chooseVoice([GOOGLE_US, HAZEL, DAVID]), HAZEL)
    assert.equal(chooseVoice([GOOGLE_US, HEERA, DAVID]), HEERA) // a Microsoft female voice still beats other makers
  })

  test('without any Microsoft female voice: other English female voices, US English first', () => {
    assert.equal(chooseVoice([GOOGLE_UK_FEMALE, GOOGLE_US, DAVID]), GOOGLE_US) // Chrome on a Mac
    assert.equal(chooseVoice([DANIEL, VEENA, SAMANTHA]), SAMANTHA) // Safari
    assert.equal(chooseVoice([DANIEL, VEENA]), VEENA)
  })

  test('the tiers, in order', () => {
    assert.deepEqual(
      [ZIRA, ARIA, GOOGLE_US, v('English (Great Britain)', 'en-GB'), ANA, DAVID].map(voiceTier),
      [0, 1, 2, 3, 4, 5],
    )
  })

  test('language tags are read loosely; other languages are never chosen', () => {
    assert.equal(languageRank('en-US'), 0)
    assert.equal(languageRank('en_US'), 0) // Android writes underscores
    assert.equal(languageRank('EN-gb'), 1)
    assert.equal(languageRank('en-IN'), 2)
    assert.equal(languageRank('hi-IN'), null)
    assert.equal(chooseVoice([v('Google हिन्दी', 'hi-IN'), v('Lekha', 'hi-IN')]), null)
    assert.equal(chooseVoice([]), null)
  })

  test('gender is read from the names the platforms use', () => {
    assert.equal(voiceGender(GOOGLE_UK_FEMALE), 'female') // "Female" also contains "male"
    assert.equal(voiceGender(GOOGLE_UK_MALE), 'male')
    assert.equal(voiceGender(GOOGLE_US), 'female')
    assert.equal(voiceGender(ZIRA), 'female')
    assert.equal(voiceGender(PRABHAT), 'male')
    assert.equal(voiceGender(ANA), 'child')
    assert.equal(voiceGender(v('English (Great Britain)', 'en-GB')), 'unknown') // Linux espeak
  })

  test('without a female voice: unknown voices, then children, then male', () => {
    assert.equal(chooseVoice([DAVID, GEORGE]), DAVID) // US English first
    const espeak = v('English (Great Britain)', 'en-GB')
    assert.equal(chooseVoice([DAVID, espeak, ANA]), espeak)
    assert.equal(chooseVoice([DAVID, ANA]), ANA)
  })

  test('the choice is deterministic: the order voices arrive in makes no difference', () => {
    const voices = [SAMANTHA, v('Allison', 'en-US'), DAVID, v('Ava', 'en-US'), GOOGLE_UK_FEMALE]
    const first = chooseVoice(voices)
    for (let i = 0; i < 5; i++) {
      const shuffled = [...voices.slice(i), ...voices.slice(0, i)].reverse()
      assert.equal(chooseVoice(shuffled), first)
    }
    assert.equal(first?.name, 'Allison') // equally good: by name
  })
})

describe('saying which voice speaks', () => {
  test('Zira is described as Zira; anything else as a fallback; never the other way round', () => {
    assert.deepEqual(describeChoice(ZIRA), { voice: ZIRA, zira: true, description: 'Microsoft Zira: "Microsoft Zira - English (United States)" (en-US)' })
    const fallback = describeChoice(ARIA)
    assert.equal(fallback.zira, false)
    assert.match(fallback.description, /^Fallback, Microsoft Zira is not available: "Microsoft Aria Online/)
    assert.equal(describeChoice(null).zira, false)
    assert.match(describeChoice(null).description, /default voice/)
  })

  test('the choice is reported once, and again only when it changes', () => {
    const fake = fakeSynthesis([DAVID, ARIA])
    const choices: VoiceChoice[] = []
    const speech = createSpeechOutput(fake.env, { onVoiceChosen: (choice) => choices.push(choice) })
    assert.deepEqual(choices.map((c) => [c.voice, c.zira]), [[ARIA, false]])
    fake.loadVoices([DAVID, ARIA]) // nothing new
    fake.loadVoices([DAVID, ARIA, ZIRA]) // Zira arrives before anything was spoken
    assert.deepEqual(choices.map((c) => [c.voice, c.zira]), [[ARIA, false], [ZIRA, true]])
    speech.speak('Hello.')
    assert.equal(fake.spoken[0].voice, ZIRA)
    assert.equal(choices.length, 2)
  })

  test('voices not loaded yet are not reported as a choice; the default is, if it is used', () => {
    const fake = fakeSynthesis([])
    const choices: VoiceChoice[] = []
    const timers: (() => void)[] = []
    const speech = createSpeechOutput(
      { ...fake.env, setTimeout: (run: () => void) => timers.push(run), clearTimeout: () => {} },
      { onVoiceChosen: (choice) => choices.push(choice) },
    )
    assert.equal(choices.length, 0)
    speech.speak('Hello.')
    timers[0]()
    assert.deepEqual(choices.map((c) => [c.voice, c.zira]), [[null, false]])
  })
})

describe('speech output', () => {
  test('speaks one utterance per sentence, in English, and reports the end once', () => {
    const fake = fakeSynthesis()
    const speech = createSpeechOutput(fake.env)
    let ended = 0
    speech.speak('First sentence. Second one.', () => ended++)
    assert.equal(speech.speaking, true)
    assert.deepEqual(fake.spoken.map((u) => u.text), ['First sentence.', 'Second one.'])
    assert.ok(fake.spoken.every((u) => u.lang === 'en-US' && u.voice?.name === 'Local'))
    assert.equal(fake.spoken[0].onend, null)
    fake.spoken[1].onend?.()
    assert.equal(ended, 1)
    assert.equal(speech.speaking, false)
  })

  test('a new answer replaces the one being spoken, whose late end is ignored', () => {
    const fake = fakeSynthesis()
    const speech = createSpeechOutput(fake.env)
    const ends: string[] = []
    speech.speak('Old answer.', () => ends.push('old'))
    const old = fake.spoken[0]
    speech.speak('New answer.', () => ends.push('new'))
    assert.deepEqual(ends, ['old'], 'the replaced answer is reported as ended')
    assert.ok(fake.cancels() >= 1)
    old.onend?.()
    assert.deepEqual(ends, ['old'])
    fake.spoken[1].onend?.()
    assert.deepEqual(ends, ['old', 'new'])
  })

  test('cancel stops speaking and reports the end; cancelling again does nothing', () => {
    const fake = fakeSynthesis()
    const speech = createSpeechOutput(fake.env)
    let ended = 0
    speech.speak('Something to say.', () => ended++)
    speech.cancel()
    speech.cancel()
    assert.equal(ended, 1)
    assert.equal(speech.speaking, false)
  })

  test('interruptions caused by cancelling are not errors; real errors end the answer', () => {
    const fake = fakeSynthesis()
    const speech = createSpeechOutput(fake.env)
    let ended = 0
    speech.speak('One. Two.', () => ended++)
    fake.spoken[0].onerror?.({ error: 'interrupted' })
    assert.equal(ended, 0)
    fake.spoken[0].onerror?.({ error: 'synthesis-failed' })
    assert.equal(ended, 1)
    assert.equal(speech.speaking, false)
  })

  test('voices that load later are picked up, and dispose stops listening', () => {
    const fake = fakeSynthesis([])
    const speech = createSpeechOutput(fake.env)
    fake.loadVoices([{ lang: 'en-GB', localService: true, name: 'Late' }])
    speech.speak('Hello.')
    assert.equal(fake.spoken[0].voice?.name, 'Late')
    assert.equal(fake.spoken[0].lang, 'en-GB')
    speech.dispose()
    assert.equal(fake.listeners.size, 0)
  })

  test('priming speaks one silent utterance, once', () => {
    const fake = fakeSynthesis()
    const speech = createSpeechOutput(fake.env)
    speech.prime()
    speech.prime()
    assert.equal(fake.spoken.length, 1)
    assert.equal(fake.spoken[0].volume, 0)
  })

  test('without speech synthesis, nothing is spoken and the end is reported at once', () => {
    const speech = createSpeechOutput({})
    let ended = 0
    assert.equal(speech.supported, false)
    speech.prime()
    speech.speak('Hello.', () => ended++)
    speech.cancel()
    speech.dispose()
    assert.equal(ended, 1)
    assert.equal(speech.speaking, false)
  })

  test('an empty answer is not spoken', () => {
    const fake = fakeSynthesis()
    const speech = createSpeechOutput(fake.env)
    let ended = 0
    speech.speak('  ', () => ended++)
    assert.equal(fake.spoken.length, 0)
    assert.equal(ended, 1)
  })
})

describe('Vectoria\'s voice', () => {
  function withTimers(fake: ReturnType<typeof fakeSynthesis>) {
    const timers: { run: () => void; ms: number }[] = []
    const env = {
      ...fake.env,
      setTimeout: (run: () => void, ms: number) => timers.push({ run, ms }),
      clearTimeout: (handle: unknown) => {
        const timer = timers[(handle as number) - 1]
        if (timer) timer.run = () => {}
      },
    }
    return { env, timers }
  }

  test('Zira speaks at the original pace (pyttsx3 rate 175 is SAPI +1), at natural pitch', () => {
    const fake = fakeSynthesis([DAVID, HEERA, ZIRA])
    const speech = createSpeechOutput(fake.env)
    speech.speak('Hello there. How can I help?')
    assert.equal(speech.voice, ZIRA)
    assert.ok(fake.spoken.every((u) => u.voice === ZIRA && u.lang === 'en-US'))
    assert.ok(fake.spoken.every((u) => u.rate === ZIRA_RATE && u.pitch === SPEECH_PITCH))
    // pyttsx3's SAPI5 driver: int(log(175 / 156.63, 1.11)) = 1, one SAPI step (about 1.11x)
    assert.equal(Math.trunc(Math.log(175 / 156.63) / Math.log(1.11)), 1)
    assert.ok(ZIRA_RATE > 1.05 && ZIRA_RATE < 1.15)
    assert.equal(SPEECH_PITCH, 1)
  })

  test('a fallback voice speaks at its own normal pace', () => {
    const fake = fakeSynthesis([DAVID, ARIA])
    const speech = createSpeechOutput(fake.env)
    speech.speak('Hello.')
    assert.equal(fake.spoken[0].voice, ARIA)
    assert.equal(fake.spoken[0].rate, SPEECH_RATE)
    assert.equal(SPEECH_RATE, 1)
  })

  test('an answer due before voices have loaded waits for them, then uses the chosen voice', () => {
    const fake = fakeSynthesis([])
    const { env } = withTimers(fake)
    const speech = createSpeechOutput(env)
    let ended = 0
    speech.speak('Hello.', () => ended++)
    assert.equal(fake.spoken.length, 0)
    assert.equal(speech.speaking, true)
    fake.loadVoices([DAVID, HAZEL])
    assert.equal(fake.spoken.length, 1)
    assert.equal(fake.spoken[0].voice, HAZEL)
    fake.spoken[0].onend?.()
    assert.equal(ended, 1)
  })

  test('voices that never load: the answer is spoken in the default voice after a short wait', () => {
    const fake = fakeSynthesis([])
    const { env, timers } = withTimers(fake)
    const speech = createSpeechOutput(env)
    speech.speak('Hello.')
    assert.equal(timers[0].ms, VOICE_WAIT_MS)
    timers[0].run()
    assert.equal(fake.spoken.length, 1)
    assert.equal(fake.spoken[0].voice, null)
    assert.equal(fake.spoken[0].lang, 'en-US')
  })

  test('interrupting while waiting for voices stops the answer for good', () => {
    const fake = fakeSynthesis([])
    const { env, timers } = withTimers(fake)
    const speech = createSpeechOutput(env)
    let ended = 0
    speech.speak('Hello.', () => ended++)
    speech.cancel()
    assert.equal(ended, 1)
    fake.loadVoices([HAZEL])
    timers[0].run()
    assert.equal(fake.spoken.length, 0)
  })

  test('engines with only onvoiceschanged are heard too, and left as they were', () => {
    const fake = fakeSynthesis([])
    const synthesis = fake.env.synthesis as SynthesisLike
    delete synthesis.addEventListener
    delete synthesis.removeEventListener
    const previous = () => {}
    synthesis.onvoiceschanged = previous
    const speech = createSpeechOutput(fake.env)
    assert.notEqual(synthesis.onvoiceschanged, previous)
    ;(synthesis as unknown as { getVoices: () => VoiceLike[] }).getVoices = () => [GEORGE, ZIRA]
    synthesis.onvoiceschanged?.()
    assert.equal(speech.voice, ZIRA)
    speech.dispose()
    assert.equal(synthesis.onvoiceschanged, previous)
  })

  test('every answer keeps the same voice, even when a better one loads later', () => {
    const fake = fakeSynthesis([DAVID, HAZEL])
    const speech = createSpeechOutput(fake.env)
    speech.speak('First answer.')
    fake.loadVoices([DAVID, HAZEL, ZIRA]) // even Zira, arriving mid-conversation, doesn't change the voice
    speech.speak('Second answer.')
    speech.speak('Third answer.')
    assert.deepEqual(fake.spoken.map((u) => u.voice), [HAZEL, HAZEL, HAZEL])
  })

  test('if the voice disappears, the next best is used from then on', () => {
    const fake = fakeSynthesis([DAVID, HAZEL])
    const speech = createSpeechOutput(fake.env)
    speech.speak('First answer.')
    fake.loadVoices([DAVID, ZIRA])
    speech.speak('Second answer.')
    assert.equal(fake.spoken[1].voice, ZIRA)
  })

  test('before anything is spoken, voices that load later can still improve the choice', () => {
    const fake = fakeSynthesis([DAVID])
    const speech = createSpeechOutput(fake.env)
    fake.loadVoices([DAVID, VEENA])
    speech.speak('Hello.')
    assert.equal(fake.spoken[0].voice, VEENA)
  })

  test('a click on the orb stops the answer at once, whatever the voice', () => {
    const fake = fakeSynthesis([HEERA])
    const speech = createSpeechOutput(fake.env)
    let ended = 0
    speech.speak('One. Two. Three.', () => ended++)
    const before = fake.cancels()
    speech.cancel()
    assert.equal(fake.cancels(), before + 1)
    assert.equal(speech.speaking, false)
    assert.equal(ended, 1)
    fake.spoken[2].onend?.() // the cancelled answer's late end changes nothing
    assert.equal(ended, 1)
  })

  test('a browser with no English voice still speaks, in its default voice', () => {
    const fake = fakeSynthesis([v('Google Deutsch', 'de-DE')])
    const speech = createSpeechOutput(fake.env)
    speech.speak('Hello.')
    assert.equal(fake.spoken[0].voice, null)
    assert.equal(fake.spoken[0].lang, 'en-US')
  })
})

describe('word timing for the orb (read-only)', () => {
  test('each spoken word is reported; sentence boundaries are not', () => {
    const fake = fakeSynthesis([ZIRA])
    let words = 0
    const speech = createSpeechOutput(fake.env, { onBoundary: () => words++ })
    speech.speak('Hello there. How can I help?')
    fake.spoken[0].onboundary?.({ name: 'word', charIndex: 0 })
    fake.spoken[0].onboundary?.({ name: 'word', charIndex: 6 })
    fake.spoken[0].onboundary?.({ name: 'sentence', charIndex: 0 })
    fake.spoken[1].onboundary?.({ charIndex: 0 }) // engines that omit the name report words
    assert.equal(words, 3)
  })

  test('an interrupted answer reports nothing more', () => {
    const fake = fakeSynthesis([ZIRA])
    let words = 0
    const speech = createSpeechOutput(fake.env, { onBoundary: () => words++ })
    speech.speak('First answer.')
    const old = fake.spoken[0]
    speech.cancel()
    old.onboundary?.({ name: 'word' })
    speech.speak('Second answer.')
    old.onboundary?.({ name: 'word' })
    fake.spoken[1].onboundary?.({ name: 'word' })
    assert.equal(words, 1)
  })

  test('a failing listener never affects speech', () => {
    const fake = fakeSynthesis([ZIRA])
    let ended = 0
    const speech = createSpeechOutput(fake.env, {
      onBoundary: () => {
        throw new Error('listener broke')
      },
    })
    speech.speak('Hello.', () => ended++)
    assert.doesNotThrow(() => fake.spoken[0].onboundary?.({ name: 'word' }))
    fake.spoken[0].onend?.()
    assert.equal(ended, 1)
    assert.equal(fake.spoken[0].voice, ZIRA)
    assert.equal(fake.spoken[0].rate, ZIRA_RATE)
  })

  test('voices without word boundaries simply report none; speech is unchanged', () => {
    const fake = fakeSynthesis([GOOGLE_US])
    let words = 0
    const speech = createSpeechOutput(fake.env, { onBoundary: () => words++ })
    speech.speak('Hello there.')
    fake.spoken[0].onend?.()
    assert.equal(words, 0)
    assert.equal(speech.speaking, false)
  })
})

