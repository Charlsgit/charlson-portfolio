import { Component, type ErrorInfo, type ReactNode } from 'react'

/** Shows a readable message when WebGL is unavailable or the scene fails to load. */
export class SceneErrorBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('3D scene failed', error, info.componentStack)
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div className="loading-screen" role="alert">
        <p>The 3D scene could not start.</p>
        <p className="loading-hint">
          Check that hardware acceleration is on in your browser, then reload the page.
        </p>
      </div>
    )
  }
}
