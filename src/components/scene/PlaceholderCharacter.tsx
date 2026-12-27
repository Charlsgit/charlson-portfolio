import { useFrame } from '@react-three/fiber'
import { useEffect, useState } from 'react'
import { actorPosition, cupHold, orbPosition, stage } from '../../experience/stage'
import { createFigure } from '../../lib/figure'
import { createDenimMaterial } from '../../lib/denim'
import { createRimMaterial, timeUniform } from '../../lib/materials'

const materials = {
  /** Solid black; the soft edge light keeps its folds readable in the dark room. */
  hoodie: createRimMaterial({
    color: '#0d0d0f',
    roughness: 0.8,
    rim: 0.2,
    rimPower: 2.6,
  }),
  jeans: createDenimMaterial(),
  shoes: createRimMaterial({ color: '#1c1e22', roughness: 0.7, rim: 0.06 }),
  skin: createRimMaterial({ color: '#a8765c', roughness: 0.58, rim: 0.08 }),
  hair: createRimMaterial({ color: '#17120f', roughness: 0.5, rim: 0.1 }),
  headset: createRimMaterial({
    color: '#22b455',
    // A little self-colour, so the green survives the blue night lighting
    emissive: '#0c4a22',
    emissiveIntensity: 0.6,
    metalness: 0.1,
    roughness: 0.36,
    rim: 0.08,
  }),
  headsetPad: createRimMaterial({ color: '#15171a', roughness: 0.85, rim: 0.05 }),
}

/** The code-built developer, used until src/assets/models/character.glb exists. */
export function PlaceholderCharacter() {
  const [figure] = useState(() => createFigure(materials))

  /*
   * The figure is kept across hot updates, but the stage module's shared objects are not:
   * they are passed to it and read from it here every frame, so the cup always follows
   * the hand that holds it.
   */
  useFrame(() => {
    figure.orbPosition.copy(orbPosition)
    figure.update(stage, timeUniform.value)
    actorPosition.copy(figure.pelvis.position)
    cupHold.held = figure.cupHold.held
    cupHold.position.copy(figure.cupHold.position)
    cupHold.quaternion.copy(figure.cupHold.quaternion)
  })
  // Fixed pose for the first frame, before the loop starts
  useEffect(() => figure.update(stage, 0), [figure])

  return <primitive object={figure.root} />
}
