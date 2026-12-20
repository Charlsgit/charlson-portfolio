/** Scene palette. Cyan and blue lead; violet is reserved for accents. */
export const palette = {
  void: '#04070d',
  cyan: '#4fd8ff',
  blue: '#2f6bff',
  violet: '#8b5cf6',
  /** Practical lights on the shelves, balancing the cool holograms. */
  warm: '#ffb978',
} as const

type Vec3 = [x: number, y: number, z: number]

/** World-space anchors (metres) shared by several components. */
export const layout: {
  deskTop: number
  laptop: Vec3
} = {
  deskTop: 0.74,
  laptop: [0.06, 0.74, -0.17],
}

/** Room shell, in metres. The camera side is left open. */
export const room = {
  halfWidth: 2.8,
  height: 2.9,
  back: -2.6,
  front: 4.6,
  window: { left: -1, right: 1.1, bottom: 0.62, top: 2.4 },
}
