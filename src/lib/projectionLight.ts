import * as THREE from 'three'
import { projectionLooks } from '../config/projection'
import { stage } from '../experience/stage'

const { smoothstep } = THREE.MathUtils
const readme = new THREE.Color(projectionLooks.readme.light)
const vectoria = new THREE.Color(projectionLooks.vectoria.light)

/**
 * How far the projector has gone over from the README to Vectoria, for everything that
 * changes with it. Brought up to date once a frame from `stage.orb`.
 */
export const projectionLight = {
  /** The README's panel, wide beam and neural core: 1 in full, 0 gone. */
  readme: 1,
  /** Vectoria's compact beam, its particles and glow. */
  beam: 0,
  /** Vectoria's orb itself. */
  orb: 0,
  /** Colour of the lens, the light's source for both. */
  lens: readme.clone(),
}

export function updateProjectionLight() {
  const { orb } = stage
  projectionLight.readme = 1 - smoothstep(orb, 0.02, 0.35)
  projectionLight.beam = smoothstep(orb, 0.5, 0.8)
  projectionLight.orb = smoothstep(orb, 0.62, 1)
  projectionLight.lens.lerpColors(readme, vectoria, smoothstep(orb, 0.3, 0.6))
}
