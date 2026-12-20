import { palette } from '../config/theme'
import { createRandom } from './random'
import { drawTexture } from './textures'

/*
 * Artwork for the holographic panels. Diagrams and code are real; the charts are
 * illustrative shapes, so they carry no figures that could be read as results.
 */

const MONO = 'Consolas, "SF Mono", Menlo, monospace'
const SANS = '"Segoe UI", system-ui, sans-serif'
const TEXT = '#f0faff'
const DIM = 'rgba(185,225,245,0.9)'
const WIDTH = 768
const HEIGHT = 512

function panel(title: string, draw: (ctx: CanvasRenderingContext2D) => void) {
  const texture = drawTexture(WIDTH, HEIGHT, (ctx) => {
    ctx.fillStyle = palette.cyan
    ctx.fillRect(36, 32, 7, 34)
    ctx.fillStyle = TEXT
    ctx.font = `600 37px ${SANS}`
    ctx.fillText(title, 58, 62)
    ctx.fillStyle = 'rgba(79,216,255,0.3)'
    ctx.fillRect(36, 84, WIDTH - 72, 1.5)
    draw(ctx)
  })
  // Panels are seen at an angle; this keeps small text sharp
  texture.anisotropy = 8
  return texture
}

/** Retrieval-augmented generation, the architecture most visitors will recognise. */
export const createArchitectureTexture = () =>
  panel('RAG architecture', (ctx) => {
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'

    const box = (x: number, y: number, label: string, detail: string, color: string) => {
      ctx.fillStyle = 'rgba(79,216,255,0.16)'
      ctx.strokeStyle = color
      ctx.lineWidth = 3.5
      ctx.beginPath()
      ctx.roundRect(x - 88, y - 42, 176, 84, 10)
      ctx.fill()
      ctx.stroke()
      ctx.fillStyle = TEXT
      ctx.font = `600 29px ${SANS}`
      ctx.fillText(label, x, y - 12)
      ctx.fillStyle = DIM
      ctx.font = `22px ${SANS}`
      ctx.fillText(detail, x, y + 19)
    }
    const arrow = (x0: number, y0: number, x1: number, y1: number) => {
      const angle = Math.atan2(y1 - y0, x1 - x0)
      ctx.strokeStyle = ctx.fillStyle = 'rgba(200,236,255,0.95)'
      ctx.lineWidth = 3.5
      ctx.beginPath()
      ctx.moveTo(x0, y0)
      ctx.lineTo(x1, y1)
      ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(x1, y1)
      for (const side of [-1, 1]) {
        ctx.lineTo(
          x1 - Math.cos(angle + side * 0.45) * 13,
          y1 - Math.sin(angle + side * 0.45) * 13,
        )
      }
      ctx.fill()
    }

    box(134, 165, 'Query', 'user input', palette.cyan)
    box(384, 165, 'Embedder', 'text to vector', palette.cyan)
    box(634, 165, 'Retriever', 'top-k search', palette.cyan)
    box(634, 290, 'Vector store', 'document chunks', palette.violet)
    box(634, 415, 'Reranker', 'relevance', palette.cyan)
    box(384, 415, 'LLM', 'grounded prompt', palette.violet)
    box(134, 415, 'Answer', 'with sources', palette.cyan)
    arrow(224, 165, 292, 165)
    arrow(474, 165, 542, 165)
    arrow(612, 209, 612, 246)
    arrow(656, 246, 656, 209)
    arrow(634, 334, 634, 371)
    arrow(544, 415, 476, 415)
    arrow(294, 415, 226, 415)
    // The query also goes straight to the model
    arrow(134, 209, 320, 371)
  })

const KEYWORDS = new Set(['import', 'def', 'if', 'is', 'not', 'None', 'return', 'as'])

export const createCodeTexture = () =>
  panel('attention.py', (ctx) => {
    const lines = [
      'import torch',
      'import torch.nn.functional as F',
      '',
      'def attention(q, k, v, mask=None):',
      '    d_k = q.size(-1)',
      '    scores = q @ k.transpose(-2, -1)',
      '    scores = scores / d_k ** 0.5',
      '    if mask is not None:',
      '        scores = scores.masked_fill(',
      "            mask == 0, float('-inf'))",
      '    weights = F.softmax(scores, dim=-1)',
      '    return weights @ v, weights',
    ]
    ctx.font = `600 27px ${MONO}`
    const advance = ctx.measureText('0').width
    lines.forEach((line, row) => {
      const y = 126 + row * 32
      ctx.fillStyle = 'rgba(150,205,235,0.6)'
      ctx.fillText(String(row + 1).padStart(2), 36, y)
      let column = 0
      for (const token of line.split(/(\w+)/)) {
        ctx.fillStyle = KEYWORDS.has(token)
          ? '#b69cff'
          : /^\d/.test(token)
            ? '#ffc78f'
            : /^\w/.test(token)
              ? TEXT
              : '#6fcdf5'
        ctx.fillText(token, 88 + column * advance, y)
        column += token.length
      }
    })
  })

/** Clustered points, as a projected embedding space looks. */
export const createEmbeddingTexture = () =>
  panel('Embedding space', (ctx) => {
    const random = createRandom(14)
    ctx.fillStyle = 'rgba(79,216,255,0.1)'
    for (let x = 60; x < WIDTH - 36; x += 54) ctx.fillRect(x, 104, 1, 372)
    for (let y = 120; y < 480; y += 50) ctx.fillRect(36, y, WIDTH - 72, 1)
    const clusters = [
      { x: 190, y: 210, spread: 78, color: palette.cyan },
      { x: 420, y: 350, spread: 92, color: '#6f9bff' },
      { x: 590, y: 200, spread: 74, color: palette.violet },
      { x: 215, y: 400, spread: 54, color: '#ffc78f' },
    ]
    for (const { x, y, spread, color } of clusters) {
      ctx.fillStyle = color
      for (let i = 0; i < 80; i++) {
        // Averaging gives a soft, centre-weighted cloud
        const px = x + ((random(-1, 1) + random(-1, 1) + random(-1, 1)) / 1.7) * spread
        const py = y + ((random(-1, 1) + random(-1, 1) + random(-1, 1)) / 1.7) * spread * 0.72
        ctx.globalAlpha = random(0.65, 1)
        ctx.beginPath()
        ctx.arc(px, py, random(4, 7.5), 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.globalAlpha = 1
    }
  })

export const createTrainingTexture = () =>
  panel('Training loss', (ctx) => {
    ctx.fillStyle = 'rgba(79,216,255,0.14)'
    for (let y = 140; y <= 440; y += 60) ctx.fillRect(60, y, WIDTH - 110, 1)
    const random = createRandom(4)
    const curve = (color: string, floor: number, noise: number) => {
      ctx.beginPath()
      for (let x = 0; x <= 650; x += 6) {
        const y = 440 - floor - (285 - floor) * Math.exp(-x / 135) - random(-noise, noise)
        ctx.lineTo(62 + x, y)
      }
      ctx.strokeStyle = color
      ctx.lineWidth = 7
      ctx.lineJoin = 'round'
      ctx.stroke()
      ctx.lineTo(712, 440)
      ctx.lineTo(62, 440)
      ctx.globalAlpha = 0.16
      ctx.fillStyle = color
      ctx.fill()
      ctx.globalAlpha = 1
    }
    curve(palette.violet, 78, 7)
    curve(palette.cyan, 34, 3)
    ctx.font = `600 27px ${SANS}`
    ctx.fillStyle = palette.cyan
    ctx.fillText('train', 490, 132)
    ctx.fillStyle = '#b69cff'
    ctx.fillText('validation', 576, 132)
    ctx.fillStyle = DIM
    ctx.fillText('steps', 62, 478)
  })

export const createHeatmapTexture = () =>
  panel('Attention weights', (ctx) => {
    const tokens = ['The', 'model', 'reads', 'every', 'word', 'in', 'context']
    const random = createRandom(6)
    const size = 50
    const left = 220
    const top = 112
    ctx.font = `600 27px ${SANS}`
    ctx.textBaseline = 'middle'
    tokens.forEach((token, row) => {
      ctx.globalAlpha = 1
      ctx.fillStyle = TEXT
      ctx.textAlign = 'right'
      ctx.fillText(token, left - 16, top + row * size + size / 2)
      tokens.forEach((_, column) => {
        const weight =
          Math.exp(-Math.abs(row - column) * 0.75) * 0.75 + random(0, 0.3) ** 1.2
        ctx.globalAlpha = Math.min(1, 0.08 + weight)
        ctx.fillStyle = weight > 0.55 ? palette.cyan : '#5c7cff'
        ctx.fillRect(left + column * size, top + row * size, size - 4, size - 4)
      })
    })
    // Colour scale
    const scale = ctx.createLinearGradient(0, top, 0, top + 346)
    scale.addColorStop(0, palette.cyan)
    scale.addColorStop(1, 'rgba(92,124,255,0.1)')
    ctx.globalAlpha = 1
    ctx.fillStyle = scale
    ctx.fillRect(622, top, 16, 346)
    ctx.textAlign = 'left'
    ctx.fillStyle = DIM
    ctx.fillText('high', 652, top + 10)
    ctx.fillText('low', 652, top + 336)
  })
