import gsap from 'gsap'
import { useEffect, useRef, useState } from 'react'

interface LoadingScreenProps {
  /** True once the 3D scene has rendered; fades the screen out. */
  ready: boolean
}

export function LoadingScreen({ ready }: LoadingScreenProps) {
  const root = useRef<HTMLDivElement>(null)
  const [done, setDone] = useState(false)

  useEffect(() => {
    if (!ready) return
    const tween = gsap.to(root.current, {
      autoAlpha: 0,
      duration: 1.1,
      ease: 'power2.inOut',
      onComplete: () => setDone(true),
    })
    return () => {
      tween.kill()
    }
  }, [ready])

  if (done) return null

  return (
    <div ref={root} className="loading-screen" role="status">
      <p>Loading workspace</p>
      <div className="loading-bar" aria-hidden="true" />
    </div>
  )
}
