/*
 * The orb in the 3D scene and Vectoria's console in the page share no React state, so two
 * plain module stores connect them, like orbActivity:
 *
 * - Activation: clicking the orb asks the console to act (start or stop listening, stop
 *   speaking, or open the chat). The console subscribes while it is shown; with no console,
 *   a click does nothing.
 * - Hint: the console says what the orb should invite ("Click the orb to interact with
 *   Vectoria."), or null; the orb shows it above itself.
 */

type Listener = () => void

const activationListeners = new Set<Listener>()

/** Called by the orb when it is clicked. */
export function requestOrbActivation(): void {
  for (const listener of activationListeners) listener()
}

/** For the console: hears every orb click while subscribed. */
export function subscribeOrbActivation(listener: Listener): () => void {
  activationListeners.add(listener)
  return () => {
    activationListeners.delete(listener)
  }
}

let hint: string | null = null
const hintListeners = new Set<Listener>()

/** Set by the console; listeners hear only changes. */
export function setOrbHint(next: string | null): void {
  if (next === hint) return
  hint = next
  for (const listener of hintListeners) listener()
}

export function getOrbHint(): string | null {
  return hint
}

/** For useSyncExternalStore. */
export function subscribeOrbHint(listener: Listener): () => void {
  hintListeners.add(listener)
  return () => {
    hintListeners.delete(listener)
  }
}

/*
 * Where the orb is on screen, so the console can sit beside it: its centre and radius in CSS
 * pixels, as the orb's own frame loop projects them, or null while it isn't shown. Reported
 * only when it moves by a pixel or more (in practice, when the window is resized).
 */
export interface OrbScreen {
  x: number
  y: number
  radius: number
  /** Where the middle of the hint above the orb is, vertically. */
  hintY: number
}

let orbScreen: OrbScreen | null = null
const screenListeners = new Set<Listener>()

export function setOrbScreen(next: OrbScreen | null): void {
  const same =
    next === orbScreen ||
    (next !== null &&
      orbScreen !== null &&
      Math.abs(next.x - orbScreen.x) < 1 &&
      Math.abs(next.y - orbScreen.y) < 1 &&
      Math.abs(next.radius - orbScreen.radius) < 1 &&
      Math.abs(next.hintY - orbScreen.hintY) < 1)
  if (same) return
  orbScreen = next
  for (const listener of screenListeners) listener()
}

export function getOrbScreen(): OrbScreen | null {
  return orbScreen
}

export function subscribeOrbScreen(listener: Listener): () => void {
  screenListeners.add(listener)
  return () => {
    screenListeners.delete(listener)
  }
}

/*
 * The hint above the orb is for the first click of each visit: it shows when the visitor runs
 * the Vectoria project (Run Project), and goes as soon as they first click the orb, staying
 * away for the rest of that visit. Running the project again starts a new visit. Memory only:
 * nothing is stored between visits or page loads.
 */
let hintDismissed = false
const visitListeners = new Set<Listener>()

function setHintDismissed(next: boolean): void {
  if (next === hintDismissed) return
  hintDismissed = next
  for (const listener of visitListeners) listener()
}

/** A new visit to the orb (Run Project): the hint shows again. */
export function beginOrbVisit(): void {
  setHintDismissed(false)
}

/** The visitor clicked the orb (or its microphone button): no more hint this visit. */
export function dismissOrbHint(): void {
  setHintDismissed(true)
}

export function isOrbHintDismissed(): boolean {
  return hintDismissed
}

/** For useSyncExternalStore. */
export function subscribeOrbVisit(listener: Listener): () => void {
  visitListeners.add(listener)
  return () => {
    visitListeners.delete(listener)
  }
}

/** The hint sits this far above the orb's glass (CSS pixels, whatever the window's size)... */
export const ORB_HINT_GAP = 16
/** ...and is at most this tall over two: two short lines, for the console's layout to avoid. */
export const ORB_HINT_HALF_HEIGHT = 24
