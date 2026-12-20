import * as THREE from 'three'
import { palette, room } from '../../config/theme'
import { merge, paint, place, texturedBox } from '../../lib/geometry'
import { createRandom } from '../../lib/random'
import {
  BOOK_VARIANTS,
  bookTexture,
  downlightTexture,
  woodTexture,
} from '../../lib/surfaceTextures'

const HEIGHT = 2.5
const DEPTH = 0.32
const ROWS = 6
const BOARD = 0.028
const BACK = room.back + 0.005
const FRONT = BACK + DEPTH

/** Shelf units on either side of the window: left edge, right edge and columns. */
const UNITS = [
  { x0: -2.72, x1: -1.1, columns: 2 },
  { x0: 1.2, x1: 2.72, columns: 2 },
]

const BOOK_COLORS = [
  '#1f2f46', '#31465c', '#6e2f2a', '#8a6a3c', '#24463d', '#3b3550',
  '#b9b2a4', '#17191d', '#55606b', '#8c4a2f', '#d6cfc0', '#2b5566',
]

/** One book. The front face uses a spine from the atlas; other faces stay blank. */
function createBook(
  size: [number, number, number],
  position: [number, number, number],
  tilt: number,
  variant: number,
  color: string,
) {
  const geometry = new THREE.BoxGeometry(...size)
  const uv = geometry.attributes.uv
  for (let i = 0; i < uv.count; i++) {
    // Box faces run +x, -x, +y, -y, +z, -z with four vertices each
    const isSpine = Math.floor(i / 4) === 4
    const u = isSpine ? uv.getX(i) : 0.5
    uv.setXY(i, (variant + 0.02 + u * 0.96) / BOOK_VARIANTS, isSpine ? uv.getY(i) : 0.01)
  }
  return paint(place(geometry, { position, rotation: [0, 0, tilt] }), color)
}

const profile = (points: [number, number][]) =>
  new THREE.LatheGeometry(
    points.map(([x, y]) => new THREE.Vector2(x, y)),
    20,
  )

/** Small objects that fill the gaps between books. */
const ORNAMENTS: (() => THREE.BufferGeometry[])[] = [
  // Ceramic vase
  () => [
    paint(
      profile([[0, 0], [0.04, 0], [0.066, 0.06], [0.058, 0.12], [0.024, 0.17], [0.03, 0.2]]),
      '#c9c2b6',
    ),
  ],
  // Brass sphere on a plinth
  () => [
    paint(place(new THREE.BoxGeometry(0.09, 0.03, 0.09), { position: [0, 0.015, 0] }), '#1b1d21'),
    paint(place(new THREE.SphereGeometry(0.058, 20, 14), { position: [0, 0.087, 0] }), '#b98a4a'),
  ],
  // Storage box
  () => [
    paint(place(new THREE.BoxGeometry(0.2, 0.15, 0.2), { position: [0, 0.075, 0] }), '#3a4048'),
    paint(place(new THREE.BoxGeometry(0.21, 0.03, 0.21), { position: [0, 0.16, 0] }), '#4a515b'),
  ],
  // Picture frame
  () => [
    paint(
      place(new THREE.BoxGeometry(0.17, 0.22, 0.014), {
        position: [0, 0.11, 0],
        rotation: [-0.14, 0, 0],
      }),
      '#111317',
    ),
    paint(
      place(new THREE.BoxGeometry(0.14, 0.19, 0.004), {
        position: [0, 0.111, 0.009],
        rotation: [-0.14, 0, 0],
      }),
      '#7d93a8',
    ),
  ],
  // Stack of flat books
  () =>
    [0, 1, 2].map((i) =>
      paint(
        place(new THREE.BoxGeometry(0.2 - i * 0.015, 0.028, 0.15), {
          position: [0, 0.014 + i * 0.029, 0],
          rotation: [0, (i - 1) * 0.12, 0],
        }),
        BOOK_COLORS[(i * 5 + 2) % BOOK_COLORS.length],
      ),
    ),
]

function createShelves() {
  const random = createRandom(33)
  const boards: THREE.BufferGeometry[] = []
  const books: THREE.BufferGeometry[] = []
  const ornaments: THREE.BufferGeometry[] = []
  const strips: THREE.BufferGeometry[] = []
  const glows: THREE.BufferGeometry[] = []
  const rowHeight = (HEIGHT - BOARD) / ROWS
  const clearance = rowHeight - BOARD
  const centerZ = (BACK + FRONT) / 2
  let ornamentIndex = 0

  for (const { x0, x1, columns } of UNITS) {
    const width = x1 - x0
    const centerX = (x0 + x1) / 2
    const columnWidth = (width - BOARD) / columns

    boards.push(texturedBox([width, HEIGHT, 0.012], [centerX, HEIGHT / 2, BACK + 0.006]))
    for (let c = 0; c <= columns; c++) {
      boards.push(
        texturedBox(
          [BOARD, HEIGHT, DEPTH],
          [x0 + BOARD / 2 + c * columnWidth, HEIGHT / 2, centerZ],
        ),
      )
    }
    for (let r = 0; r <= ROWS; r++) {
      boards.push(
        texturedBox([width, BOARD, DEPTH - 0.01], [centerX, BOARD / 2 + r * rowHeight, centerZ]),
      )
    }

    for (let r = 0; r < ROWS; r++) {
      const floorY = BOARD + r * rowHeight
      for (let c = 0; c < columns; c++) {
        const left = x0 + BOARD + c * columnWidth
        const inner = columnWidth - BOARD

        strips.push(
          place(new THREE.BoxGeometry(inner - 0.02, 0.005, 0.008), {
            position: [left + inner / 2, floorY + clearance - 0.003, BACK + 0.06],
          }),
        )
        glows.push(
          place(new THREE.PlaneGeometry(inner, clearance), {
            position: [left + inner / 2, floorY + clearance / 2, BACK + 0.015],
          }),
        )

        // Books from the left, sometimes leaving room for an ornament
        const fill = random() < 0.4 ? 1 : random(0.45, 0.68)
        const end = left + inner * fill
        let x = left + 0.006
        while (x < end - 0.045) {
          const thickness = random(0.018, 0.042)
          const tall = clearance * random(0.6, 0.88)
          const deep = random(0.16, 0.21)
          // The last book of a short row leans on its neighbours
          const leans = fill < 1 && x + thickness >= end - 0.045
          books.push(
            createBook(
              [thickness, tall, deep],
              [
                x + thickness / 2 + (leans ? tall * 0.08 : 0),
                floorY + tall / 2,
                BACK + 0.05 + deep / 2 + random(0.01, 0.035),
              ],
              leans ? 0.16 : 0,
              Math.floor(random(0, BOOK_VARIANTS)),
              BOOK_COLORS[Math.floor(random(0, BOOK_COLORS.length))],
            ),
          )
          x += thickness + 0.0015
        }
        if (fill < 1) {
          const ornament = ORNAMENTS[ornamentIndex++ % ORNAMENTS.length]()
          const position = [
            (end + left + inner) / 2 + 0.02,
            floorY,
            BACK + 0.19,
          ] as const
          ornaments.push(...ornament.map((part) => place(part, { position })))
        }
      }
    }
  }

  return {
    boards: merge(boards, { keepUv: true }),
    books: merge(books, { keepUv: true }),
    ornaments: merge(ornaments),
    strips: merge(strips),
    glows: merge(glows, { keepUv: true }),
  }
}
const shelves = createShelves()

/** Both shelf units, in five draw calls. */
export function Bookshelves() {
  return (
    <group>
      <mesh geometry={shelves.boards} castShadow receiveShadow>
        <meshStandardMaterial map={woodTexture} color="#9a8473" roughness={0.55} />
      </mesh>
      <mesh geometry={shelves.books} receiveShadow>
        <meshStandardMaterial map={bookTexture} vertexColors roughness={0.72} />
      </mesh>
      <mesh geometry={shelves.ornaments} receiveShadow>
        <meshStandardMaterial vertexColors roughness={0.38} metalness={0.15} />
      </mesh>
      <mesh geometry={shelves.strips}>
        <meshBasicMaterial color="#ffd9ab" />
      </mesh>
      <mesh geometry={shelves.glows}>
        <meshBasicMaterial
          map={downlightTexture}
          color={palette.warm}
          transparent
          opacity={0.55}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>
    </group>
  )
}
