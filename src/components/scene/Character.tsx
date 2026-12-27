import { useFrame } from '@react-three/fiber'
import { useRef } from 'react'
import * as THREE from 'three'
import { characterModel } from '../../config/character'
import { actorPosition, stage } from '../../experience/stage'
import { chairPosition } from '../../lib/figure'
import { glowTexture } from '../../lib/textures'
import { Chair } from './Chair'
import { CharacterModel } from './CharacterModel'
import { Cup } from './Cup'
import { ModelBoundary } from './ModelBoundary'
import { PlaceholderCharacter } from './PlaceholderCharacter'

/**
 * The developer and the chair. The code-built figure walks from the window; an exported
 * model stays seated and rolls up to the desk with the chair.
 */
export function Character() {
  const chair = useRef<THREE.Group>(null)
  const contact = useRef<THREE.Mesh>(null)
  const { url, showChair } = characterModel

  useFrame(() => {
    if (!chair.current || !contact.current) return
    chair.current.position.z = chairPosition(stage)
    contact.current.position.x = actorPosition.x
    contact.current.position.z = actorPosition.z
  })

  return (
    <>
      <group ref={chair} position-z={chairPosition(stage)}>
        {(showChair || !url) && <Chair />}
        {url && (
          <ModelBoundary fallback={null}>
            <CharacterModel url={url} />
          </ModelBoundary>
        )}
      </group>
      {!url && <PlaceholderCharacter />}
      {/* After the figure, so a cup in his hand follows it in the same frame */}
      <Cup />

      {/* Soft contact shadow that follows the feet */}
      <mesh ref={contact} position-y={0.016} rotation-x={-Math.PI / 2} visible={!url}>
        <planeGeometry args={[0.95, 0.95]} />
        <meshBasicMaterial
          map={glowTexture}
          color="#000000"
          transparent
          opacity={0.6}
          depthWrite={false}
        />
      </mesh>
    </>
  )
}
