import type { Achievement } from '../config/achievements'
import { drawTexture, repaintWithFonts } from './textures'

const WIDTH = 640
const HEIGHT = 500

/** Breaks a title over at most three lines that fit the mount. */
function wrap(ctx: CanvasRenderingContext2D, text: string, width: number) {
  const lines: string[] = []
  for (const word of text.split(' ')) {
    const longer = lines.length ? `${lines[lines.length - 1]} ${word}` : word
    if (lines.length && ctx.measureText(longer).width <= width) lines[lines.length - 1] = longer
    else lines.push(word)
  }
  return lines.slice(0, 3)
}

/**
 * What hangs inside a frame: a card with the title, replaced by the certificate itself
 * once `loadImage` has fetched it. Each image is fetched once; a failed one may be retried.
 */
export function createCertificate({ title, isPlaceholder, image }: Achievement) {
  const paintCard = (ctx: CanvasRenderingContext2D) => {
    ctx.fillStyle = '#e8e1d2'
    ctx.fillRect(0, 0, WIDTH, HEIGHT)
    ctx.strokeStyle = '#a98a55'
    ctx.lineWidth = 3
    ctx.strokeRect(34, 34, WIDTH - 68, HEIGHT - 68)
    ctx.textAlign = 'center'
    ctx.fillStyle = '#22262b'
    ctx.font = '700 54px Ubuntu, sans-serif'
    const lines = wrap(ctx, title, WIDTH - 130)
    const start = HEIGHT / 2 - (lines.length - 1) * 31 - (isPlaceholder ? 22 : -16)
    lines.forEach((line, i) => ctx.fillText(line, WIDTH / 2, start + i * 62))
    if (isPlaceholder) {
      ctx.fillStyle = '#5d5a51'
      ctx.font = '500 32px Ubuntu, sans-serif'
      ctx.fillText('Placeholder', WIDTH / 2, start + lines.length * 62 + 4)
      ctx.font = '400 27px Ubuntu, sans-serif'
      ctx.fillText('Certificate to be added', WIDTH / 2, start + lines.length * 62 + 46)
    }
  }

  const texture = drawTexture(WIDTH, HEIGHT, paintCard)
  texture.anisotropy = 8
  let requested = false
  let showsImage = false
  repaintWithFonts(
    texture,
    (ctx) => {
      if (!showsImage) paintCard(ctx)
    },
    ['700 54px Ubuntu', '500 32px Ubuntu', '400 27px Ubuntu'],
  )

  const loadImage = () => {
    if (requested || !image) return
    requested = true
    const picture = new Image()
    picture.onload = () => {
      const ctx = texture.image.getContext('2d')
      if (!ctx) return
      showsImage = true
      // Whole certificate on a pale mount, never cropped or stretched
      ctx.fillStyle = '#f3eee3'
      ctx.fillRect(0, 0, WIDTH, HEIGHT)
      const fit = Math.min((WIDTH - 36) / picture.width, (HEIGHT - 36) / picture.height)
      const width = picture.width * fit
      const height = picture.height * fit
      ctx.drawImage(picture, (WIDTH - width) / 2, (HEIGHT - height) / 2, width, height)
      texture.needsUpdate = true
    }
    picture.onerror = () => {
      // The titled card stays up, and another visit may try again
      requested = false
    }
    picture.src = image.src
  }
  return { texture, loadImage }
}
