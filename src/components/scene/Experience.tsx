import { Sparkles } from '@react-three/drei'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import { laptop } from '../../config/laptop'
import { palette } from '../../config/theme'
import { useJourney } from '../../experience/useJourney'
import { displayRect, FIELD_OF_VIEW, panelRect } from '../../lib/framing'
import { timeUniform } from '../../lib/materials'
import { motionScale } from '../../lib/motion'
import { isOrbFormed, subscribeOrbFormed } from '../../lib/orbActivity'
import { vectoriaClient } from '../../lib/vectoriaConfig'
import { beginOrbVisit, requestOrbActivation } from '../../lib/vectoriaInteraction'
import { Portfolio } from '../portfolio/Portfolio'
import { ShutdownScreen } from '../portfolio/ShutdownScreen'
import { SignIn } from '../portfolio/SignIn'
import { ProjectDocument } from '../projects/ProjectDocument'
import { SurfaceOverlay } from '../ui/SurfaceOverlay'
import { consoleVisible } from '../vectoria/consoleState'
import { VectoriaConsole } from '../vectoria/VectoriaConsole'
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

/**
 * One fixed render resolution for the whole visit: the one the scene opens at. It is
 * never traded away for frame rate, since each such drop (a slow moment, a busy
 * overlay, a tab switch) left the room softer for the rest of the visit.
 */
const RESOLUTION = Math.min(window.devicePixelRatio, 1)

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
    wallOpen,
    wallAvailable,
    openWall,
    selectAchievement,
    closeWall,
  } = useJourney()
  const inRoom = state === 'INTRO_STANDING' || state === 'WINDOW_IDLE'
  const [wallFocused, setWallFocused] = useState(false)
  const [laptopFocused, setLaptopFocused] = useState(false)
  // The orb reports when it has formed; this re-renders only when that changes, never per frame
  const orbFormed = useSyncExternalStore(subscribeOrbFormed, isOrbFormed)
  const showConsole = consoleVisible(running, orbFormed, vectoriaClient !== null, wallOpen)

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
  // The wall can be visited from the laptop too; the room's own pointer is needed there
  const laptopPointer = usingLaptop && !wallOpen
  useLayoutEffect(() => {
    const { classList } = document.documentElement
    classList.toggle('is-using-laptop', laptopPointer)
    return () => classList.remove('is-using-laptop')
  }, [laptopPointer])

  // Each Run Project is a new visit to the orb: its first-click hint shows again
  useEffect(() => {
    if (running) beginOrbVisit()
  }, [running])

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
        dpr={RESOLUTION}
        shadows="percentage"
        frameloop={compiled ? 'always' : 'never'}
        camera={{ fov: FIELD_OF_VIEW, near: 0.1, far: 24, position: [1.4, 1.9, 3.3] }}
        gl={{ powerPreference: 'high-performance', stencil: false }}
      >
        <ShaderWarmup onDone={handleCompiled} />
        <SceneClock onReady={onReady} />
        <CameraRig started={ready} />

        <Lighting />
        <Environment />
        <Laptop
          state={state}
          project={project?.id ?? null}
          highlighted={laptopFocused}
          onOpen={open}
        />
        <Character />
        {/* Open to visits throughout, whatever he is doing; the visit carries on meanwhile */}
        <WallOfFame
          available={ready && wallAvailable}
          open={wallOpen}
          highlighted={wallFocused}
          selected={achievement}
          onOpen={openWall}
          onSelect={selectAchievement}
        />
        <NeuralHologram />
        <ProjectHologram />
        {/* Clicking the formed orb starts Vectoria's interaction (see VectoriaConsole) */}
        <VectoriaOrb onActivate={running ? requestOrbActivation : undefined} />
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
      {ready && inRoom && !wallOpen && (
        <button
          type="button"
          className="visually-hidden"
          onFocus={() => setLaptopFocused(true)}
          onBlur={() => setLaptopFocused(false)}
          onClick={open}
        >
          Open the laptop
        </button>
      )}
      {ready && wallAvailable && (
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
      )}
      {/* With the interface gone, keyboard and screen reader users return this way, or with
          Escape. Once Vectoria's console shows, its own visible Back to README button does. */}
      {running && project && !showConsole && (
        <button type="button" className="visually-hidden" onClick={toggleRun}>
          {`Back to the ${project.title} README`}
        </button>
      )}
      {/* Vectoria's console, under the formed orb. Escape in its field only leaves the field;
          the next Escape is the one above, back to the README, as is its Back to README
          button. Leaving cancels its question, recording and speech. */}
      {showConsole && vectoriaClient && <VectoriaConsole client={vectoriaClient} onExit={toggleRun} />}
      {wallOpen && (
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
          // Hidden while the camera is away at the Wall of Fame
          visible={state !== 'PROJECT_HOLOGRAM_ACTIVE' && !wallOpen}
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
