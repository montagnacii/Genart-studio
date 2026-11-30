import * as THREE from 'three'
import { hasEmbeddedPrompt, type CatalogWork } from '@/data/demoCatalog'

const PAGE_W = 860
const PAGE_H = 1240
const INK = '#1c1712'
const MUTED = '#6a5a48'
const BODY = '#3d3228'

function fillPaper(context: CanvasRenderingContext2D) {
  const width = PAGE_W
  const height = PAGE_H
  context.fillStyle = '#efe6d4'
  context.fillRect(0, 0, width, height)
  context.fillStyle = '#e7dcc6'
  context.fillRect(width * 0.035, 0, 22, height)
  context.strokeStyle = 'rgba(58, 42, 34, 0.35)'
  context.lineWidth = 2
  context.strokeRect(width * 0.07, height * 0.055, width * 0.86, height * 0.89)
  context.strokeStyle = 'rgba(58, 42, 34, 0.18)'
  context.strokeRect(width * 0.082, height * 0.068, width * 0.836, height * 0.864)
}

function layoutLines(context: CanvasRenderingContext2D, text: string, maxWidth: number) {
  const lines: string[] = []
  for (const paragraph of text.split('\n')) {
    if (!paragraph) {
      lines.push('')
      continue
    }
    let line = ''
    for (const character of paragraph) {
      const next = line + character
      if (line && context.measureText(next).width > maxWidth) {
        lines.push(line)
        line = character
      } else {
        line = next
      }
    }
    if (line) {
      lines.push(line)
    }
  }
  return lines
}

function drawLines(
  context: CanvasRenderingContext2D,
  lines: string[],
  x: number,
  y: number,
  lineHeight: number,
  maxY: number,
  center: boolean,
) {
  context.textAlign = center ? 'center' : 'left'
  let cursor = y
  for (const line of lines) {
    if (cursor + lineHeight > maxY) {
      context.fillText('…', x, cursor)
      return maxY
    }
    context.fillText(line, x, cursor)
    cursor += lineHeight
  }
  return cursor
}

function drawFolioNum(context: CanvasRenderingContext2D, node: HTMLElement) {
  const folio = node.querySelector('.folio-num')?.textContent?.trim()
  if (!folio) {
    return
  }
  context.fillStyle = MUTED
  context.font = '24px "Cormorant Garamond", serif'
  context.textAlign = 'right'
  context.fillText(folio, PAGE_W * 0.9, PAGE_H * 0.92)
}

function paintIntro(context: CanvasRenderingContext2D, node: HTMLElement) {
  fillPaper(context)
  const width = PAGE_W
  const height = PAGE_H
  const running = node.querySelector('.running')?.textContent?.trim() ?? ''
  const heading = node.querySelector('h2')?.textContent?.trim() ?? ''
  const subtitle = node.querySelector('.subtitle')?.textContent?.trim() ?? ''
  const imprint = node.querySelector('.imprint')?.textContent?.replace(/\s+/g, ' ').trim() ?? ''
  const note = node.querySelector('.note')?.textContent?.replace(/\s+/g, ' ').trim() ?? ''
  const maxY = height * 0.86
  let y = height * 0.16

  context.fillStyle = MUTED
  context.font = '22px "Cormorant Garamond", "Noto Serif TC", serif'
  context.textAlign = 'center'
  if (running) {
    context.fillText(running, width / 2, y)
    y += 56
  }
  context.fillStyle = INK
  context.font = '600 52px "Cormorant Garamond", "Noto Serif TC", serif'
  if (heading) {
    context.fillText(heading, width / 2, y)
    y += 70
  }
  if (subtitle) {
    context.font = 'italic 26px "Cormorant Garamond", "Noto Serif TC", serif'
    context.fillStyle = '#5c4e3e'
    y = drawLines(
      context,
      layoutLines(context, subtitle, width * 0.7),
      width / 2,
      y,
      34,
      maxY,
      true,
    )
    y += 28
  }
  context.strokeStyle = 'rgba(58, 42, 34, 0.28)'
  context.beginPath()
  context.moveTo(width * 0.32, y)
  context.lineTo(width * 0.68, y)
  context.stroke()
  y += 42
  context.fillStyle = BODY
  context.font = '26px "Cormorant Garamond", "Noto Serif TC", serif'
  if (imprint) {
    y = drawLines(
      context,
      layoutLines(context, imprint, width * 0.7),
      width / 2,
      y,
      36,
      maxY,
      true,
    )
    y += 28
  }
  if (note) {
    context.font = '24px "Cormorant Garamond", "Noto Serif TC", serif'
    context.fillStyle = MUTED
    drawLines(context, layoutLines(context, note, width * 0.7), width / 2, y, 34, maxY, true)
  }
  drawFolioNum(context, node)
}

function paintPlate(context: CanvasRenderingContext2D, node: HTMLElement) {
  fillPaper(context)
  const width = PAGE_W
  const height = PAGE_H
  const running = node.querySelector('.running')?.textContent?.trim() ?? ''
  const caption = node.querySelector('.plate-caption')?.textContent?.trim() ?? ''
  const image = node.querySelector<HTMLImageElement>('img.work-plate')
  let y = height * 0.1

  context.fillStyle = MUTED
  context.font = '22px "Cormorant Garamond", "Noto Serif TC", serif'
  context.textAlign = 'center'
  if (running) {
    context.fillText(running, width / 2, y)
  }

  const boxX = width * 0.12
  const boxY = height * 0.13
  const boxW = width * 0.76
  const boxH = height * 0.68
  if (image && image.naturalWidth > 0) {
    const scale = Math.min(boxW / image.naturalWidth, boxH / image.naturalHeight)
    const drawW = image.naturalWidth * scale
    const drawH = image.naturalHeight * scale
    const drawX = boxX + (boxW - drawW) / 2
    const drawY = boxY + (boxH - drawH) / 2
    context.fillStyle = '#e4d7c2'
    context.fillRect(drawX - 8, drawY - 8, drawW + 16, drawH + 16)
    context.drawImage(image, drawX, drawY, drawW, drawH)
  } else {
    context.fillStyle = MUTED
    context.font = '26px "Cormorant Garamond", "Noto Serif TC", serif'
    context.fillText('圖像無法載入', width / 2, height * 0.48)
  }

  if (caption) {
    context.fillStyle = MUTED
    context.font = '18px "Cormorant Garamond", "Noto Serif TC", serif'
    drawLines(
      context,
      layoutLines(context, caption, width * 0.74),
      width / 2,
      height * 0.86,
      24,
      height * 0.91,
      true,
    )
  }
  drawFolioNum(context, node)
}

function paintAnalysis(context: CanvasRenderingContext2D, node: HTMLElement) {
  fillPaper(context)
  const width = PAGE_W
  const height = PAGE_H
  const left = width * 0.12
  const maxWidth = width * 0.76
  const maxY = height * 0.86
  let y = height * 0.1

  const running = node.querySelector('.running')?.textContent?.trim() ?? ''
  context.fillStyle = MUTED
  context.font = '20px "Cormorant Garamond", "Noto Serif TC", serif'
  context.textAlign = 'center'
  if (running) {
    context.fillText(running, width / 2, y)
    y += 36
  }

  const empty = node.querySelector('.empty-note')?.textContent?.trim()
  const error = node.querySelector('.error-note')?.textContent?.trim()
  if (empty) {
    context.fillStyle = '#7a4a3a'
    context.font = 'italic 26px "Cormorant Garamond", "Noto Serif TC", serif'
    y = drawLines(context, layoutLines(context, empty, maxWidth), width / 2, y, 32, maxY, true)
    y += 16
  }
  if (error) {
    context.fillStyle = '#7a4a3a'
    context.font = '22px "Cormorant Garamond", "Noto Serif TC", serif'
    y = drawLines(context, layoutLines(context, error, maxWidth), width / 2, y, 30, maxY, true)
    y += 16
  }

  const blocks = [...node.querySelectorAll<HTMLElement>('.field-block')]
  for (const block of blocks) {
    if (y > maxY) {
      break
    }
    const label = block.querySelector('.field-label')?.textContent?.trim() ?? ''
    context.textAlign = 'left'
    context.fillStyle = MUTED
    context.font = '600 18px "Cormorant Garamond", "Noto Serif TC", serif'
    if (label) {
      context.fillText(label, left, y)
      y += 26
    }

    const rows = [...block.querySelectorAll<HTMLElement>('.param-row')]
    if (rows.length) {
      context.font = '22px "Cormorant Garamond", "Noto Serif TC", serif'
      for (const row of rows) {
        if (y > maxY) {
          break
        }
        const key = row.querySelector('dt')?.textContent?.trim() ?? ''
        const value = row.querySelector('dd')?.textContent?.trim() ?? ''
        context.fillStyle = INK
        const line = key ? `${key}：${value}` : value
        y = drawLines(context, layoutLines(context, line, maxWidth), left, y, 28, maxY, false)
        y += 6
      }
      y += 10
      continue
    }

    const value = block.querySelector('.field-value')?.textContent?.trim() ?? ''
    if (value) {
      context.fillStyle = BODY
      context.font = '22px "Cormorant Garamond", "Noto Serif TC", serif'
      y = drawLines(context, layoutLines(context, value, maxWidth), left, y, 30, maxY, false)
      y += 18
    }
  }
  drawFolioNum(context, node)
}

function paintFolio(context: CanvasRenderingContext2D, node: HTMLElement) {
  if (node.classList.contains('folio-plate')) {
    paintPlate(context, node)
    return
  }
  if (node.classList.contains('folio-analysis')) {
    paintAnalysis(context, node)
    return
  }
  paintIntro(context, node)
}

function rasterizeElement(node: HTMLElement) {
  const canvas = document.createElement('canvas')
  canvas.width = PAGE_W
  canvas.height = PAGE_H
  const context = canvas.getContext('2d')
  if (!context) {
    throw new Error('Canvas 2D unavailable')
  }
  paintFolio(context, node)
  return canvas
}

export function toTexture(canvas: HTMLCanvasElement, anisotropy: number) {
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = anisotropy
  texture.minFilter = THREE.LinearFilter
  texture.magFilter = THREE.LinearFilter
  texture.generateMipmaps = false
  texture.needsUpdate = true
  return texture
}

function makeContext() {
  const canvas = document.createElement('canvas')
  canvas.width = PAGE_W
  canvas.height = PAGE_H
  const context = canvas.getContext('2d')
  if (!context) {
    throw new Error('Canvas 2D unavailable')
  }
  return { canvas, context }
}

function writeFolio(context: CanvasRenderingContext2D, value: string) {
  context.fillStyle = MUTED
  context.font = '24px "Cormorant Garamond", serif'
  context.textAlign = 'right'
  context.fillText(value, PAGE_W * 0.9, PAGE_H * 0.92)
}

export function rasterIntroTexture(anisotropy: number) {
  const { canvas, context } = makeContext()
  fillPaper(context)
  const width = PAGE_W
  const height = PAGE_H
  const maxY = height * 0.86
  let y = height * 0.16
  context.fillStyle = MUTED
  context.font = '22px "Cormorant Garamond", "Noto Serif TC", serif'
  context.textAlign = 'center'
  context.fillText('THE GREENHOUSE ALMANAC', width / 2, y)
  y += 56
  context.fillStyle = INK
  context.font = '600 52px "Cormorant Garamond", "Noto Serif TC", serif'
  context.fillText('溫室圖鑑', width / 2, y)
  y += 70
  context.font = 'italic 26px "Cormorant Garamond", "Noto Serif TC", serif'
  context.fillStyle = '#5c4e3e'
  y = drawLines(
    context,
    layoutLines(context, 'A plate book of stills kept in the overgrown library.', width * 0.7),
    width / 2,
    y,
    34,
    maxY,
    true,
  )
  y += 28
  context.strokeStyle = 'rgba(58, 42, 34, 0.28)'
  context.beginPath()
  context.moveTo(width * 0.32, y)
  context.lineTo(width * 0.68, y)
  context.stroke()
  y += 42
  context.fillStyle = BODY
  context.font = '26px "Cormorant Garamond", "Noto Serif TC", serif'
  y = drawLines(
    context,
    layoutLines(
      context,
      '本冊先列導讀，再依檔名順序展開作品。左頁為原圖，右頁為嵌入參數；翻頁不重新解析檔案。',
      width * 0.7,
    ),
    width / 2,
    y,
    36,
    maxY,
    true,
  )
  y += 28
  context.font = '24px "Cormorant Garamond", "Noto Serif TC", serif'
  context.fillStyle = MUTED
  drawLines(
    context,
    layoutLines(
      context,
      '資料來源：PNG 內嵌提示詞（A1111 / ComfyUI / Midjourney 等）。若檔案未經寫入，右頁會標示「無嵌入參數」。',
      width * 0.7,
    ),
    width / 2,
    y,
    34,
    maxY,
    true,
  )
  writeFolio(context, 'i')
  return toTexture(canvas, anisotropy)
}

function imageSize(image: CanvasImageSource) {
  if (image instanceof HTMLImageElement) {
    return { width: image.naturalWidth, height: image.naturalHeight }
  }
  if (typeof ImageBitmap !== 'undefined' && image instanceof ImageBitmap) {
    return { width: image.width, height: image.height }
  }
  return { width: 0, height: 0 }
}

export function rasterPlateTexture(
  image: CanvasImageSource | null,
  workIndex: number,
  fileName: string,
  anisotropy: number,
) {
  const { canvas, context } = makeContext()
  fillPaper(context)
  const width = PAGE_W
  const height = PAGE_H
  context.fillStyle = MUTED
  context.font = '22px "Cormorant Garamond", "Noto Serif TC", serif'
  context.textAlign = 'center'
  context.fillText(`PLATE · ${String(workIndex + 1).padStart(2, '0')}`, width / 2, height * 0.1)

  const boxX = width * 0.12
  const boxY = height * 0.13
  const boxW = width * 0.76
  const boxH = height * 0.68
  const size = image ? imageSize(image) : { width: 0, height: 0 }
  if (image && size.width > 0) {
    const scale = Math.min(boxW / size.width, boxH / size.height)
    const drawW = size.width * scale
    const drawH = size.height * scale
    const drawX = boxX + (boxW - drawW) / 2
    const drawY = boxY + (boxH - drawH) / 2
    context.fillStyle = '#e4d7c2'
    context.fillRect(drawX - 8, drawY - 8, drawW + 16, drawH + 16)
    context.drawImage(image, drawX, drawY, drawW, drawH)
  } else {
    context.fillStyle = MUTED
    context.font = '26px "Cormorant Garamond", "Noto Serif TC", serif'
    context.fillText('圖像無法載入', width / 2, height * 0.48)
  }
  context.fillStyle = MUTED
  context.font = '18px "Cormorant Garamond", "Noto Serif TC", serif'
  drawLines(
    context,
    layoutLines(context, fileName, width * 0.74),
    width / 2,
    height * 0.86,
    24,
    height * 0.91,
    true,
  )
  writeFolio(context, String(workIndex * 2 + 1))
  return toTexture(canvas, anisotropy)
}

export function rasterAnalysisTexture(work: CatalogWork, workIndex: number, anisotropy: number) {
  const { canvas, context } = makeContext()
  fillPaper(context)
  const width = PAGE_W
  const height = PAGE_H
  const left = width * 0.12
  const maxWidth = width * 0.76
  const maxY = height * 0.86
  let y = height * 0.1

  context.fillStyle = MUTED
  context.font = '20px "Cormorant Garamond", "Noto Serif TC", serif'
  context.textAlign = 'center'
  context.fillText(`PARAMETERS · ${String(workIndex + 1).padStart(2, '0')}`, width / 2, y)
  y += 36

  if (!hasEmbeddedPrompt(work)) {
    context.fillStyle = '#7a4a3a'
    context.font = 'italic 26px "Cormorant Garamond", "Noto Serif TC", serif'
    y = drawLines(context, layoutLines(context, '無嵌入參數', maxWidth), width / 2, y, 32, maxY, true)
    y += 16
  }
  if (work.error) {
    context.fillStyle = '#7a4a3a'
    context.font = '22px "Cormorant Garamond", "Noto Serif TC", serif'
    y = drawLines(context, layoutLines(context, work.error, maxWidth), width / 2, y, 30, maxY, true)
    y += 16
  }

  const blocks: Array<{ label: string; value?: string; rows?: Array<[string, string]> }> = []
  if (work.source) {
    blocks.push({ label: 'source', value: work.source })
  }
  if (work.positive) {
    blocks.push({ label: 'positive', value: work.positive })
  }
  if (work.negative) {
    blocks.push({ label: 'negative', value: work.negative })
  }
  const params = Object.entries(work.parameters ?? {}).filter(([, value]) => value !== '' && value != null)
  if (params.length) {
    blocks.push({
      label: 'parameters',
      rows: params.map(([key, value]) => [key, String(value)]),
    })
  }

  for (const block of blocks) {
    if (y > maxY) {
      break
    }
    context.textAlign = 'left'
    context.fillStyle = MUTED
    context.font = '600 18px "Cormorant Garamond", "Noto Serif TC", serif'
    context.fillText(block.label, left, y)
    y += 26
    if (block.rows) {
      context.font = '22px "Cormorant Garamond", "Noto Serif TC", serif'
      for (const [key, value] of block.rows) {
        if (y > maxY) {
          break
        }
        context.fillStyle = INK
        y = drawLines(context, layoutLines(context, `${key}：${value}`, maxWidth), left, y, 28, maxY, false)
        y += 6
      }
      y += 10
      continue
    }
    if (block.value) {
      context.fillStyle = BODY
      context.font = '22px "Cormorant Garamond", "Noto Serif TC", serif'
      y = drawLines(context, layoutLines(context, block.value, maxWidth), left, y, 30, maxY, false)
      y += 18
    }
  }
  writeFolio(context, String(workIndex * 2 + 2))
  return toTexture(canvas, anisotropy)
}

async function readyImage(image: HTMLImageElement) {
  if (image.complete && image.naturalWidth > 0) {
    return
  }
  await image.decode().catch(() => undefined)
}

export type RasterBatch = {
  textures: THREE.CanvasTexture[]
  done: number
  total: number
}

export async function rasterizeFolioPages(
  root: HTMLElement,
  anisotropy: number,
  onBatch?: (batch: RasterBatch) => void,
  skipFirst = false,
) {
  await document.fonts.ready.catch(() => undefined)
  const nodes = [...root.querySelectorAll<HTMLElement>('article.folio-paper')]
  const start = skipFirst ? 1 : 0
  const textures: THREE.CanvasTexture[] = []
  const total = Math.max(0, nodes.length - start)
  for (let i = start; i < nodes.length; i += 1) {
    const node = nodes[i]
    if (!node) {
      continue
    }
    const image = node.querySelector<HTMLImageElement>('img.work-plate')
    if (image) {
      await readyImage(image)
    }
    textures.push(toTexture(rasterizeElement(node), anisotropy))
    onBatch?.({ textures, done: textures.length, total })
  }
  return textures
}
