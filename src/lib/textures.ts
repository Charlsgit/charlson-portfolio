import * as THREE from 'three'


export function drawTexture(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D) => void,
) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (ctx) draw(ctx)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  return texture
}

/** White radial falloff, tinted by the material that uses it. */
function createGlowTexture() {
  return drawTexture(128, 128, (ctx) => {
    const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
    gradient.addColorStop(0, 'rgba(255,255,255,1)')
    gradient.addColorStop(0.35, 'rgba(255,255,255,0.45)')
    gradient.addColorStop(0.7, 'rgba(255,255,255,0.1)')
    gradient.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, 128, 128)
  })
}
export const glowTexture = createGlowTexture()

/** Canvas text does not wait for web fonts, so this paints once more when they are in. */
export function repaintWithFonts(
  texture: ReturnType<typeof drawTexture>,
  paint: (ctx: CanvasRenderingContext2D) => void,
  fonts: string[],
) {
  Promise.all(fonts.map((font) => document.fonts.load(font))).then(
    () => {
      const ctx = texture.image.getContext('2d')
      if (ctx) paint(ctx)
      texture.needsUpdate = true
    },
    () => {},
  )
}

/** Light from a lamp above, spreading and fading down a wall. */
export const spotlightTexture = drawTexture(128, 256, (ctx) => {
  const image = ctx.createImageData(128, 256)
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 128; x++) {
      const down = y / 255
      const spread = 0.1 + down * 0.42
      const side = (x / 127 - 0.5) / spread
      const fade = Math.exp(-side * side * 2.2) * Math.pow(1 - down, 0.8) * Math.min(1, down * 9)
      image.data.set([255, 255, 255, Math.round(255 * fade)], (y * 128 + x) * 4)
    }
  }
  ctx.putImageData(image, 0, 0)
})

/** The laptop's wallpaper: slow ribbons of teal, blue and violet light over deep blue. */
export const wallpaperTexture = drawTexture(1024, 640, (ctx) => {
  const base = ctx.createLinearGradient(0, 0, 1024, 640)
  base.addColorStop(0, '#06263c')
  base.addColorStop(0.55, '#0d3a63')
  base.addColorStop(1, '#2a2462')
  ctx.fillStyle = base
  ctx.fillRect(0, 0, 1024, 640)
  const ribbons = [
    { y: 250, rise: 120, color: '79,216,255', alpha: 0.3 },
    { y: 350, rise: -90, color: '47,107,255', alpha: 0.34 },
    { y: 440, rise: 150, color: '139,92,246', alpha: 0.3 },
    { y: 540, rise: -70, color: '20,120,150', alpha: 0.42 },
  ]
  for (const { y, rise, color, alpha } of ribbons) {
    const fade = ctx.createLinearGradient(0, y - 130, 0, y + 240)
    fade.addColorStop(0, `rgba(${color},${alpha})`)
    fade.addColorStop(1, `rgba(${color},0)`)
    ctx.fillStyle = fade
    ctx.beginPath()
    ctx.moveTo(0, y)
    ctx.bezierCurveTo(300, y - rise, 620, y + rise, 1024, y - rise * 0.6)
    ctx.lineTo(1024, 640)
    ctx.lineTo(0, 640)
    ctx.fill()
  }
})
wallpaperTexture.anisotropy = 8

let wallpaperUrl = ''
/** The same wallpaper for HTML, so texture and interface match exactly. */
export function wallpaperImage() {
  wallpaperUrl ||= wallpaperTexture.image.toDataURL('image/jpeg', 0.92)
  return wallpaperUrl
}
