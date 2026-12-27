import * as THREE from 'three'
import { createLoft, createTaperedTube, merge, place, wrinkle, type LoftRing } from './geometry'
import { createRandom } from './random'

const { smoothstep } = THREE.MathUtils

/*
 * The developer, built from lofted low-poly forms, merged by material and skinned to
 * a small skeleton. The rest pose stands upright with arms and legs straight down and
 * faces -z. Head parts are relative to the head joint.
 */

const SIDES = [-1, 1] as const
const sideName = (side: -1 | 1) => (side < 0 ? 'left' : 'right')

/** Height added to the torso, which is modelled with its hips at 0.55 m. */
const LIFT = 0.425
const HIP = { x: 0.088, y: 0.55 + LIFT }
const KNEE_Y = 0.515
const ANKLE_Y = 0.075
const SHOULDER = { x: 0.178, y: 1 + LIFT, z: -0.034 }
const ELBOW_Y = SHOULDER.y - 0.29
const WRIST_Y = ELBOW_Y - 0.265

interface Joint {
  name: string
  position: [x: number, y: number, z: number]
}

/** Joints of the rest pose. Skin weights refer to them by index. */
export const BIND: Joint[] = [
  { name: 'pelvis', position: [0, HIP.y, 0] },
  { name: 'chest', position: [0, 0.7 + LIFT, 0] },
  { name: 'head', position: [0, 1.155 + LIFT, -0.085] },
  ...SIDES.flatMap((side): Joint[] => {
    const name = sideName(side)
    const arm = side * SHOULDER.x
    return [
      { name: `${name}UpperArm`, position: [arm, SHOULDER.y, SHOULDER.z] },
      { name: `${name}Forearm`, position: [arm, ELBOW_Y, SHOULDER.z] },
      { name: `${name}Hand`, position: [arm, WRIST_Y, SHOULDER.z] },
      { name: `${name}Thigh`, position: [side * HIP.x, HIP.y, 0] },
      { name: `${name}Shin`, position: [side * HIP.x, KNEE_Y, 0] },
      { name: `${name}Foot`, position: [side * HIP.x, ANKLE_Y, 0] },
    ]
  }),
]
const jointIndex = (name: string) => BIND.findIndex((joint) => joint.name === name)

/**
 * Binds a part to one joint, or to two. `blend` then returns how far each vertex
 * follows the second one, from 0 to 1.
 */
function skin(
  geometry: THREE.BufferGeometry,
  first: string,
  second = first,
  blend: (x: number, y: number) => number = () => 0,
) {
  const position = geometry.attributes.position
  const indices = new Uint16Array(position.count * 4)
  const weights = new Float32Array(position.count * 4)
  for (let i = 0; i < position.count; i++) {
    const weight = blend(position.getX(i), position.getY(i))
    indices.set([jointIndex(first), jointIndex(second)], i * 4)
    weights.set([1 - weight, weight], i * 4)
  }
  geometry.setAttribute('skinIndex', new THREE.BufferAttribute(indices, 4))
  geometry.setAttribute('skinWeight', new THREE.BufferAttribute(weights, 4))
  return geometry
}

/** Binds a limb to three joints, each bend spread over a few centimetres. */
function skinLimb(
  geometry: THREE.BufferGeometry,
  joints: [string, string, string],
  upper: (x: number, y: number) => number,
  hingeY: number,
) {
  const position = geometry.attributes.position
  skin(geometry, joints[0], joints[1], upper)
  const { skinIndex, skinWeight } = geometry.attributes
  for (let i = 0; i < position.count; i++) {
    const lower = smoothstep(hingeY + 0.05 - position.getY(i), 0, 0.1)
    skinIndex.setZ(i, jointIndex(joints[2]))
    skinWeight.setX(i, skinWeight.getX(i) * (1 - lower))
    skinWeight.setY(i, skinWeight.getY(i) * (1 - lower))
    skinWeight.setZ(i, lower)
  }
  return geometry
}


/** The hoodie's body, as rings up the torso; heights before LIFT. */
const TORSO: LoftRing[] = [
  { y: 0.47, rx: 0.16, rz: 0.12 },
  { y: 0.56, rx: 0.176, rz: 0.13 },
  { y: 0.7, rx: 0.168, rz: 0.12, z: 0.014 },
  { y: 0.86, rx: 0.188, rz: 0.124, z: 0.01 },
  { y: 0.96, rx: 0.2, rz: 0.118, z: -0.01 },
  { y: 1.025, rx: 0.188, rz: 0.102, z: -0.03 },
  { y: 1.08, rx: 0.132, rz: 0.084, z: -0.048 },
  { y: 1.125, rx: 0.078, rz: 0.068, z: -0.062 },
]

// The same curves createLoft follows, so the pocket lies on the real surface
const torsoShape = new THREE.CatmullRomCurve3(TORSO.map((r) => new THREE.Vector3(r.rx, r.y, r.rz)))
const torsoSpine = new THREE.CatmullRomCurve3(TORSO.map((r) => new THREE.Vector3(0, r.y, r.z ?? 0)))

/** Half-width, half-depth and centre of the torso at a height (before LIFT). */
function torsoAt(y: number) {
  let low = 0
  let high = 1
  for (let i = 0; i < 32; i++) {
    const middle = (low + high) / 2
    if (torsoShape.getPoint(middle).y < y) low = middle
    else high = middle
  }
  const { x: rx, z: rz } = torsoShape.getPoint(low)
  return { rx, rz, z: torsoSpine.getPoint(low).z }
}

/*
 * The kangaroo pocket: one panel sewn to the belly along its bottom and both slanted
 * sides, open along the top. It stands off the body most a little below the middle, lies
 * flat into every sewn edge, and leaves a shallow lip at the top. Heights before LIFT.
 */
const POUCH = { bottom: 0.545, top: 0.745, bottomHalf: 0.135, topHalf: 0.085 }
const POUCH_COLUMNS = 28
const POUCH_ROWS = 16
const POUCH_THICKNESS = 0.0025

/** A point on the pocket: `across` from -1 to 1, `up` from its bottom seam to its top one. */
function pouchPoint(across: number, up: number, extra = 0) {
  const y = THREE.MathUtils.lerp(POUCH.bottom, POUCH.top, up)
  const half = THREE.MathUtils.lerp(POUCH.bottomHalf, POUCH.topHalf, up)
  const x = across * half
  const { rx, rz, z: centre } = torsoAt(y)
  const z = centre - rz * Math.sqrt(Math.max(0, 1 - (x / rx) ** 2))
  // Out from the surface along its normal
  const normal = new THREE.Vector3(x / rx ** 2, 0, (z - centre) / rz ** 2).normalize()
  return new THREE.Vector3(x, y, z).addScaledVector(normal, pouchAway(across, up) + extra)
}

/** The pocket front's deepest stand-off from the belly, before the seams' 4 mm. */
const POUCH_DEPTH = 0.042

/** How far the top's opening stands off the body at its middle, as part of POUCH_DEPTH. */
const POUCH_LIP = 0.22

/**
 * How far the panel stands off the body. Fullest a little below the middle; easing
 * smoothly into the sewn seams at the bottom and both sides rather than rising off them;
 * rounded across. At the top it stays a little open in the middle, closing towards the
 * corners, where the side seams hold it down.
 */
function pouchAway(across: number, up: number) {
  const height = Math.max(
    Math.sin(Math.PI * up ** 0.87) ** 1.2,
    POUCH_LIP * THREE.MathUtils.smoothstep(up, 0.55, 1),
  )
  const width =
    (0.6 + 0.4 * Math.cos((Math.PI / 2) * across) ** 1.5) *
    (1 - THREE.MathUtils.smoothstep(Math.abs(across), 0.7, 1))
  return 0.004 + POUCH_DEPTH * height * width
}

/**
 * How far the inside of the panel reaches into the hoodie along its sewn edges, below
 * the body's own wrinkled relief, so no sliver of light can show between them.
 */
const POUCH_SEWN_IN = 0.007
function pouchSewn(across: number, up: number) {
  return Math.max(
    THREE.MathUtils.smoothstep(Math.abs(across), 0.82, 1),
    1 - THREE.MathUtils.smoothstep(up, 0, 0.14),
  )
}

/** The pocket panel as a thin closed shell, so it reads from inside the openings too. */
function createPouchPanel() {
  const outer: THREE.Vector3[] = []
  const inner: THREE.Vector3[] = []
  for (let j = 0; j <= POUCH_ROWS; j++) {
    for (let i = 0; i <= POUCH_COLUMNS; i++) {
      const across = (i / POUCH_COLUMNS) * 2 - 1
      outer.push(pouchPoint(across, j / POUCH_ROWS))
      const sewn = POUCH_SEWN_IN * pouchSewn(across, j / POUCH_ROWS)
      inner.push(pouchPoint(across, j / POUCH_ROWS, -POUCH_THICKNESS - sewn))
    }
  }
  const positions = [...outer, ...inner].flatMap((v) => [v.x, v.y, v.z])
  const at = (i: number, j: number, inside = false) =>
    j * (POUCH_COLUMNS + 1) + i + (inside ? outer.length : 0)
  const indices: number[] = []
  for (let j = 0; j < POUCH_ROWS; j++) {
    for (let i = 0; i < POUCH_COLUMNS; i++) {
      const [a, b, c, d] = [at(i, j), at(i + 1, j), at(i, j + 1), at(i + 1, j + 1)]
      // The outer face looks away from the body (-z), the inner one towards it
      indices.push(a, c, b, b, c, d)
      const [e, f, g, h] = [at(i, j, true), at(i + 1, j, true), at(i, j + 1, true), at(i + 1, j + 1, true)]
      indices.push(e, f, g, f, h, g)
    }
  }
  // The cut edge all round, faced both ways
  const rim: [number, number][] = []
  for (let i = 0; i < POUCH_COLUMNS; i++) rim.push([i, 0])
  for (let j = 0; j < POUCH_ROWS; j++) rim.push([POUCH_COLUMNS, j])
  for (let i = POUCH_COLUMNS; i > 0; i--) rim.push([i, POUCH_ROWS])
  for (let j = POUCH_ROWS; j > 0; j--) rim.push([0, j])
  rim.forEach(([i, j], k) => {
    const [ni, nj] = rim[(k + 1) % rim.length]
    const [a, b, c, d] = [at(i, j), at(ni, nj), at(i, j, true), at(ni, nj, true)]
    indices.push(a, b, c, b, d, c, a, c, b, b, c, d)
  })
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

/** A seam or hem along the pocket, from one point of it to another. */
function pouchSeam(
  from: [across: number, up: number],
  to: [across: number, up: number],
  radius: number,
) {
  const points = Array.from({ length: 13 }, (_, k) => {
    const t = k / 12
    const across = THREE.MathUtils.lerp(from[0], to[0], t)
    const up = THREE.MathUtils.lerp(from[1], to[1], t)
    const p = pouchPoint(across, up, radius * 0.6)
    return [p.x, p.y, p.z] as [number, number, number]
  })
  return createTaperedTube(points, [radius, radius], 36, 5)
}

/** The pocket with its hems, topstitching and a little slack in the cloth. */
function createPouch() {
  return wrinkle(
    merge([
      createPouchPanel(),
      // Hems: sewn edges along the bottom and both sides; a rolled, slightly heavier edge
      // round the opening at the top, where the cloth is folded back on itself
      pouchSeam([-1, 0], [1, 0], 0.0026),
      pouchSeam([-1, 1], [1, 1], 0.0032),
      pouchSeam([-1, 0], [-1, 1], 0.0026),
      pouchSeam([1, 0], [1, 1], 0.0026),
      // Topstitching: a single row along the bottom, a double row along the top and down
      // each side
      pouchSeam([-0.94, 0.06], [0.94, 0.06], 0.0013),
      pouchSeam([-0.93, 0.95], [0.93, 0.95], 0.0014),
      pouchSeam([-0.9, 0.9], [0.9, 0.9], 0.0014),
      pouchSeam([-0.95, 0.06], [-0.95, 0.94], 0.0014),
      pouchSeam([0.95, 0.06], [0.95, 0.94], 0.0014),
    ]),
    0.0016,
  )
}

export const hoodieGeometry = merge([
  // Body, flexing at the waist
  skin(
    place(
    wrinkle(
        createLoft(TORSO, 44, 36),
        0.0035,
      ),
      { position: [0, LIFT, 0] },
    ),
    'pelvis',
    'chest',
    (_, y) => smoothstep(y - LIFT, 0.62, 0.86),
  ),
  // Kangaroo pocket, moving with the belly it is sewn to
  skin(
    place(createPouch(), { position: [0, LIFT, 0] }),
    'pelvis',
    'chest',
    (_, y) => smoothstep(y - LIFT, 0.62, 0.86),
  ),
  // Hood, folded behind the neck
  skin(
    place(
    wrinkle(
        createTaperedTube(
          [
            [-0.066, 1.065, -0.145],
            [-0.094, 1.108, -0.065],
            [-0.068, 1.118, 0.012],
            [0, 1.092, 0.052],
            [0.068, 1.118, 0.012],
            [0.094, 1.108, -0.065],
            [0.066, 1.065, -0.145],
          ],
          [0.014, 0.026, 0.036, 0.05, 0.036, 0.026, 0.014],
          32,
          14,
        ),
        0.0025,
      ),
      { position: [0, LIFT, 0] },
    ),
    'chest',
  ),
  // Sleeves, shoulder to wrist
  ...SIDES.map((side) =>
    skinLimb(
      wrinkle(
        createTaperedTube(
          [
            [side * 0.1, SHOULDER.y + 0.022, SHOULDER.z],
            [side * 0.172, SHOULDER.y - 0.006, SHOULDER.z],
            [side * 0.184, SHOULDER.y - 0.1, SHOULDER.z],
            [side * 0.178, ELBOW_Y, SHOULDER.z],
            [side * 0.178, WRIST_Y + 0.012, SHOULDER.z],
          ],
          [0.048, 0.06, 0.053, 0.046, 0.032],
          40,
          16,
        ),
        0.0035,
      ),
      ['chest', `${sideName(side)}UpperArm`, `${sideName(side)}Forearm`],
      // The shoulder stays with the chest, so the arm does not tear away from it
      (x, y) =>
        Math.max(
          smoothstep(Math.abs(x), 0.1, 0.19),
          smoothstep(SHOULDER.y - y, 0, 0.09),
        ),
      ELBOW_Y,
    ),
  ),
  // Ribbed cuffs
  ...SIDES.map((side) =>
    skin(
      createTaperedTube(
        [
          [side * 0.178, WRIST_Y + 0.055, SHOULDER.z],
          [side * 0.178, WRIST_Y + 0.025, SHOULDER.z],
          [side * 0.178, WRIST_Y - 0.004, SHOULDER.z],
        ],
        [0.034, 0.037, 0.034],
        6,
        16,
      ),
      `${sideName(side)}Forearm`,
    ),
  ),
])

/**
 * One hand, flat with the palm down and fingers towards -z; the wrist is the origin.
 * `gripping` gives the same hand closed round a mug handle: the same tubes, so the two
 * can be blended vertex for vertex. The fingers curl under the handle's outer bar, which
 * lies across the base of the fingers, and the thumb rests over the top of it.
 */
const createHand = (side: -1 | 1, gripping = false) => [
  place(new THREE.SphereGeometry(0.04, 12, 10), {
    position: [0, 0, -0.038],
    scale: [0.9, 0.42, 1.15],
  }),
  ...[0.005, 0, 0.004, 0.014].map((reach, finger) => {
    const x = side * (finger * 0.018 - 0.027)
    return createTaperedTube(
      gripping
        ? [
            [x, 0.004, -0.063],
            [x - side * 0.002, -0.006, -0.085],
            [x - side * 0.004, -0.04, -0.07],
          ]
        : [
            [x, 0.004, -0.063],
            [x - side * 0.002, 0.008, -0.098 + reach],
            [x - side * 0.004, -0.014, -0.126 + reach],
          ],
      [0.009, 0.0085, 0.0065],
      5,
      6,
    )
  }),
  // Thumb, on the inner side
  createTaperedTube(
    gripping
      ? [
          [side * -0.026, -0.002, -0.028],
          [side * -0.042, -0.012, -0.046],
          [side * -0.05, -0.022, -0.058],
        ]
      : [
          [side * -0.026, -0.002, -0.028],
          [side * -0.046, -0.004, -0.056],
          [side * -0.05, -0.01, -0.082],
        ],
    [0.012, 0.0095, 0.007],
    5,
    6,
  ),
]

/** Where the mug handle's outer bar lies in the closed right hand, from the wrist (bone frame). */
export const GRIP_BAR: [x: number, y: number, z: number] = [0, -0.058, 0.024]

/** Neck and hands. With `rightGrip`, the right hand is closed round a mug handle. */
const createSkin = (rightGrip: boolean) =>
  merge([
    skin(
      createTaperedTube(
        [
          [0, 1.09 + LIFT, -0.052],
          [0, 1.14 + LIFT, -0.07],
          [0, 1.2 + LIFT, -0.1],
        ],
        [0.062, 0.056, 0.056],
        6,
        16,
      ),
      'chest',
      'head',
      (_, y) => smoothstep(y - LIFT, 1.11, 1.18),
    ),
    ...SIDES.flatMap((side) =>
      createHand(side, rightGrip && side > 0).map((part) =>
        skin(
          // Hanging from the wrist, fingers down
          place(part, {
            position: [side * SHOULDER.x, WRIST_Y, SHOULDER.z],
            rotation: [-Math.PI / 2, 0, 0],
          }),
          `${sideName(side)}Hand`,
        ),
      ),
    ),
  ])

/*
 * The right hand's grip is a blend shape on the same mesh, not a joint: the figure turns it
 * up while he holds the cup. Both shapes come from the same tubes, so they match point for point.
 */
export const skinGeometry = createSkin(false)
const gripping = createSkin(true)
skinGeometry.morphAttributes.position = [gripping.attributes.position]
skinGeometry.morphAttributes.normal = [gripping.attributes.normal]

/** A shoe with a flat sole; the ankle is above its heel. */
function createShoe(side: -1 | 1) {
  const shoe = place(new THREE.SphereGeometry(1, 16, 12), {
    position: [side * HIP.x, 0.03, -0.062],
    scale: [0.049, 0.05, 0.142],
  })
  const position = shoe.attributes.position
  for (let i = 0; i < position.count; i++) position.setY(i, Math.max(0.002, position.getY(i)))
  shoe.computeVertexNormals()
  return shoe
}

/** Height of the hem, resting on the shoe. */
export const HEM_Y = 0.048

/** Denim creases: shallow bands behind the knee, and soft stacking above the hem. */
function creaseLeg(geometry: THREE.BufferGeometry, side: -1 | 1) {
  const { position, normal } = geometry.attributes
  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i)
    const angle = Math.atan2(normal.getZ(i), normal.getX(i) * side)
    const knee = Math.exp(-(((y - KNEE_Y) / 0.085) ** 2)) * (0.6 + 0.4 * normal.getZ(i))
    const hem = Math.exp(-(((y - 0.115) / 0.06) ** 2))
    const bands = Math.sin(y * 118 + Math.sin(angle + side) * 1.7)
    const offset = bands * (knee * 0.0034 + hem * 0.0046)
    position.setX(i, position.getX(i) + normal.getX(i) * offset)
    position.setZ(i, position.getZ(i) + normal.getZ(i) * offset)
  }
  geometry.computeVertexNormals()
  return geometry
}

/** Parallel-fit jeans: one width from mid-thigh to hem. */
export const jeansGeometry = merge(
  SIDES.map((side) =>
    skinLimb(
      creaseLeg(
        createTaperedTube(
          [
            [side * HIP.x, HIP.y + 0.03, 0],
            [side * HIP.x, HIP.y - 0.2, 0],
            [side * HIP.x, KNEE_Y, 0],
            [side * HIP.x, 0.28, 0.004],
            [side * HIP.x, HEM_Y, 0.004],
          ],
          [0.079, 0.079, 0.076, 0.075, 0.075],
          68,
          20,
        ),
        side,
      ),
      ['pelvis', `${sideName(side)}Thigh`, `${sideName(side)}Shin`],
      () => 1,
      KNEE_Y,
    ),
  ),
)

export const shoeGeometry = merge(
  SIDES.map((side) => skin(createShoe(side), `${sideName(side)}Foot`)),
)

export const headGeometry = merge([
  createLoft(
    [
      { y: -0.03, rx: 0.035, rz: 0.04, z: -0.04 },
      { y: 0, rx: 0.056, rz: 0.068, z: -0.022 },
      { y: 0.05, rx: 0.07, rz: 0.088, z: -0.01 },
      { y: 0.11, rx: 0.076, rz: 0.096, z: 0 },
      { y: 0.16, rx: 0.066, rz: 0.084, z: 0.004 },
      { y: 0.195, rx: 0.03, rz: 0.038, z: 0.004 },
    ],
    16,
    20,
  ),
  // Ears
  ...SIDES.map((side) =>
    place(new THREE.SphereGeometry(0.02, 10, 8), {
      position: [side * 0.077, 0.075, 0.004],
      scale: [0.45, 1.5, 1],
    }),
  ),
  // Nose and mouth: just enough of a face for when he walks towards the camera
  createTaperedTube(
    [
      [0, 0.104, -0.092],
      [0, 0.08, -0.102],
      [0, 0.064, -0.099],
    ],
    [0.006, 0.0095, 0.0125],
    5,
    8,
  ),
  place(new THREE.SphereGeometry(0.018, 10, 8), {
    position: [0, 0.03, -0.083],
    scale: [1.15, 0.4, 0.7],
  }),
])

/** A skull cap plus overlapping tufts, which break up the outline like real hair. */
function createHairGeometry() {
  const random = createRandom(11)
  const center = new THREE.Vector3(0, 0.108, 0.006)
  const radii = new THREE.Vector3(0.083, 0.1, 0.103)
  const up = new THREE.Vector3(0, 1, 0)
  const unitScale = new THREE.Vector3(1, 1, 1)

  const cap = new THREE.SphereGeometry(1, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.62)
  place(cap, { rotation: [0.42, 0, 0] })
  place(cap, {
    position: [center.x, center.y, center.z],
    scale: [radii.x, radii.y, radii.z],
  })

  const tufts: THREE.BufferGeometry[] = []
  const count = 360
  for (let i = 0; i < count; i++) {
    // Even (Fibonacci) distribution over the scalp
    const y = 1 - (i / count) * 1.62
    const ring = Math.sqrt(1 - y * y)
    const angle = i * 2.399963
    const normal = new THREE.Vector3(Math.cos(angle) * ring, y, Math.sin(angle) * ring)
    // The hairline rises from the nape towards the forehead
    if (y < 0.12 - normal.z * 0.9) continue

    // Strands flow down from the crown, lifting slightly off the scalp
    const direction = new THREE.Vector3(
      random(-0.1, 0.6),
      -1,
      -0.3 * Math.max(0, y),
    )
    direction.addScaledVector(normal, -direction.dot(normal)).normalize()
    direction.addScaledVector(normal, random(0.06, 0.28)).normalize()

    const length = random(0.034, 0.056)
    const position = normal
      .clone()
      .multiply(radii)
      .add(center)
      .addScaledVector(direction, length * 0.28)
    tufts.push(
      new THREE.ConeGeometry(random(0.008, 0.013), length, 5).applyMatrix4(
        new THREE.Matrix4().compose(
          position,
          new THREE.Quaternion().setFromUnitVectors(up, direction),
          unitScale,
        ),
      ),
    )
  }
  // Brows and eyes share the dark hair material
  const face = SIDES.flatMap((side) => [
    createTaperedTube(
      [
        [side * 0.014, 0.112, -0.095],
        [side * 0.03, 0.117, -0.091],
        [side * 0.047, 0.111, -0.079],
      ],
      [0.0036, 0.0042, 0.0026],
      5,
      6,
    ),
    place(new THREE.SphereGeometry(0.0075, 8, 6), {
      position: [side * 0.029, 0.096, -0.0865],
      scale: [1.35, 0.75, 0.7],
    }),
  ])
  return merge([cap, ...tufts, ...face])
}
export const hairGeometry = createHairGeometry()

/** Over-ear headphones: band and shells. The band clears the hair at the crown. */
export const headsetGeometry = merge([
  place(new THREE.TorusGeometry(0.113, 0.0095, 8, 28, Math.PI), {
    position: [0, 0.098, 0],
    scale: [0.95, 1.16, 2.1],
  }),
  ...SIDES.map((side) =>
    place(
      new THREE.LatheGeometry(
        [
          [0, -0.018],
          [0.046, -0.018],
          [0.047, 0],
          [0.043, 0.012],
          [0.034, 0.018],
          [0, 0.02],
        ].map(([x, y]) => new THREE.Vector2(x, y)),
        24,
      ),
      { position: [side * 0.104, 0.078, 0], rotation: [0, 0, side * -Math.PI * 0.5] },
    ),
  ),
])

/** Dark cushions between the shells and the ears. */
export const headsetPadGeometry = merge(
  SIDES.map((side) =>
    place(new THREE.CylinderGeometry(0.044, 0.041, 0.016, 24), {
      position: [side * 0.08, 0.078, 0],
      rotation: [0, 0, side * -Math.PI * 0.5],
    }),
  ),
)
