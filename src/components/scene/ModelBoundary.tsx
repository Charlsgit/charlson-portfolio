import { Component, type ReactNode } from 'react'

interface ModelBoundaryProps {
  fallback: ReactNode
  children: ReactNode
}

/** Keeps the scene running when a model file is damaged or cannot be decoded. */
export class ModelBoundary extends Component<ModelBoundaryProps, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error: Error) {
    console.error('Character model failed to load; showing the placeholder.', error)
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}
