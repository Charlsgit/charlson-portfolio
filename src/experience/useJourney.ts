import gsap from 'gsap'
import { useCallback, useEffect, useRef, useState } from 'react'
import { characterModel } from '../config/character'
import type { Project } from '../config/projects'
import { prefersReducedMotion } from '../lib/motion'
import { framePlace } from '../config/wall'
import { walkToDesk, walkToWindow } from '../lib/walkPath'
import { pressOnce } from '../lib/lampSwitch'
import { resetStage, stage } from './stage'

/** Steps of the visit, in order. FINISHING and APPLICATION come in a later stage. */
export type JourneyState =
  | 'INTRO_STANDING'
  | 'APPROACHING_DESK'
  | 'SITTING_DOWN'
  /** Seated at the desk: the left hand switches the lamp on, before the laptop is opened. */
  | 'SWITCHING_LAMP_ON'
  | 'OPENING_LAPTOP'
  | 'SIGN_IN'
  | 'PORTFOLIO_ACTIVE'
  | 'PROJECT_HOLOGRAM_ACTIVE'
  | 'FINISHING_PORTFOLIO'
  | 'APPLICATION_SUBMISSION'
  | 'SHUTTING_DOWN'
  | 'CLOSING_LAPTOP'
  /** The laptop shut: the left hand switches the lamp off, before anything else. */
  | 'SWITCHING_LAMP_OFF'
  | 'STRETCHING'
  | 'STANDING_UP'
  | 'RETURNING_TO_WINDOW'
  | 'WINDOW_IDLE'

/** What a project can open on the laptop. */
export type WorkspaceKind = 'repository' | 'demo'
export interface ProjectWorkspace {
  project: Project
  kind: WorkspaceKind
}

const SIT_SECONDS = 1.5
const SETTLE_SECONDS = 1
/**
 * Rolling the chair to the desk or away from it, his hands taking hold of the seat before
 * and letting go after; the figure eases the chair's own roll within it.
 */
const SCOOT_SECONDS = 2.2
const LID_SECONDS = 1.7
const CLOSE_UP_SECONDS = 4
/** Setting the cup back on the desk, when he arrives with it. */
const PLACE_SECONDS = 2.2
/** How far through setting it down the cup leaves his hand: it is on the desk by then. */
const PLACE_LET_GO = 0.56
/** Taking the cup from the desk after the stretch. */
const PICKUP_SECONDS = 3.2
/** The left hand out to the lamp's switch, the press, and back to the lap. */
const LAMP_SWITCH_SECONDS = 2

/**
 * The hand's movement to the lamp's switch and back. The timeline only moves the hand:
 * the lamp changes over when the fingertip has the button fully down, and only then. A
 * push button, so each press switches it the other way: on when he arrives, off when he
 * leaves.
 */
function reachForLampSwitch(performance: gsap.core.Timeline, at: number) {
  const press = pressOnce(
    () => stage.lampReach,
    () => {
      stage.lamp = stage.lamp > 0 ? 0 : 1
    },
  )
  return performance
    .to(stage, { lampReach: 1, duration: LAMP_SWITCH_SECONDS, ease: 'none', onUpdate: press }, at)
    .set(stage, { lampReach: 0 }, at + LAMP_SWITCH_SECONDS)
}
/** One sip on the walk back, and where along the walk it starts. */
const SIP_SECONDS = 1.8
const SIP_AT = 0.42

/** The whole performance on one clock, so no step can run early or overlap another. */
function createTimeline(enter: (state: JourneyState) => void) {
  const sit = walkToDesk.seconds
  const settle = sit + SIT_SECONDS
  const scoot = settle + SETTLE_SECONDS * 0.8
  // At the desk, before anything else, he switches the lamp on
  const lampOn = scoot + SCOOT_SECONDS + 0.1
  // Then, arriving with the cup, he first puts it back where it came from
  const reach = lampOn + LAMP_SWITCH_SECONDS + 0.05
  const place = stage.carrying > 0 ? PLACE_SECONDS : 0
  const open = reach + 0.95 + place

  const performance = gsap.timeline()
  // Fully seated, the chair at the desk: the left hand to the lamp's switch, which he
  // presses, and on it comes
  reachForLampSwitch(performance, lampOn)
  if (place) {
    performance
      .to(stage, { place: 1, duration: PLACE_SECONDS, ease: 'none' }, reach)
      .set(stage, { carrying: 0 }, reach + PLACE_SECONDS * PLACE_LET_GO)
      .set(stage, { place: 0 }, reach + place + 0.9)
  }
  return performance
    .call(enter, ['APPROACHING_DESK'], 0)
    .to(stage, { walk: 1, duration: sit, ease: 'none' }, 0)
    .call(enter, ['SITTING_DOWN'], sit)
    .to(stage, { sit: 1, duration: SIT_SECONDS, ease: 'none' }, sit)
    .to(stage, { settle: 1, duration: SETTLE_SECONDS, ease: 'none' }, settle)
    .addLabel('scoot', scoot)
    .to(stage, { scoot: 1, duration: SCOOT_SECONDS, ease: 'none' }, scoot)
    .call(enter, ['SWITCHING_LAMP_ON'], lampOn)
    .to(stage, { hands: 1, duration: 0.9, ease: 'none' }, reach + place)
    .call(enter, ['OPENING_LAPTOP'], open)
    .to(stage, { lid: 1, duration: LID_SECONDS, ease: 'sine.inOut' }, open)
    // The hand lets go of the lid for the keys only once it is fully open
    .to(stage, { type: 1, duration: 0.9, ease: 'none' }, open + LID_SECONDS)
    // Early enough to keep him in view as he rounds the desk
    .to(stage, { camera: 1, duration: sit * 0.7, ease: 'sine.inOut' }, sit * 0.12)
    // Sets off while the lid is still rising, so one movement leads into the next
    .to(
      stage,
      { closeUp: 1, duration: CLOSE_UP_SECONDS, ease: 'sine.inOut' },
      open + LID_SECONDS * 0.6,
    )
    // No position: after everything above has finished
    .call(enter, ['SIGN_IN'])
}

/** Matches the length of the shutdown screen in portfolio.css. */
const SCREEN_SECONDS = 1.9
const STRETCH_SECONDS = 9

/** Power Off: the working day in reverse, with a stretch before he gets up. */
function createShutdown(enter: (state: JourneyState) => void) {
  const dark = SCREEN_SECONDS
  const lid = dark + 1.5
  const lap = lid + LID_SECONDS
  // The laptop shut and his hands back on his lap, he switches the lamp off
  const lampOff = lap + 1.2
  const stretch = lampOff + LAMP_SWITCH_SECONDS + 0.2
  // The cup is taken from the desk before he stands, and carried to the window
  const pickup = stretch + STRETCH_SECONDS + 0.1
  const stand = pickup + PICKUP_SECONDS + 0.1
  const rise = stand + SCOOT_SECONDS
  const leave = rise + SIT_SECONDS + 0.1
  const back = walkToWindow.seconds

  const performance = gsap.timeline()
  // The laptop shut, the left hand to the lamp's switch: he presses it, and it goes out
  reachForLampSwitch(performance, lampOff)
  return performance
    .call(enter, ['SHUTTING_DOWN'], 0)
    .to(stage, { screenOff: 1, duration: 0.6, ease: 'sine.in' }, dark - 0.6)
    .call(enter, ['CLOSING_LAPTOP'], dark)
    .to(stage, { closeUp: 0, duration: 3.4, ease: 'sine.inOut' }, dark)
    // From the keyboard to the lid, which he then brings down by hand
    .to(stage, { type: 0, duration: 0.9, ease: 'none' }, dark + 0.6)
    .to(stage, { lid: 0, duration: LID_SECONDS, ease: 'sine.inOut' }, lid)
    .to(stage, { hands: 0, duration: 1, ease: 'none' }, lap + 0.1)
    .call(enter, ['SWITCHING_LAMP_OFF'], lampOff)
    .call(enter, ['STRETCHING'], stretch)
    .to(stage, { stretch: 1, duration: STRETCH_SECONDS, ease: 'none' }, stretch)
    .to(stage, { pickup: 1, duration: PICKUP_SECONDS, ease: 'none' }, pickup)
    .set(stage, { carrying: 1 }, pickup + PICKUP_SECONDS)
    .call(enter, ['STANDING_UP'], stand)
    .to(stage, { scoot: 0, duration: SCOOT_SECONDS, ease: 'none' }, stand)
    .set(stage, { settle: 0 }, rise)
    .to(stage, { sit: 0, duration: SIT_SECONDS, ease: 'none' }, rise)
    .call(enter, ['RETURNING_TO_WINDOW'], leave)
    .to(stage, { walkBack: 1, duration: back, ease: 'none' }, leave)
    // Linear: the figure eases each part of the sip itself
    .to(stage, { sip: 1, duration: SIP_SECONDS, ease: 'none' }, leave + back * SIP_AT)
    .set(stage, { sip: 0 }, leave + back * SIP_AT + SIP_SECONDS)
    .to(stage, { camera: 0, duration: back * 0.7, ease: 'sine.inOut' }, leave + back * 0.18)
    // No position: after everything above has finished
    .call(() => {
      // The pose he ends in is the one he started from, so this cannot be seen. The cup
      // stays in his hand, and a visit to the Wall of Fame is left undisturbed.
      resetStage()
      enter('WINDOW_IDLE')
    })
}

/** State machine for the visit. Each step is entered only by the timeline before it. */
export function useJourney() {
  const [state, setState] = useState<JourneyState>('INTRO_STANDING')
  const timeline = useRef<gsap.core.Timeline | null>(null)
  const cut = useRef<gsap.core.Timeline | null>(null)
  const projection = useRef<gsap.core.Timeline | null>(null)
  /** The project in the hologram, kept until its panel has fully closed. */
  const [project, setProject] = useState<Project | null>(null)
  const [documentVisible, setDocumentVisible] = useState(false)
  /** Whether the hologram shows the project running, in place of its README. */
  const [running, setRunning] = useState(false)
  const [workspace, setWorkspace] = useState<ProjectWorkspace | null>(null)
  /**
   * The Wall of Fame is looked at apart from the visit: the visit carries on while it is
   * open, and the camera returns to wherever the visit has got to.
   */
  const [wallOpen, setWallOpen] = useState(false)
  const wallMove = useRef<gsap.core.Tween | gsap.core.Timeline | null>(null)
  /** The frame being looked at on the Wall of Fame. */
  const [achievement, setAchievement] = useState<number | null>(null)
  /** Full-screen cover for jumps that should not be seen. */
  const veil = useRef<HTMLDivElement>(null)

  const cutTo = useCallback((action: () => void) => {
    if (cut.current?.isActive()) return
    cut.current = gsap
      .timeline()
      .to(veil.current, { autoAlpha: 1, duration: 0.45, ease: 'power1.in' })
      .call(action)
      .to(veil.current, { autoAlpha: 0, duration: 0.7, ease: 'power1.out' }, '+=0.15')
  }, [])

  const open = useCallback(() => {
    // One performance at a time; further clicks are ignored
    if (timeline.current || cut.current?.isActive() || projection.current?.isActive()) return
    if (wallOpen) return
    const performance = createTimeline(setState)
    timeline.current = performance
    if (prefersReducedMotion) {
      performance.pause()
      cutTo(() => performance.progress(1))
    } else if (characterModel.url) {
      // An imported model may only have a sitting pose, so it starts on the chair
      performance.seek('scoot', false)
    }
  }, [cutTo, wallOpen])

  /** Moves between laptop and projector; ignored while a move is already under way. */
  const moveTo = useCallback((build: (timeline: gsap.core.Timeline) => void) => {
    if (projection.current?.isActive()) return false
    const move = gsap.timeline()
    build(move)
    projection.current = move
    if (prefersReducedMotion) move.progress(1)
    return true
  }, [])

  const selectProject = useCallback(
    (selected: Project) => {
      if (state !== 'PORTFOLIO_ACTIVE') return
      const started = moveTo((move) =>
        move
          .to(stage, { hologram: 1, duration: 3.6, ease: 'sine.inOut' }, 0)
          .to(stage, { projection: 1, duration: 1.9, ease: 'none' }, 2.7)
          .call(setDocumentVisible, [true]),
      )
      if (!started) return
      setProject(selected)
      setState('PROJECT_HOLOGRAM_ACTIVE')
    },
    [state, moveTo],
  )

  /** Folds the hologram away and returns to the laptop, optionally to a workspace. */
  const closeProject = useCallback(
    (kind: WorkspaceKind | null) => {
      if (state !== 'PROJECT_HOLOGRAM_ACTIVE' || !project) return
      const started = moveTo((move) =>
        move
          // Back to the README's light while the panel folds away
          .to(stage, { orb: 0, duration: 1.1, ease: 'sine.inOut', overwrite: 'auto' }, 0)
          // The text fades first, over empty glass
          .to(stage, { projection: 0, duration: 1.1, ease: 'none' }, 0.3)
          .to(stage, { hologram: 0, duration: 3.2, ease: 'sine.inOut' }, 0.9)
          .call(() => {
            setProject(null)
            setState('PORTFOLIO_ACTIVE')
          }),
      )
      if (!started) return
      setDocumentVisible(false)
      setRunning(false)
      setWorkspace(kind && { project, kind })
    },
    [state, project, moveTo],
  )

  /**
   * Runs the project above the projector in place of the README, with the camera moved to
   * the projector, or goes back to the README.
   */
  const toggleRun = useCallback(() => {
    if (state !== 'PROJECT_HOLOGRAM_ACTIVE' || !documentVisible) return
    if (projection.current?.isActive()) return
    const next = !running
    setRunning(next)
    // Linear: the scene eases each part of the change itself
    gsap.to(stage, {
      orb: next ? 1 : 0,
      duration: prefersReducedMotion ? 0 : 3.8,
      ease: 'none',
      overwrite: 'auto',
    })
  }, [state, documentVisible, running])

  const closeWorkspace = useCallback(() => setWorkspace(null), [])

  const signIn = useCallback(
    () => setState((current) => (current === 'SIGN_IN' ? 'PORTFOLIO_ACTIVE' : current)),
    [],
  )

  /**
   * Whether the wall can be visited now. Any time, except during the hologram, which has
   * its own camera, controls and Escape key, and while a cut or a move to or from the
   * projector is under way.
   */
  const wallAvailable = !wallOpen && state !== 'PROJECT_HOLOGRAM_ACTIVE'

  const openWall = useCallback(() => {
    if (!wallAvailable || wallMove.current?.isActive()) return
    if (cut.current?.isActive() || projection.current?.isActive()) return
    // Only the wall's own values: the visit's timeline goes on unchanged underneath
    wallMove.current = gsap.to(stage, {
      gallery: 1,
      duration: prefersReducedMotion ? 0 : 2.4,
      ease: 'sine.inOut',
      overwrite: 'auto',
    })
    setWallOpen(true)
  }, [wallAvailable])

  /** Steps up to one frame, across to another, or back to the whole wall. */
  const selectAchievement = useCallback(
    (index: number | null) => {
      if (!wallOpen || wallMove.current?.isActive()) return
      setAchievement(index)
      const duration = prefersReducedMotion ? 0 : 1.1
      if (index === null) {
        gsap.to(stage, { frame: 0, duration, ease: 'sine.inOut', overwrite: 'auto' })
        return
      }
      const { x, y } = framePlace(index)
      if (stage.frame < 0.01) Object.assign(stage, { frameX: x, frameY: y })
      const focus = { frame: 1, frameX: x, frameY: y }
      gsap.to(stage, { ...focus, duration, ease: 'sine.inOut', overwrite: 'auto' })
    },
    [wallOpen],
  )

  const closeWall = useCallback(() => {
    if (!wallOpen || wallMove.current?.isActive()) return
    const move = gsap
      .timeline()
      .to(stage, { gallery: 0, duration: 2.2, ease: 'sine.inOut', overwrite: 'auto' }, 0)
      .to(stage, { frame: 0, duration: 1.2, ease: 'sine.inOut', overwrite: 'auto' }, 0)
      .call(() => setWallOpen(false))
    if (prefersReducedMotion) move.progress(1)
    wallMove.current = move
    setAchievement(null)
  }, [wallOpen])

  const powerOff = useCallback(() => {
    if (state !== 'PORTFOLIO_ACTIVE' || timeline.current?.isActive() || wallOpen) return
    if (projection.current?.isActive() || cut.current?.isActive()) return
    setWorkspace(null)
    const shutdown = createShutdown(setState)
    timeline.current = shutdown
    // The laptop can be opened again once he is back at the window
    shutdown.eventCallback('onComplete', () => {
      timeline.current = null
    })
    if (prefersReducedMotion) {
      shutdown.pause()
      cutTo(() => shutdown.progress(1))
    }
  }, [state, cutTo, wallOpen])

  useEffect(
    () => () => {
      projection.current?.kill()
      projection.current = null
      timeline.current?.kill()
      cut.current?.kill()
      wallMove.current?.kill()
      timeline.current = null
      resetStage(true)
    },
    [],
  )

  return {
    state,
    veil,
    open,
    project,
    documentVisible,
    running,
    toggleRun,
    workspace,
    selectProject,
    closeProject,
    closeWorkspace,
    powerOff,
    signIn,
    achievement,
    wallOpen,
    wallAvailable,
    openWall,
    selectAchievement,
    closeWall,
  }
}
