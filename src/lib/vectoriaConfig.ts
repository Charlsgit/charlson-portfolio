import { flagEnabled } from './featureFlags'
import { apiBaseUrlFor, createVectoriaClient, type VectoriaClient } from './vectoriaApi'

/*
 * Where Vectoria Cloud is, from VITE_VECTORIA_API_URL (see .env.example). It is public
 * configuration baked into the built site, never a secret. A production build needs an https
 * URL; development also accepts http (a local backend). Without a valid URL the orb's console
 * stays off and the rest of the portfolio is unaffected.
 */
const configured = apiBaseUrlFor(import.meta.env.VITE_VECTORIA_API_URL, import.meta.env.PROD)

// A set but rejected URL is a deployment mistake: say so (the URL is public), rather than
// leave the console silently missing. Nothing is said when the URL is simply not set.
if (import.meta.env.VITE_VECTORIA_API_URL && !configured) {
  console.warn(
    import.meta.env.PROD
      ? 'VITE_VECTORIA_API_URL must be an https URL in a production build; the Vectoria console is off.'
      : 'VITE_VECTORIA_API_URL is not a valid http(s) URL; the Vectoria console is off.',
  )
}

/** The one client for the whole visit, so its session is shared; null when not configured. */
export const vectoriaClient: VectoriaClient | null = configured
  ? createVectoriaClient({ baseUrl: configured })
  : null

/*
 * Voice questions (the console's microphone), from VITE_VECTORIA_VOICE: off unless explicitly
 * switched on, and only with the API configured. The backend must enable voice too
 * (VECTORIA_STT_PROVIDER); until it does, a voice question is answered "unavailable".
 */
export const voiceEnabled: boolean = vectoriaClient !== null && flagEnabled(import.meta.env.VITE_VECTORIA_VOICE)

/*
 * Live captions while the visitor speaks, from VITE_VECTORIA_LIVE_CAPTIONS: off unless
 * explicitly switched on, and only with voice. They come from the browser's own speech
 * recognition, which Chrome and Edge run on Google's and Microsoft's online services and
 * Safari on Apple's, so turning them on sends the visitor's audio to those services as well
 * as to Groq. Off, the browser's speech recognition is never started: the recording goes only
 * to the backend (and Groq), and the visitor sees the Groq transcript when the answer arrives.
 */
export const liveCaptionsEnabled: boolean = voiceEnabled && flagEnabled(import.meta.env.VITE_VECTORIA_LIVE_CAPTIONS)
