import { useGLTF } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { characterModel, HIP_ANCHOR } from '../../config/character'
import { motionScale } from '../../lib/motion'

/** Served from /public, so compressed models load without a CDN. */
const DRACO_PATH = `${import.meta.env.BASE_URL}draco/`

/** Matches the hip bone in Mixamo, Rigify, Ready Player Me and most other rigs. */
const HIP_BONE = /hips|pelvis|^(def-?|org-?)?spine$/i
const SEATED_CLIP = /sit|seat|typ/i

function findHips(model: THREE.Object3D) {
  let hips: THREE.Object3D | null = null
  model.traverse((object) => {
    if (!hips && (object as THREE.Bone).isBone && HIP_BONE.test(object.name)) hips = object
  })
  return hips as THREE.Object3D | null
}

function selectClip(clips: THREE.AnimationClip[]) {
  if (characterModel.clip) {
    const named = clips.find(({ name }) => name === characterModel.clip)
    if (named) return named
    console.warn(
      `Character clip "${characterModel.clip}" not found. Available: ${clips.map(({ name }) => name).join(', ') || 'none'}`,
    )
  }
  return clips.find(({ name }) => SEATED_CLIP.test(name)) ?? clips.at(0)
}

/** Poses the model on its first frame, then moves it so the hips meet the seat. */
function prepareModel(model: THREE.Group, clips: THREE.AnimationClip[]) {
  const mixer = new THREE.AnimationMixer(model)
  const clip = selectClip(clips)
  if (clip) mixer.clipAction(clip).play()
  mixer.update(0)

  model.traverse((object) => {
    if (!(object as THREE.Mesh).isMesh) return
    object.castShadow = true
    object.receiveShadow = true
    // Bounds come from the rest pose, so a seated pose could be culled by mistake
    object.frustumCulled = false
  })

  model.position.set(0, 0, 0)
  model.rotation.set(0, characterModel.rotationY, 0)
  model.scale.setScalar(characterModel.scale)
  model.updateMatrixWorld(true)

  const bounds = new THREE.Box3().setFromObject(model, true)
  const height = bounds.max.y - bounds.min.y
  if (height > 1.55 || height < 0.8) {
    console.warn(
      `Character is ${height.toFixed(2)} m tall; a seated adult is about 1.3 m. ` +
        'Check that it is exported in a sitting pose, with transforms applied.',
    )
  }

  // Without a hip bone, the origin is expected on the floor below the hips
  const hips = findHips(model)
  if (hips) {
    const position = hips.getWorldPosition(new THREE.Vector3())
    model.position.set(...HIP_ANCHOR).sub(position)
  }
  const [x, y, z] = characterModel.offset
  model.position.add(new THREE.Vector3(x, y, z))
  return mixer
}

/** The exported character. Suspends while loading, behind the loading screen. */
export function CharacterModel({ url }: { url: string }) {
  const { scene, animations } = useGLTF(url, DRACO_PATH)
  const mixer = useMemo(() => prepareModel(scene, animations), [scene, animations])

  useEffect(() => () => void mixer.stopAllAction(), [mixer])
  useFrame((_, delta) => {
    mixer.update(delta * motionScale)
  })

  return <primitive object={scene} />
}
