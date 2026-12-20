import { PerformanceMonitor, Sparkles } from '@react-three/drei'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { laptop } from '../../config/laptop'
import { palette } from '../../config/theme'
import { useJourney } from '../../experience/useJourney'
import { displayRect, FIELD_OF_VIEW, panelRect } from '../../lib/framing'
import { timeUniform } from '../../lib/materials'
import { motionScale } from '../../lib/motion'
import { Portfolio } from '../portfolio/Portfolio'
import { ShutdownScreen } from '../portfolio/ShutdownScreen'
import { SignIn } from '../portfolio/SignIn'
import { ProjectDocument } from '../projects/ProjectDocument'
import { SurfaceOverlay } from '../ui/SurfaceOverlay'
import { WallPanel } from '../wall/WallPanel'
import { CameraRig } from './CameraRig'
import { Character } from './Character'
import { Environment } from './Environment'
import { Laptop } from './Laptop'
import { Lighting } from './Lighting'
import { NeuralHologram } from './NeuralHologram'
import { ProjectHologram } from './ProjectHologram'
import { VectoriaOrb } from './VectoriaOrb'
import { WallOfFame } from './WallOfFame'

const MIN_DPR = 0.7
const MAX_DPR = Math.min(window.devicePixelRatio, 1.5)
const START_DPR = Math.min(window.devicePixelRatio, 1)
const DPR_STEP = 0.1

/**
 * Trades resolution for frame rate. Each slowdown also lowers the ceiling, so the
 * resolution settles instead of bouncing around the limit of the GPU.
 */
function AdaptiveResolution({ onChange }: { onChange: (dpr: number) => void }) {
  const state = useRef({ dpr: START_DPR, ceiling: MAX_DPR })

  const apply = (dpr: number) => {
    state.current.dpr = dpr
    onChange(dpr)
  }
  return (
    <PerformanceMonitor
      onIncline={() =>
        apply(Math.min(state.current.ceiling, state.current.dpr + DPR_STEP))
      }
      onDecline={() => {
        const dpr = Math.max(MIN_DPR, state.current.dpr - DPR_STEP)
        state.current.ceiling = dpr
        apply(dpr)
      }}
    />
  )
}

/**
 * Compiles every shader in parallel before the first frame. Left to the first frame,
 * they compile one at a time and block the page for seconds on a modest GPU.
 */
function ShaderWarmup({ onDone }: { onDone: () => void }) {
  const gl = useThree((state) => state.gl)
  const scene = useThree((state) => state.scene)
  const camera = useThree((state) => state.camera)

  useEffect(() => {
    let active = true
    const finish = () => {
      if (active) onDone()
    }
    // On failure, start anyway: shaders then compile as they are first drawn
    gl.compileAsync(scene, camera).then(finish, finish)
    return () => {
      active = false
    }
  }, [gl, scene, camera, onDone])
  return null
}

/** Advances the shared shader clock and reports when the scene is on screen. */
function SceneClock({ onReady }: { onReady: () => void }) {
  const frames = useRef(0)
  useFrame((_, delta) => {
    // Clamped so returning to a background tab does not jump the animation
    timeUniform.value += Math.min(delta, 0.1) * motionScale
    // The first frames upload textures and draw shadows; reveal after those
    if (frames.current < 3 && ++frames.current === 3) onReady()
  })
  return null
}

interface ExperienceProps {
  ready: boolean
  onReady: () => void
}

export default function Experience({ ready, onReady }: ExperienceProps) {
  const [dpr, setDpr] = useState(START_DPR)
  const [compiled, setCompiled] = useState(false)
  const handleCompiled = useCallback(() => setCompiled(true), [])
  const {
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
  } = useJourney()
  const inRoom = state === 'INTRO_STANDING' || state === 'WINDOW_IDLE'
  const [wallFocused, setWallFocused] = useState(false)
  const [laptopFocused, setLaptopFocused] = useState(false)

  // From the moment the camera heads for the laptop until it has fully moved away again,
  // the system pointer stays hidden. It returns with the hologram's text, or once the
  // laptop is shut, so it can never flash up in the middle of a camera move.
  const usingLaptop =
    state === 'OPENING_LAPTOP' ||
    state === 'SIGN_IN' ||
    state === 'PORTFOLIO_ACTIVE' ||
    state === 'SHUTTING_DOWN' ||
    state === 'CLOSING_LAPTOP' ||
    (state === 'PROJECT_HOLOGRAM_ACTIVE' && !documentVisible)
  useLayoutEffect(() => {
    const { classList } = document.documentElement
    classList.toggle('is-using-laptop', usingLaptop)
    return () => classList.remove('is-using-laptop')
  }, [usingLaptop])

  useEffect(() => {
    if (!documentVisible) return
    const closeOnEscape = (event: KeyboardEvent) => {
      // From Vectoria's orb, back to the README; from the README, back to the laptop
      if (event.key === 'Escape') {
        if (running) toggleRun()
        else closeProject(null)
      }
    }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [documentVisible, running, toggleRun, closeProject])

  return (
    <>
      <Canvas
        dpr={dpr}
        shadows="percentage"
        frameloop={compiled ? 'always' : 'never'}
        camera={{ fov: FIELD_OF_VIEW, near: 0.1, far: 24, position: [1.4, 1.9, 3.3] }}
        gl={{ powerPreference: 'high-performance', stencil: false }}
      >
        {/* Mounted once ready, so loading hitches are not measured */}
        {ready && <AdaptiveResolution onChange={setDpr} />}
        <ShaderWarmup onDone={handleCompiled} />
        <SceneClock onReady={onReady} />
        <CameraRig started={ready} />

        <Lighting />
        <Environment />
        <Laptop
          state={state}
          highlighted={laptopFocused}
          onOpen={open}
        />
        <Character />
        <WallOfFame
          available={inRoom}
          open={state === 'WALL_OF_FAME'}
          highlighted={wallFocused}
          selected={achievement}
          onOpen={openWall}
          onSelect={selectAchievement}
        />
        <NeuralHologram />
        <ProjectHologram />
        <VectoriaOrb onReturn={running ? toggleRun : undefined} />
        <Sparkles
          count={48}
          size={1.6}
          speed={0.2 * motionScale}
          opacity={0.28}
          color={palette.cyan}
          scale={[4, 2, 3]}
          position={[0, 1.4, -0.4]}
        />
      </Canvas>

      {/* The laptop's keyboard and screen reader control; its focus lights the 3D cue */}
      {ready && inRoom && (
        <>
          <button
            type="button"
            className="visually-hidden"
            onFocus={() => setLaptopFocused(true)}
            onBlur={() => setLaptopFocused(false)}
            onClick={open}
          >
            Open the laptop
          </button>
          <button
            type="button"
            className="visually-hidden"
            onFocus={() => setWallFocused(true)}
            onBlur={() => setWallFocused(false)}
            onClick={() => {
              setWallFocused(false)
              openWall()
            }}
          >
            View the Wall of Fame
          </button>
        </>
      )}
      {/* With the interface gone, keyboard and screen reader users return this way, or with Escape */}
      {running && project && (
        <button type="button" className="visually-hidden" onClick={toggleRun}>
          {`Back to the ${project.title} README`}
        </button>
      )}
      {state === 'WALL_OF_FAME' && (
        <WallPanel selected={achievement} onSelect={selectAchievement} onClose={closeWall} />
      )}

      {/* Kept while a hologram is read, so the visitor returns to the same place */}
      {(state === 'SIGN_IN' ||
        state === 'PORTFOLIO_ACTIVE' ||
        state === 'PROJECT_HOLOGRAM_ACTIVE' ||
        state === 'SHUTTING_DOWN') && (
        <SurfaceOverlay
          locate={displayRect}
          layoutWidth={{ wide: 1440, narrow: 640 }}
          radius={(laptop.display.radius / laptop.display.width) * 1440}
          visible={state !== 'PROJECT_HOLOGRAM_ACTIVE'}
          aiCursor
        >
          {(narrow) =>
            state === 'SHUTTING_DOWN' ? (
              <ShutdownScreen />
            ) : state === 'SIGN_IN' ? (
              <SignIn onDone={signIn} />
            ) : (
            <Portfolio
              narrow={narrow}
              workspace={workspace}
              onSelectProject={selectProject}
              onCloseWorkspace={closeWorkspace}
              onPowerOff={powerOff}
            />
            )
          }
        </SurfaceOverlay>
      )}
      {project && (
        <SurfaceOverlay
          locate={panelRect}
          clip={false}
          layoutWidth={{ wide: 1300, narrow: 760 }}
          minScale={0.66}
          visible={documentVisible}
        >
          {() => (
            <ProjectDocument
              project={project}
              onClose={() => closeProject(null)}
              onOpenWorkspace={closeProject}
              running={running}
              onRun={project.hologramDemo ? toggleRun : undefined}
            />
          )}
        </SurfaceOverlay>
      )}

      <div ref={veil} className="veil" aria-hidden="true" />
    </>
  )
}
