import { portfolio } from '../config/portfolio'
import { projects } from '../config/projects'
import { drawTexture, wallpaperTexture } from './textures'

/*
 * The laptop's screen as the 3D display shows it while a project's hologram is open. The
 * live interface is HTML laid over the display, which only lines up with it from in front
 * of the laptop; from the hologram's view it is set aside, and this picture of the same
 * desktop, open at Projects, stands in for it, the chosen project's card picked out.
 * Measurements follow the desktop's layout (portfolio.css), 1440 by about 904.
 */

const LAYOUT = { width: 1440, height: 904 }
/** Drawn at 80%: plenty for a screen seen from across the desk. */
const SCALE = 0.8
const MENU_BAR = 34
const DOCK_ZONE = 70
const WINDOW = { top: MENU_BAR + 26, side: 26, title: 40, radius: 14 }
const COLUMN = 1120
const CARD = { gap: 22, height: 210, radius: 10, padding: 28 }

const DISPLAY_FONT = `'SF Pro Display', -apple-system, BlinkMacSystemFont, 'Segoe UI Variable Display', 'Segoe UI', sans-serif`
const TEXT_FONT = `'SF Pro Text', -apple-system, BlinkMacSystemFont, 'Segoe UI Variable Text', 'Segoe UI', sans-serif`

const INK = '#eaf7fd'
const INK_SOFT = '#a9c6d5'
const CYAN = '#4fd8ff'

/** Lines of `text` no wider than `width`, at most `limit` of them, the last cut short. */
function wrap(ctx: CanvasRenderingContext2D, text: string, width: number, limit: number) {
  const lines: string[] = []
  for (const word of text.split(' ')) {
    const longer = lines.length ? `${lines[lines.length - 1]} ${word}` : word
    if (lines.length && ctx.measureText(longer).width <= width) lines[lines.length - 1] = longer
    else lines.push(word)
  }
  if (lines.length > limit) {
    lines.length = limit
    lines[limit - 1] = `${lines[limit - 1].replace(/\s+\S*$/, '')}…`
  }
  return lines
}

function paint(ctx: CanvasRenderingContext2D, selected: string | null) {
  const { width, height } = LAYOUT
  ctx.save()
  ctx.scale(SCALE, SCALE)
  ctx.textBaseline = 'alphabetic'

  // Desktop and menu bar
  ctx.drawImage(wallpaperTexture.image as HTMLCanvasElement, 0, 0, width, height)
  ctx.fillStyle = 'rgba(3,10,18,0.66)'
  ctx.fillRect(0, 0, width, MENU_BAR)
  ctx.fillStyle = INK
  let x = 19
  for (const [index, label] of ['Portfolio', 'File', 'View', 'Window'].entries()) {
    ctx.font = `${index ? 400 : 600} 17px ${TEXT_FONT}`
    ctx.fillText(label, x, 23)
    x += ctx.measureText(label).width + 22
  }

  // The window
  const win = {
    x: WINDOW.side,
    y: WINDOW.top,
    w: width - WINDOW.side * 2,
    h: height - WINDOW.top - DOCK_ZONE,
  }
  ctx.save()
  ctx.shadowColor = 'rgba(0,0,0,0.55)'
  ctx.shadowBlur = 50
  ctx.shadowOffsetY = 24
  const glass = ctx.createLinearGradient(0, win.y, 0, win.y + win.h)
  glass.addColorStop(0, 'rgba(10,24,38,0.95)')
  glass.addColorStop(1, 'rgba(6,15,25,0.97)')
  ctx.fillStyle = glass
  ctx.beginPath()
  ctx.roundRect(win.x, win.y, win.w, win.h, WINDOW.radius)
  ctx.fill()
  ctx.restore()
  ctx.strokeStyle = 'rgba(140,210,240,0.18)'
  ctx.lineWidth = 1
  ctx.stroke()

  // Title bar
  ctx.save()
  ctx.clip()
  ctx.fillStyle = 'rgba(255,255,255,0.03)'
  ctx.fillRect(win.x, win.y, win.w, WINDOW.title)
  ctx.fillStyle = 'rgba(127,196,230,0.12)'
  ctx.fillRect(win.x, win.y + WINDOW.title, win.w, 1)
  for (const [index, colour] of ['#ff5f57', '#febc2e', '#28c840'].entries()) {
    ctx.fillStyle = colour
    ctx.beginPath()
    ctx.arc(win.x + 16 + 7.5 + index * 24, win.y + WINDOW.title / 2, 7.5, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.fillStyle = INK_SOFT
  ctx.font = `500 16px ${TEXT_FONT}`
  ctx.textAlign = 'center'
  ctx.fillText(`${portfolio.name} — Projects`, width / 2, win.y + 26)
  ctx.textAlign = 'left'

  // Projects, in the content column, cut off by the window as when scrolled to the top
  const left = win.x + (win.w - COLUMN) / 2
  let top = win.y + WINDOW.title + 44
  ctx.fillStyle = INK
  ctx.font = `600 48px ${DISPLAY_FONT}`
  ctx.fillText('Projects', left, top + 46)
  top += 55 + 32
  const cardWidth = (COLUMN - CARD.gap) / 2
  projects.forEach((project, index) => {
    const cx = left + (index % 2) * (cardWidth + CARD.gap)
    const cy = top + Math.floor(index / 2) * (CARD.height + CARD.gap)
    const chosen = project.id === selected
    ctx.beginPath()
    ctx.roundRect(cx, cy, cardWidth, CARD.height, CARD.radius)
    if (project.featured) {
      const fill = ctx.createLinearGradient(cx, cy, cx + cardWidth * 0.6, cy + CARD.height)
      fill.addColorStop(0, 'rgba(79,216,255,0.12)')
      fill.addColorStop(0.6, '#0d2335')
      fill.addColorStop(1, '#0d2335')
      ctx.fillStyle = fill
    } else {
      ctx.fillStyle = chosen ? '#123550' : '#0d2335'
    }
    ctx.fill()
    ctx.strokeStyle = chosen
      ? CYAN
      : project.featured
        ? 'rgba(79,216,255,0.55)'
        : 'rgba(127,196,230,0.2)'
    ctx.lineWidth = chosen ? 3 : 1
    ctx.stroke()

    let line = cy + CARD.padding
    const textLeft = cx + CARD.padding
    const textWidth = cardWidth - CARD.padding * 2
    if (project.featured) {
      ctx.font = `500 17px ${TEXT_FONT}`
      ctx.fillStyle = CYAN
      ctx.fillText(project.featured, textLeft, line + 14)
      line += 26
    }
    ctx.fillStyle = INK
    ctx.font = `700 ${project.featured ? 30 : 27}px ${DISPLAY_FONT}`
    ctx.fillText(project.title, textLeft, line + 26)
    line += 34
    ctx.fillStyle = CYAN
    ctx.font = `400 19px ${TEXT_FONT}`
    ctx.fillText(project.tagline, textLeft, line + 18)
    line += 30
    ctx.fillStyle = INK_SOFT
    ctx.font = `400 18px ${TEXT_FONT}`
    for (const text of wrap(ctx, project.summary, textWidth, project.featured ? 2 : 3)) {
      ctx.fillText(text, textLeft, line + 16)
      line += 25
    }
  })
  ctx.restore()
  ctx.restore()
}

/** The picture, and a way to pick out another project in it. Painted only when asked. */
export function createProjectsScreen() {
  let shown: string | null | undefined
  const texture = drawTexture(
    Math.round(LAYOUT.width * SCALE),
    Math.round(LAYOUT.height * SCALE),
    () => {},
  )
  texture.anisotropy = 8
  return {
    texture,
    show(selected: string) {
      if (selected === shown) return
      const ctx = (texture.image as HTMLCanvasElement).getContext('2d')
      if (!ctx) return
      paint(ctx, selected)
      shown = selected
      texture.needsUpdate = true
    },
  }
}
