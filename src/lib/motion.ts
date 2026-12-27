/*
 * Users who ask for less motion get a still scene. The preference is followed live: these are
 * live bindings (`export let`), so every importer reads the current value, and code that reads
 * them each frame (the orb, the camera, the scene clock) follows a change at once, without a
 * reload. Values read once, such as a sparkle speed set when the scene renders, follow on the
 * next render.
 */

const query =
  typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : null

export let prefersReducedMotion = query?.matches ?? false

/** Multiplier applied to ambient animation and camera parallax. */
export let motionScale = prefersReducedMotion ? 0 : 1

query?.addEventListener?.('change', (event) => {
  prefersReducedMotion = event.matches
  motionScale = event.matches ? 0 : 1
})
