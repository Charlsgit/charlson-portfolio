/** Read once at startup: users who ask for less motion get a still scene. */
export const prefersReducedMotion = window.matchMedia(
  '(prefers-reduced-motion: reduce)',
).matches

/** Multiplier applied to ambient animation and camera parallax. */
export const motionScale = prefersReducedMotion ? 0 : 1
