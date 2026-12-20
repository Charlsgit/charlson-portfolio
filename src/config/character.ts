/*
 * The character slot. Save the Blender export at the path below and it replaces the
 * placeholder, with no code changes. See src/assets/models/README.md.
 */

/** The one place that names the model file. Empty when the file does not exist. */
const found = import.meta.glob<string>('../assets/models/character.glb', {
  query: '?url',
  import: 'default',
  eager: true,
})

export const characterModel = {
  url: Object.values(found).at(0) ?? null,

  /** glTF models face +z, and the desk is towards -z. */
  rotationY: Math.PI,
  scale: 1,
  /** Fine adjustment in metres, after the hips have been placed on the seat. */
  offset: [0, 0, 0] as [x: number, y: number, z: number],

  /** Animation to loop. Null picks one named like "sit" or "typing", else the first. */
  clip: null as string | null,
  /** Turn off if the export includes its own chair. */
  showChair: true,
}

/** Where the hip joint rests on the chair, relative to the character's floor point. */
export const HIP_ANCHOR: [x: number, y: number, z: number] = [0, 0.57, 0.04]
