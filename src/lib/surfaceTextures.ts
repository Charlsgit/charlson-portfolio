import * as THREE from 'three'
import { createRandom } from './random'
import { drawTexture } from './textures'

/*
 * Surface textures, painted once at startup. Nothing is downloaded, and mirrored
 * wrapping hides the seams.
 */

type Random = ReturnType<typeof createRandom>

/** Blends stretched random cells over the canvas; larger cells give broader patches. */
function addNoise(
  ctx: CanvasRenderingContext2D,
  random: Random,
  cellWidth: number,
  cellHeight: number,
  alpha: number,
) {
  const { width, height } = ctx.canvas
  const cells = document.createElement('canvas')
  cells.width = Math.ceil(width / cellWidth)
  cells.height = Math.ceil(height / cellHeight)
  const cellCtx = cells.getContext('2d')
  if (!cellCtx) return
  const image = cellCtx.createImageData(cells.width, cells.height)
  for (let i = 0; i < image.data.length; i += 4) {
    const value = random(0, 255)
    image.data.set([value, value, value, 255], i)
  }
  cellCtx.putImageData(image, 0, 0)
  ctx.save()
  ctx.globalAlpha = alpha
  ctx.globalCompositeOperation = 'overlay'
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(cells, 0, 0, width, height)
  ctx.restore()
}

function tiling(texture: THREE.Texture, repeatsPerMetre: number) {
  texture.wrapS = texture.wrapT = THREE.MirroredRepeatWrapping
  texture.repeat.setScalar(repeatsPerMetre)
  return texture
}

/** Walnut with the grain along u. */
function createWoodTexture() {
  const random = createRandom(3)
  return tiling(
    drawTexture(512, 512, (ctx) => {
      ctx.fillStyle = '#80654f'
      ctx.fillRect(0, 0, 512, 512)
      addNoise(ctx, random, 256, 40, 0.35)
      addNoise(ctx, random, 170, 9, 0.3)
      addNoise(ctx, random, 90, 2, 0.3)
      // Pores
      ctx.fillStyle = 'rgba(28,14,6,0.28)'
      for (let i = 0; i < 420; i++) {
        ctx.fillRect(random(0, 512), random(0, 512), random(8, 46), 1)
      }
    }),
    1.1,
  )
}
export const woodTexture = createWoodTexture()

/** Mottled plaster or concrete, light so materials can tint it. */
function createConcreteTexture() {
  const random = createRandom(5)
  return tiling(
    drawTexture(512, 512, (ctx) => {
      ctx.fillStyle = '#b4b4b4'
      ctx.fillRect(0, 0, 512, 512)
      addNoise(ctx, random, 128, 128, 0.16)
      addNoise(ctx, random, 40, 40, 0.14)
      addNoise(ctx, random, 9, 9, 0.18)
      addNoise(ctx, random, 2, 2, 0.2)
    }),
    0.5,
  )
}
export const concreteTexture = createConcreteTexture()

/** Woven textile for the rug and the desk mat. */
function createFabricTexture() {
  const random = createRandom(9)
  return tiling(
    drawTexture(256, 256, (ctx) => {
      ctx.fillStyle = '#a8a8a8'
      ctx.fillRect(0, 0, 256, 256)
      for (let y = 0; y < 256; y += 4) {
        for (let x = 0; x < 256; x += 4) {
          const warp = (x / 4 + y / 4) % 2 === 0
          const shade = Math.round(random(70, 150) + (warp ? 50 : 0))
          ctx.fillStyle = `rgb(${shade},${shade},${shade})`
          ctx.fillRect(x, y, warp ? 4 : 3, warp ? 3 : 4)
        }
      }
      addNoise(ctx, random, 60, 60, 0.35)
    }),
    4,
  )
}
export const fabricTexture = createFabricTexture()

/** Denim: diagonal twill with uneven threads, over soft washed patches. Near-white. */
function createDenimTexture() {
  const random = createRandom(27)
  return tiling(
    drawTexture(256, 256, (ctx) => {
      ctx.fillStyle = '#c4c4c4'
      ctx.fillRect(0, 0, 256, 256)
      // Twill lines, drawn past the edges so that the diagonal tiles
      for (let x = -256; x < 256; x += 4) {
        ctx.strokeStyle = `rgba(255,255,255,${random(0.2, 0.55)})`
        ctx.lineWidth = 1.6
        ctx.beginPath()
        ctx.moveTo(x, 256)
        ctx.lineTo(x + 256, 0)
        ctx.stroke()
      }
      // Slubs run down the leg
      addNoise(ctx, random, 2, 26, 0.28)
      addNoise(ctx, random, 48, 64, 0.3)
    }),
    7,
  )
}
export const denimTexture = createDenimTexture()

export const BOOK_VARIANTS = 8

/** Book spines in columns, tinted per book. The bottom edge is blank for other faces. */
export const bookTexture = drawTexture(512, 256, (ctx) => {
  const random = createRandom(21)
  ctx.fillStyle = '#e4e4e4'
  ctx.fillRect(0, 0, 512, 256)
  for (let column = 0; column < BOOK_VARIANTS; column++) {
    const x = column * 64
    // Rounded spine shading
    const shade = ctx.createLinearGradient(x, 0, x + 64, 0)
    shade.addColorStop(0, 'rgba(0,0,0,0.5)')
    shade.addColorStop(0.3, 'rgba(0,0,0,0)')
    shade.addColorStop(0.75, 'rgba(0,0,0,0.05)')
    shade.addColorStop(1, 'rgba(0,0,0,0.55)')
    ctx.fillStyle = shade
    ctx.fillRect(x, 0, 64, 244)
    // Bands, then an unreadable vertical title
    const ink = column % 3 === 0 ? 'rgba(20,20,20,0.75)' : 'rgba(255,255,255,0.95)'
    ctx.fillStyle = ink
    ctx.fillRect(x + 6, 18, 52, 3)
    if (column % 2) ctx.fillRect(x + 6, 25, 52, 2)
    ctx.fillRect(x + 6, 214, 52, 3)
    let y = 46
    while (y < 160) {
      const letter = random(5, 14)
      ctx.fillRect(x + 25, y, random(11, 15), letter)
      y += letter + (random() > 0.75 ? 10 : 3)
    }
  }
})

/** Light falling down from a strip at the top edge. */
export const downlightTexture = drawTexture(64, 128, (ctx) => {
  const falloff = ctx.createLinearGradient(0, 0, 0, 128)
  falloff.addColorStop(0, 'rgba(255,255,255,1)')
  falloff.addColorStop(0.25, 'rgba(255,255,255,0.5)')
  falloff.addColorStop(1, 'rgba(255,255,255,0.04)')
  ctx.fillStyle = falloff
  ctx.fillRect(0, 0, 64, 128)
})

/**
 * Companion to the skyline: every lit window filled with a grey of its own, on black. The
 * city shader uses it to switch windows on and off one at a time.
 */
const windowMap = document.createElement('canvas')
windowMap.width = 1024
windowMap.height = 512

/** Night skyline, slightly out of focus like a real background at this distance. */
export const cityTexture = drawTexture(1024, 512, (ctx) => {
  const random = createRandom(17)
  const map = windowMap.getContext('2d')
  const sky = ctx.createLinearGradient(0, 0, 0, 512)
  sky.addColorStop(0, '#050a18')
  sky.addColorStop(0.5, '#13274a')
  sky.addColorStop(0.78, '#3d4a78')
  sky.addColorStop(1, '#1c2444')
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, 1024, 512)

  const lights = ['#ffd9a0', '#ffe9c9', '#9fd0ff', '#ffb870']
  const rows = [
    { color: '#24345c', top: 190, spread: 150, width: [26, 60], lit: 0.16 },
    { color: '#131e3a', top: 240, spread: 150, width: [40, 86], lit: 0.24 },
    { color: '#080e1e', top: 320, spread: 120, width: [60, 130], lit: 0.3 },
  ] as const
  for (const row of rows) {
    let x = -20
    while (x < 1024) {
      const width = random(row.width[0], row.width[1])
      const top = row.top + random(0, row.spread)
      ctx.globalAlpha = 1
      ctx.fillStyle = row.color
      ctx.fillRect(x, top, width, 512 - top)
      if (map) {
        // Nearer buildings hide the windows behind them
        map.fillStyle = '#000'
        map.fillRect(x, top, width, 512 - top)
      }
      for (let wy = top + 7; wy < 506; wy += 8) {
        for (let wx = x + 5; wx < x + width - 5; wx += 7) {
          if (random() > row.lit) continue
          ctx.globalAlpha = random(0.35, 1)
          ctx.fillStyle = lights[Math.floor(random(0, lights.length))]
          ctx.fillRect(wx, wy, 3.4, 3.8)
          if (map) {
            const id = 30 + ((wx * 37 + wy * 101) % 220)
            map.fillStyle = `rgb(${id},${id},${id})`
            // A little larger than the window, to take in its blurred edge
            map.fillRect(Math.round(wx) - 2, Math.round(wy) - 2, 7, 8)
          }
        }
      }
      x += width + random(-6, 14)
    }
  }

  // Soften once, over the finished picture. A filter that is active while drawing is
  // applied to every window separately, which takes seconds and gigabytes of memory.
  ctx.globalAlpha = 1
  ctx.filter = 'blur(1.2px)'
  ctx.drawImage(ctx.canvas, 0, 0)
  ctx.filter = 'none'

  // Out-of-focus street and signal lights
  ctx.globalCompositeOperation = 'lighter'
  for (let i = 0; i < 70; i++) {
    ctx.globalAlpha = random(0.08, 0.3)
    ctx.fillStyle = ['#ffb060', '#6fb8ff', '#ff7a6a', '#b59cff'][i % 4]
    ctx.beginPath()
    ctx.arc(random(0, 1024), random(330, 512), random(3, 10), 0, Math.PI * 2)
    ctx.fill()
  }
})

export const cityWindows = new THREE.CanvasTexture(windowMap)
cityWindows.magFilter = cityWindows.minFilter = THREE.NearestFilter
cityWindows.generateMipmaps = false
