import { lazy, Suspense, useCallback, useState } from 'react'
import { LoadingScreen } from './components/ui/LoadingScreen'
import { SceneErrorBoundary } from './components/ui/SceneErrorBoundary'

// Split out so the loading screen paints before Three.js downloads
const Experience = lazy(() => import('./components/scene/Experience'))

function App() {
  const [ready, setReady] = useState(false)
  const handleReady = useCallback(() => setReady(true), [])

  return (
    <SceneErrorBoundary>
      <main className="stage" aria-label="Interactive 3D workspace">
        <Suspense fallback={null}>
          <Experience ready={ready} onReady={handleReady} />
        </Suspense>
      </main>
      <LoadingScreen ready={ready} />
    </SceneErrorBoundary>
  )
}

export default App
