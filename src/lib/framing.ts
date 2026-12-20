import * as THREE from 'three'
import { laptop } from '../config/laptop'
import { panelCurve, projector } from '../config/projector'
import { frameSize, wall } from '../config/wall'

/*
 * Where the camera stands for the two reading views, and which part of the window each
 * surface then covers. The camera ends up square to the surface and perfectly still, so
 * that part is an exact rectangle: the interface is laid over it as ordinary HTML, drawn
 * at true pixel size, instead of being stretched into place by a 3D transform.
 */

export const FIELD_OF_VIEW = 40
/** Height of the view at one metre. */
const VIEW_HEIGHT = 2 * Math.tan((FIELD_OF_VIEW / 2) * (Math.PI / 180))
/** Share of the view that the laptop's display may fill. */
const FILL = { width: 0.94, height: 0.84 }

const DISPLAY_WIDTH = laptop.display.width * laptop.scale
const DISPLAY_HEIGHT = laptop.display.height * laptop.scale

/** Distance at which the whole display fits a view of this shape. */
export const displayDistance = (aspect: number) =>
  Math.max(
    DISPLAY_HEIGHT / (FILL.height * VIEW_HEIGHT),
    DISPLAY_WIDTH / (FILL.width * VIEW_HEIGHT * aspect),
  )

const { panel } = projector
const PANEL_CENTER = new THREE.Vector3(...panel.center)
/** Along the panel, to its viewers' right, and out of its face. */
const ALONG = new THREE.Vector3(Math.cos(panel.yaw), 0, -Math.sin(panel.yaw))
const OUTWARD = new THREE.Vector3(Math.sin(panel.yaw), 0, Math.cos(panel.yaw))

/**
 * The presentation view: a visitor standing in the front left-hand corner, by the wall.
 * The camera is at eye level and looks straight ahead, diagonally across the room.
 */
const CORNER = new THREE.Vector3(-2.3, 1.6, 4.2)
const CORNER_TURN = 0.471
const CORNER_FORWARD = new THREE.Vector3(Math.sin(CORNER_TURN), 0, -Math.cos(CORNER_TURN))

/** Shape of window the corner view is composed for. */
const CORNER_ASPECT = 16 / 9
/** Below this shape the room no longer fits, and the camera faces the panel alone. */
const ALONE_ASPECT = 1.1
/** How far it then stands from the panel: inside the room, looking over his head. */
const ALONE_DISTANCE = 3.2

/**
 * Height of the hologram view at one metre. Squarer windows get a taller view rather than
 * a narrower one, so the composition from wall to panel is the same on all of them.
 */
const hologramViewHeight = (aspect: number) =>
  aspect < ALONE_ASPECT
    ? panel.width / ((ALONE_DISTANCE - panel.depth) * FILL.width * aspect)
    : VIEW_HEIGHT * Math.max(1, CORNER_ASPECT / aspect)

export const hologramFov = (aspect: number) =>
  2 * Math.atan(hologramViewHeight(aspect) / 2) * (180 / Math.PI)

/** Where the camera stands to read a hologram, and the level direction it looks in. */
export function hologramView(aspect: number) {
  if (aspect >= ALONE_ASPECT) return { position: CORNER, forward: CORNER_FORWARD }
  const forward = OUTWARD.clone().negate()
  const position = PANEL_CENTER.clone().addScaledVector(forward, -ALONE_DISTANCE)
  return { position, forward }
}

/**
 * Camera for the Wall of Fame: the whole wall, or one frame with room beside it for its
 * label (below it, on upright windows). Distances are from the wall's front.
 */
export function wallView(aspect: number) {
  const upright = aspect < 1
  const distance = Math.max(
    (wall.top - wall.bottom + 0.08) / VIEW_HEIGHT,
    (wall.width + 0.1) / (VIEW_HEIGHT * aspect),
  )
  const close = Math.max(
    frameSize.height / ((upright ? 0.4 : 0.52) * VIEW_HEIGHT),
    frameSize.width / ((upright ? 0.86 : 0.48) * VIEW_HEIGHT * aspect),
  )
  return {
    distance,
    middle: (wall.top + wall.bottom) / 2,
    close,
    /** How far past the frame's middle the camera aims, making room for the label. */
    aside: upright ? 0 : close * VIEW_HEIGHT * aspect * 0.19,
    below: upright ? close * VIEW_HEIGHT * 0.24 : 0,
  }
}

export interface Rect {
  left: number
  top: number
  width: number
  height: number
}

export interface Size {
  width: number
  height: number
}

/** Pixel rectangle of a surface `right` and `up` metres from the middle of the view. */
function project(
  size: Size,
  distance: number,
  surface: Size,
  { right, up }: { right: number; up: number },
): Rect {
  const pixelsPerMetre = size.height / (VIEW_HEIGHT * distance)
  const halfWidth = (surface.width * pixelsPerMetre) / 2
  const halfHeight = (surface.height * pixelsPerMetre) / 2
  const centerX = size.width / 2 + right * pixelsPerMetre
  const centerY = size.height / 2 - up * pixelsPerMetre
  // Whole pixels keep the text on the pixel grid
  const left = Math.round(centerX - halfWidth)
  const top = Math.round(centerY - halfHeight)
  return {
    left,
    top,
    width: Math.round(centerX + halfWidth) - left,
    height: Math.round(centerY + halfHeight) - top,
  }
}

export const displayRect = (size: Size) =>
  project(
    size,
    displayDistance(size.width / size.height),
    { width: DISPLAY_WIDTH, height: DISPLAY_HEIGHT },
    { right: 0, up: 0 },
  )

const SAMPLES = 72

/** The seated character's head with the headphones on: a rounded box, see HEAD_POWER. */
const HEAD = {
  center: new THREE.Vector3(0.005, 1.255, 0.335),
  halfWidth: 0.158,
  halfHeight: 0.157,
}
/** 2 would make that outline an ellipse; higher is squarer, like the ear cups. */
const HEAD_POWER = 2.8

/**
 * The curved panel as the camera sees it, at whatever angle it stands. `rect` spans it from
 * end to end, with the height of its middle distance. `bend` gives how a point of that
 * rectangle, in pixels from its top-left corner, shifts down and turns to lie on the glass:
 * nearer parts are taller on screen, and farther parts shorter. `head` is the part of it
 * that the character's head is in front of, or null when he is out of the way.
 */
export function panelSurface(size: Size) {
  const aspect = size.width / size.height
  const { position, forward } = hologramView(aspect)
  const toRight = new THREE.Vector3(-forward.z, 0, forward.x)
  const focal = size.height / hologramViewHeight(aspect)

  // Screen position and scale, in pixels per metre, at points along the curve
  const columns = Array.from({ length: SAMPLES + 1 }, (_, i) => {
    const along = (i / SAMPLES - 0.5) * panel.width
    const point = PANEL_CENTER.clone()
      .addScaledVector(ALONG, along)
      .addScaledVector(OUTWARD, panelCurve(along))
      .sub(position)
    const distance = point.dot(forward)
    return {
      x: size.width / 2 + (point.dot(toRight) * focal) / distance,
      scale: focal / distance,
    }
  })
  const first = columns[0]
  const last = columns[SAMPLES]
  const middle = (first.scale + last.scale) / 2
  const horizon = size.height / 2
  const top = Math.round(
    horizon - (PANEL_CENTER.y + panel.height / 2 - position.y) * middle,
  )
  const left = Math.round(first.x)
  const rect: Rect = {
    left,
    top,
    width: Math.round(last.x) - left,
    height: Math.round(panel.height * middle),
  }

  const scaleAt = (x: number) => {
    let i = 1
    while (i < SAMPLES && columns[i].x < x) i++
    const from = columns[i - 1]
    const to = columns[i]
    return from.scale + ((x - from.x) / (to.x - from.x)) * (to.scale - from.scale)
  }
  const bend = (x: number, y: number) => {
    const below = top + y - horizon
    const shiftAt = (at: number) => below * (scaleAt(at) / middle - 1)
    const column = left + x
    return {
      shift: shiftAt(column),
      angle: Math.atan((shiftAt(column + 6) - shiftAt(column - 6)) / 12),
    }
  }

  const toHead = HEAD.center.clone().sub(position)
  const headScale = focal / toHead.dot(forward)
  const head =
    aspect < ALONE_ASPECT
      ? null
      : {
          x: size.width / 2 + toHead.dot(toRight) * headScale - rect.left,
          y: horizon - toHead.y * headScale - rect.top,
          halfWidth: HEAD.halfWidth * headScale,
          halfHeight: HEAD.halfHeight * headScale,
          power: HEAD_POWER,
        }
  return { rect, bend, head }
}
export type PanelSurface = ReturnType<typeof panelSurface>

export const panelRect = (size: Size) => panelSurface(size).rect
