import gsap from 'gsap'
import { useCallback, useEffect, useRef, useState } from 'react'
import { characterModel } from '../config/character'
import type { Project } from '../config/projects'
import { prefersReducedMotion } from '../lib/motion'
import { framePlace } from '../config/wall'
import { walkToDesk, walkToWindow } from '../lib/walkPath'
import { resetStage, stage } from './stage'

/** Steps of the visit, in order. FINISHING and APPLICATION come in a later stage. */
export type JourneyState =
  | 'INTRO_STANDING'
  | 'APPROACHING_DESK'
  | 'SITTING_DOWN'
  | 'OPENING_LAPTOP'
  | 'SIGN_IN'
  | 'PORTFOLIO_ACTIVE'
  | 'PROJECT_HOLOGRAM_ACTIVE'
  | 'FINISHING_PORTFOLIO'
  | 'APPLICATION_SUBMISSION'
  | 'SHUTTING_DOWN'
  | 'CLOSING_LAPTOP'
  | 'STRETCHING'
  | 'STANDING_UP'
  | 'RETURNING_TO_WINDOW'
  | 'WINDOW_IDLE'
  /** In front of the Wall of Fame; entered from, and left to, either view of the room. */
  | 'WALL_OF_FAME'

/** What a project can open on the laptop. */
export type WorkspaceKind = 'repository' | 'demo'
export interface ProjectWorkspace {
  project: Project
  kind: WorkspaceKind
}

const SIT_SECONDS = 1.5
const SETTLE_SECONDS = 1
const SCOOT_SECONDS = 1.35
const LID_SECONDS = 1.7
const CLOSE_UP_SECONDS = 4

/** The whole performance on one clock, so no step can run early or overlap another. */
function createTimeline(enter: (state: JourneyState) => void) {
  const sit = walkToDesk.seconds
  const settle = sit + SIT_SECONDS
  const scoot = settle + SETTLE_SECONDS * 0.8
  const open = scoot + SCOOT_SECONDS + 0.1

  return gsap
    .timeline()
    .call(enter, ['APPROACHING_DESK'], 0)
    .to(stage, { walk: 1, duration: sit, ease: 'none' }, 0)
    .call(enter, ['SITTING_DOWN'], sit)
    .to(stage, { sit: 1, duration: SIT_SECONDS, ease: 'none' }, sit)
    .to(stage, { settle: 1, duration: SETTLE_SECONDS, ease: 'none' }, settle)
    .addLabel('scoot', scoot)
    .to(stage, { scoot: 1, duration: SCOOT_SECONDS, ease: 'sine.inOut' }, scoot)
    .to(stage, { hands: 1, duration: 0.9, ease: 'none' }, scoot + SCOOT_SECONDS - 0.85)
    .call(enter, ['OPENING_LAPTOP'], open)
    .to(stage, { lid: 1, duration: LID_SECONDS, ease: 'sine.inOut' }, open)
    .to(stage, { type: 1, duration: 0.9, ease: 'none' }, open + LID_SECONDS * 0.55)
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
const STRETCH_SECONDS = 4.4

/** Power Off: the working day in reverse, with a stretch before he gets up. */
function createShutdown(enter: (state: JourneyState) => void) {
  const dark = SCREEN_SECONDS
  const lid = dark + 1.5
  const lap = lid + LID_SECONDS
  const stretch = lap + 1.3
  const stand = stretch + STRETCH_SECONDS + 0.2
  const rise = stand + SCOOT_SECONDS
  const leave = rise + SIT_SECONDS + 0.1
  const back = walkToWindow.seconds

  return gsap
    .timeline()
    .call(enter, ['SHUTTING_DOWN'], 0)
    .to(stage, { screenOff: 1, duration: 0.6, ease: 'sine.in' }, dark - 0.6)
    .call(enter, ['CLOSING_LAPTOP'], dark)
    .to(stage, { closeUp: 0, duration: 3.4, ease: 'sine.inOut' }, dark)
    // From the keyboard to the lid, which he then brings down by hand
    .to(stage, { type: 0, duration: 0.9, ease: 'none' }, dark + 0.6)
    .to(stage, { lid: 0, duration: LID_SECONDS, ease: 'sine.inOut' }, lid)
    .to(stage, { hands: 0, duration: 1, ease: 'none' }, lap + 0.1)
    .call(enter, ['STRETCHING'], stretch)
    .to(stage, { stretch: 1, duration: STRETCH_SECONDS, ease: 'none' }, stretch)
    .call(enter, ['STANDING_UP'], stand)
    .to(stage, { scoot: 0, duration: SCOOT_SECONDS, ease: 'sine.inOut' }, stand)
    .set(stage, { settle: 0 }, rise)
    .to(stage, { sit: 0, duration: SIT_SECONDS, ease: 'none' }, rise)
    .call(enter, ['RETURNING_TO_WINDOW'], leave)
    .to(stage, { walkBack: 1, duration: back, ease: 'none' }, leave)
    .to(stage, { camera: 0, duration: back * 0.7, ease: 'sine.inOut' }, leave + back * 0.18)
    // No position: after everything above has finished
    .call(() => {
      // The pose he ends in is the one he started from, so this cannot be seen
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
  /** The frame being looked at on the Wall of Fame. */
  const [achievement, setAchievement] = useState<number | null>(null)
  /** The room state to go back to from the wall. */
  const roomState = useRef<JourneyState>('INTRO_STANDING')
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
    const performance = createTimeline(setState)
    timeline.current = performance
    if (prefersReducedMotion) {
      performance.pause()
      cutTo(() => performance.progress(1))
    } else if (characterModel.url) {
      // An imported model may only have a sitting pose, so it starts on the chair
      performance.seek('scoot', false)
    }
  }, [cutTo])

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

  const openWall = useCallback(() => {
    if (state !== 'INTRO_STANDING' && state !== 'WINDOW_IDLE') return
    if (timeline.current || cut.current?.isActive()) return
    const started = moveTo((move) =>
      move.to(stage, { gallery: 1, duration: 2.4, ease: 'sine.inOut' }, 0),
    )
    if (!started) return
    roomState.current = state
    setState('WALL_OF_FAME')
  }, [state, moveTo])

  /** Steps up to one frame, across to another, or back to the whole wall. */
  const selectAchievement = useCallback(
    (index: number | null) => {
      if (state !== 'WALL_OF_FAME' || projection.current?.isActive()) return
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
    [state],
  )

  const closeWall = useCallback(() => {
    if (state !== 'WALL_OF_FAME') return
    const started = moveTo((move) =>
      move
        .to(stage, { gallery: 0, duration: 2.2, ease: 'sine.inOut' }, 0)
        .to(stage, { frame: 0, duration: 1.2, ease: 'sine.inOut' }, 0)
        .call(() => setState(roomState.current)),
    )
    if (started) setAchievement(null)
  }, [state, moveTo])

  const powerOff = useCallback(() => {
    if (state !== 'PORTFOLIO_ACTIVE' || timeline.current?.isActive()) return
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
  }, [state, cutTo])

  useEffect(
    () => () => {
      projection.current?.kill()
      projection.current = null
      timeline.current?.kill()
      cut.current?.kill()
      timeline.current = null
      resetStage()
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
    openWall,
    selectAchievement,
    closeWall,
  }
}
