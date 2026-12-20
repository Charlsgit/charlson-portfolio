import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

type Vec3 = readonly [number, number, number]

/** An elliptical cross-section of a lofted body. */
export interface LoftRing {
  y: number
  rx: number
  rz: number
  z?: number
}

/** Builds an indexed tube from rings of points, closing both ends. */
function skinRings(rings: THREE.Vector3[][], radialSegments: number) {
  const positions: number[] = []
  const indices: number[] = []

  for (const ring of rings) for (const p of ring) positions.push(p.x, p.y, p.z)

  for (let i = 0; i < rings.length - 1; i++) {
    for (let j = 0; j < radialSegments; j++) {
      const a = i * radialSegments + j
      const b = i * radialSegments + ((j + 1) % radialSegments)
      const c = a + radialSegments
      const d = b + radialSegments
      indices.push(a, c, b, b, c, d)
    }
  }

  const addCap = (ringIndex: number, flip: boolean) => {
    const center = new THREE.Vector3()
    for (const p of rings[ringIndex]) center.add(p)
    center.divideScalar(radialSegments)
    const centerIndex = positions.length / 3
    positions.push(center.x, center.y, center.z)
    const start = ringIndex * radialSegments
    for (let j = 0; j < radialSegments; j++) {
      const a = start + j
      const b = start + ((j + 1) % radialSegments)
      if (flip) indices.push(centerIndex, b, a)
      else indices.push(centerIndex, a, b)
    }
  }
  addCap(0, false)
  addCap(rings.length - 1, true)

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

/** Lofts a smooth body through elliptical cross-sections, listed bottom to top. */
export function createLoft(sections: LoftRing[], steps = 20, radialSegments = 20) {
  const shape = new THREE.CatmullRomCurve3(
    sections.map((s) => new THREE.Vector3(s.rx, s.y, s.rz)),
  )
  const spine = new THREE.CatmullRomCurve3(
    sections.map((s) => new THREE.Vector3(0, s.y, s.z ?? 0)),
  )
  const rings = Array.from({ length: steps + 1 }, (_, i) => {
    const { x: rx, y, z: rz } = shape.getPoint(i / steps)
    const { z } = spine.getPoint(i / steps)
    return Array.from({ length: radialSegments }, (_, j) => {
      const angle = (j / radialSegments) * Math.PI * 2
      return new THREE.Vector3(Math.cos(angle) * rx, y, z + Math.sin(angle) * rz)
    })
  })
  return skinRings(rings, radialSegments)
}

/** A tube along `points` whose radius is interpolated between `radii`. */
export function createTaperedTube(
  points: Vec3[],
  radii: number[],
  steps = 14,
  radialSegments = 10,
) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)))
  const frames = curve.computeFrenetFrames(steps)
  const rings = Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps
    const center = curve.getPointAt(t)
    const scaled = t * (radii.length - 1)
    const index = Math.min(Math.floor(scaled), radii.length - 2)
    const radius = THREE.MathUtils.lerp(radii[index], radii[index + 1], scaled - index)
    return Array.from({ length: radialSegments }, (_, j) => {
      // Negative so triangles wind outwards in the Frenet frame
      const angle = (-j / radialSegments) * Math.PI * 2
      return center
        .clone()
        .addScaledVector(frames.normals[i], Math.cos(angle) * radius)
        .addScaledVector(frames.binormals[i], Math.sin(angle) * radius)
    })
  })
  return skinRings(rings, radialSegments)
}

/**
 * Pushes vertices along their normals with layered waves, suggesting cloth folds.
 * Needs a geometry that still shares vertices, so call it before merging.
 */
export function wrinkle(geometry: THREE.BufferGeometry, amount: number) {
  const position = geometry.attributes.position
  const normal = geometry.attributes.normal
  const p = new THREE.Vector3()
  const n = new THREE.Vector3()
  for (let i = 0; i < position.count; i++) {
    p.fromBufferAttribute(position, i)
    n.fromBufferAttribute(normal, i)
    const broad = Math.sin(p.y * 38 + Math.sin(p.x * 17 + p.z * 9) * 2.2)
    const fine = Math.sin(p.y * 71 - p.x * 43 + p.z * 29)
    p.addScaledVector(n, (broad * 0.65 + fine * 0.35) * amount)
    position.setXYZ(i, p.x, p.y, p.z)
  }
  geometry.computeVertexNormals()
  return geometry
}

interface Placement {
  position?: Vec3
  rotation?: Vec3
  scale?: Vec3
}

/** Bakes a transform into a geometry, so static parts can be merged. */
export function place(
  geometry: THREE.BufferGeometry,
  { position = [0, 0, 0], rotation = [0, 0, 0], scale = [1, 1, 1] }: Placement,
) {
  return geometry.applyMatrix4(
    new THREE.Matrix4().compose(
      new THREE.Vector3(...position),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotation)),
      new THREE.Vector3(...scale),
    ),
  )
}

/**
 * A box with UVs in metres, so a texture keeps its real-world scale on every part.
 * The texture's u axis (wood grain) follows the longer side of each face.
 */
export function texturedBox(size: Vec3, position: Vec3, rotation: Vec3 = [0, 0, 0]) {
  const geometry = new THREE.BoxGeometry(...size)
  const [w, h, d] = size
  const faces = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]]
  const uv = geometry.attributes.uv
  // Shifts the pattern per part, so neighbours do not repeat
  const shift = position[0] * 3.7 + position[1] * 5.3 + position[2] * 2.9
  for (let i = 0; i < uv.count; i++) {
    const [across, up] = faces[Math.floor(i / 4)]
    const u = uv.getX(i) * across
    const v = uv.getY(i) * up
    if (across >= up) uv.setXY(i, u + shift, v + shift)
    else uv.setXY(i, v + shift, u + shift)
  }
  return place(geometry, { position, rotation })
}

/** Gives a part a solid vertex colour, so differently coloured parts can be merged. */
export function paint(geometry: THREE.BufferGeometry, color: THREE.ColorRepresentation) {
  const { r, g, b } = new THREE.Color(color)
  const colors = new Float32Array(geometry.attributes.position.count * 3)
  for (let i = 0; i < colors.length; i += 3) colors.set([r, g, b], i)
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  return geometry
}

function roundedRectangle(width: number, height: number, radius: number) {
  const x = width / 2
  const y = height / 2
  return new THREE.Shape()
    .moveTo(-x + radius, -y)
    .lineTo(x - radius, -y)
    .absarc(x - radius, -y + radius, radius, -Math.PI / 2, 0)
    .lineTo(x, y - radius)
    .absarc(x - radius, y - radius, radius, 0, Math.PI / 2)
    .lineTo(-x + radius, y)
    .absarc(-x + radius, y - radius, radius, Math.PI / 2, Math.PI)
    .lineTo(-x, -y + radius)
    .absarc(-x + radius, -y + radius, radius, Math.PI, Math.PI * 1.5)
}

/** A flat rounded rectangle facing +z, with UVs running from 0 to 1 across it. */
export function createRoundedPlane(width: number, height: number, radius: number) {
  const geometry = new THREE.ShapeGeometry(roundedRectangle(width, height, radius), 8)
  const { position, uv } = geometry.attributes
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, position.getX(i) / width + 0.5, position.getY(i) / height + 0.5)
  }
  return geometry
}

/** A thin slab with rounded corners and softened edges, centred, its faces towards z. */
export function createSlab(
  width: number,
  height: number,
  thickness: number,
  radius: number,
  bevel: number,
) {
  return new THREE.ExtrudeGeometry(roundedRectangle(width, height, radius), {
    depth: thickness - bevel * 2,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelOffset: -bevel,
    bevelSegments: 3,
    curveSegments: 8,
  }).translate(0, 0, bevel - thickness / 2)
}

/** Merges parts that share a material into one draw call. */
export function merge(parts: THREE.BufferGeometry[], { keepUv = false } = {}) {
  const compatible = parts.map((part) => {
    // Merging needs matching attributes, and the hand-built parts have no UVs
    if (!keepUv) part.deleteAttribute('uv')
    return part.index ? part.toNonIndexed() : part
  })
  return mergeGeometries(compatible)
}
