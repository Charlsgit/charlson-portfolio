/*
 * What hangs on the Wall of Fame. Only confirmed facts belong here: a field left null is
 * shown to visitors as missing. Put certificate images in src/assets/achievements, import
 * them here and set `image`; each one loads only when the wall is visited.
 */

export interface Achievement {
  id: string
  title: string
  /** A stand-in that keeps a space on the wall. Remove once there are real entries. */
  isPlaceholder?: boolean
  image: { src: string; alt: string } | null
  description: string | null
  organisation: string | null
  date: string | null
}

const placeholder = (number: number): Achievement => ({
  id: `placeholder-${number}`,
  title: `Achievement ${number}`,
  isPlaceholder: true,
  image: null,
  description: null,
  organisation: null,
  date: null,
})

export const achievements: Achievement[] = [1, 2, 3, 4, 5, 6].map(placeholder)
