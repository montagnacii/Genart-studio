import * as THREE from 'three'

export type LeatherRelief = {
  roughness: THREE.CanvasTexture
  metalness: THREE.CanvasTexture
  normal: THREE.CanvasTexture
  dispose: () => void
}

function canvasTexture(canvas: HTMLCanvasElement) {
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.NoColorSpace
  texture.needsUpdate = true
  return texture
}

function match(texture: THREE.Texture, source: THREE.Texture, anisotropy: number) {
  texture.flipY = source.flipY
  texture.wrapS = source.wrapS
  texture.wrapT = source.wrapT
  texture.repeat.copy(source.repeat)
  texture.offset.copy(source.offset)
  texture.center.copy(source.center)
  texture.rotation = source.rotation
  texture.anisotropy = anisotropy
}

/** Gold tooling stays sharp and metallic; leather grain stays broad and soft. */
export function leatherRelief(source: THREE.Texture, anisotropy: number): LeatherRelief | null {
  const image = source.image as (CanvasImageSource & { width?: number; height?: number }) | undefined
  const sourceWidth = image?.width ?? 0
  const sourceHeight = image?.height ?? 0
  if (!image || sourceWidth < 2 || sourceHeight < 2) {
    return null
  }

  const longest = Math.max(sourceWidth, sourceHeight)
  const scale = Math.min(1, 1024 / longest)
  const width = Math.max(2, Math.round(sourceWidth * scale))
  const height = Math.max(2, Math.round(sourceHeight * scale))
  const sample = document.createElement('canvas')
  sample.width = width
  sample.height = height
  const context = sample.getContext('2d', { willReadFrequently: true })
  if (!context) {
    return null
  }
  context.drawImage(image, 0, 0, width, height)
  const pixels = context.getImageData(0, 0, width, height).data
  const count = width * height
  const heightMap = new Float32Array(count)
  const gold = new Uint8Array(count)

  for (let index = 0; index < count; index += 1) {
    const pixel = index * 4
    const red = pixels[pixel] ?? 0
    const green = pixels[pixel + 1] ?? 0
    const blue = pixels[pixel + 2] ?? 0
    const luma = (0.2126 * red + 0.7152 * green + 0.0722 * blue) / 255
    const isGold = red > 188 && green > 150 && blue < 130 && red > blue + 70 && green > blue + 40 && luma > 0.64
    gold[index] = isGold ? 1 : 0
    heightMap[index] = isGold ? Math.min(1, luma + 0.12) : luma
  }

  const roughCanvas = document.createElement('canvas')
  const metalCanvas = document.createElement('canvas')
  const normalCanvas = document.createElement('canvas')
  roughCanvas.width = metalCanvas.width = normalCanvas.width = width
  roughCanvas.height = metalCanvas.height = normalCanvas.height = height
  const roughCtx = roughCanvas.getContext('2d')
  const metalCtx = metalCanvas.getContext('2d')
  const normalCtx = normalCanvas.getContext('2d')
  if (!roughCtx || !metalCtx || !normalCtx) {
    return null
  }
  const roughData = roughCtx.createImageData(width, height)
  const metalData = metalCtx.createImageData(width, height)
  const normalData = normalCtx.createImageData(width, height)
  const at = (x: number, y: number) => heightMap[Math.min(height - 1, Math.max(0, y)) * width + Math.min(width - 1, Math.max(0, x))] ?? 0

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = y * width + x
      const pixel = index * 4
      const luma = heightMap[index] ?? 0
      const isGold = gold[index] === 1
      const rough = isGold ? 0.24 + (1 - luma) * 0.12 : 0.46 + (1 - luma) * 0.28
      const metal = isGold ? 0.92 : 0
      const roughByte = Math.round(THREE.MathUtils.clamp(rough, 0, 1) * 255)
      const metalByte = Math.round(metal * 255)
      roughData.data[pixel] = roughByte
      roughData.data[pixel + 1] = roughByte
      roughData.data[pixel + 2] = roughByte
      roughData.data[pixel + 3] = 255
      metalData.data[pixel] = metalByte
      metalData.data[pixel + 1] = metalByte
      metalData.data[pixel + 2] = metalByte
      metalData.data[pixel + 3] = 255

      const dx = (at(x - 1, y) - at(x + 1, y)) * (isGold ? 3.2 : 1.8)
      const dy = (at(x, y - 1) - at(x, y + 1)) * (isGold ? 3.2 : 1.8)
      const length = Math.hypot(dx, dy, 1)
      normalData.data[pixel] = Math.round((dx / length) * 127 + 128)
      normalData.data[pixel + 1] = Math.round((dy / length) * 127 + 128)
      normalData.data[pixel + 2] = Math.round((1 / length) * 127 + 128)
      normalData.data[pixel + 3] = 255
    }
  }

  roughCtx.putImageData(roughData, 0, 0)
  metalCtx.putImageData(metalData, 0, 0)
  normalCtx.putImageData(normalData, 0, 0)
  const roughness = canvasTexture(roughCanvas)
  const metalness = canvasTexture(metalCanvas)
  const normal = canvasTexture(normalCanvas)
  match(roughness, source, anisotropy)
  match(metalness, source, anisotropy)
  match(normal, source, anisotropy)

  return {
    roughness,
    metalness,
    normal,
    dispose() {
      roughness.dispose()
      metalness.dispose()
      normal.dispose()
    },
  }
}
