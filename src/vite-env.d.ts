/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Public base URL of Vectoria Cloud, e.g. https://example.hf.space. Never a secret. */
  readonly VITE_VECTORIA_API_URL?: string
  /** "true" shows the console's microphone for voice questions; anything else leaves it hidden. */
  readonly VITE_VECTORIA_VOICE?: string
  readonly VITE_VECTORIA_LIVE_CAPTIONS?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
