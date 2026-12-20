import {
  createArchitectureTexture,
  createCodeTexture,
  createEmbeddingTexture,
  createHeatmapTexture,
  createTrainingTexture,
} from '../lib/hologramTextures'

export interface Hologram {
  id: string
  label: string
  texture: ReturnType<typeof createCodeTexture>
  position: [x: number, y: number, z: number]
  /** Turn around the vertical axis, in radians. */
  yaw: number
  /** Width in metres; every panel is 3:2. */
  width: number
}

/**
 * Independent panels, grouped left and right so the space around the character stays
 * open. Add an entry to add a panel.
 */
export const holograms: Hologram[] = [
  {
    id: 'training',
    label: 'Training loss',
    texture: createTrainingTexture(),
    position: [-1.52, 1.27, -0.6],
    yaw: 0.75,
    width: 0.68,
  },
  {
    id: 'code',
    label: 'Attention code',
    texture: createCodeTexture(),
    position: [-1.5, 1.83, -1.05],
    yaw: 0.6,
    width: 0.84,
  },
  {
    id: 'architecture',
    label: 'RAG architecture',
    texture: createArchitectureTexture(),
    position: [0.27, 1.8, -1.25],
    yaw: 0.16,
    width: 0.92,
  },
  {
    id: 'embedding',
    label: 'Embedding space',
    texture: createEmbeddingTexture(),
    position: [0.95, 1.31, -1],
    yaw: 0.12,
    width: 0.6,
  },
  {
    id: 'heatmap',
    label: 'Attention weights',
    texture: createHeatmapTexture(),
    position: [1.08, 1.75, -0.85],
    yaw: 0.12,
    width: 0.5,
  },
]
