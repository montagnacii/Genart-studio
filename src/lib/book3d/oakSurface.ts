import * as THREE from 'three'

export type OakSurface = {
  color: THREE.CanvasTexture
  roughness: THREE.CanvasTexture
  normal: THREE.CanvasTexture
  bump: THREE.CanvasTexture
  dispose: () => void
}

function tile(canvas: HTMLCanvasElement, colorSpace: THREE.ColorSpace) {
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = colorSpace
  texture.wrapS = THREE.RepeatWrapping
  texture.wrapT = THREE.RepeatWrapping
  texture.anisotropy = 8
  texture.needsUpdate = true
  return texture
}

function fade(t: number) {
  return t * t * (3 - 2 * t)
}

function hash(ix: number, iy: number, periodX: number, periodY: number) {
  const x = ((ix % periodX) + periodX) % periodX
  const y = ((iy % periodY) + periodY) % periodY
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453
  return n - Math.floor(n)
}

function noise(x: number, y: number, periodX: number, periodY: number) {
  const x0 = Math.floor(x)
  const y0 = Math.floor(y)
  const fx = fade(x - x0)
  const fy = fade(y - y0)
  const a = hash(x0, y0, periodX, periodY)
  const b = hash(x0 + 1, y0, periodX, periodY)
  const c = hash(x0, y0 + 1, periodX, periodY)
  const d = hash(x0 + 1, y0 + 1, periodX, periodY)
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy
}

/**
 * Tileable walnut: a slow heartwood gradient, long fibers, and a few bent growth rings.
 * Grain runs along V so a small repeat on that axis keeps the fibers long.
 */
export function createOakSurface(bendScale = 0.22) {
  const size = 512
  const colorCanvas = document.createElement('canvas')
  const roughCanvas = document.createElement('canvas')
  const normalCanvas = document.createElement('canvas')
  const bumpCanvas = document.createElement('canvas')
  colorCanvas.width = roughCanvas.width = normalCanvas.width = bumpCanvas.width = size
  colorCanvas.height = roughCanvas.height = normalCanvas.height = bumpCanvas.height = size
  const colorCtx = colorCanvas.getContext('2d')
  const roughCtx = roughCanvas.getContext('2d')
  const normalCtx = normalCanvas.getContext('2d')
  const bumpCtx = bumpCanvas.getContext('2d')
  if (!colorCtx || !roughCtx || !normalCtx || !bumpCtx) {
    throw new Error('Unable to draw the oak surface')
  }
  const colorData = colorCtx.createImageData(size, size)
  const roughData = roughCtx.createImageData(size, size)
  const normalData = normalCtx.createImageData(size, size)
  const bumpData = bumpCtx.createImageData(size, size)
  const height = new Float32Array(size * size)

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const u = x / size
      const v = y / size
      const bend = (Math.sin(u * Math.PI * 2) * 0.22 + Math.sin(u * Math.PI * 4) * 0.06) * (bendScale / 0.22)
      const heart = 0.5 + 0.5 * Math.cos(v * Math.PI * 2)
      const walnut = 0.26 + heart * 0.12
      const ring = Math.sin((v * 5 + bend) * Math.PI * 2) * 0.055 + Math.sin((v * 11 + bend * 1.3) * Math.PI * 2) * 0.028
      const strand = (noise(u * 96, v * 4, 96, 4) - 0.5) * 0.11 + (noise(u * 180, v * 7, 180, 7) - 0.5) * 0.045
      const pore = Math.pow(Math.max(Math.sin((v * 29 + bend * 2) * Math.PI * 2), 0), 8)
      const tone = THREE.MathUtils.clamp(walnut + ring + strand - pore * 0.14, 0, 1)
      const index = y * size + x
      height[index] = strand * 1.5 + ring * 3.2 - pore * 0.7
      const pixel = index * 4
      colorData.data[pixel] = Math.round(58 + tone * 124)
      colorData.data[pixel + 1] = Math.round(30 + tone * 86)
      colorData.data[pixel + 2] = Math.round(16 + tone * 46)
      colorData.data[pixel + 3] = 255
      const rough = Math.round(THREE.MathUtils.clamp(0.84 - tone * 0.46 + pore * 0.1, 0.3, 0.92) * 255)
      roughData.data[pixel] = rough
      roughData.data[pixel + 1] = rough
      roughData.data[pixel + 2] = rough
      roughData.data[pixel + 3] = 255
    }
  }

  let min = Infinity
  let max = -Infinity
  for (const value of height) {
    min = Math.min(min, value)
    max = Math.max(max, value)
  }
  const span = Math.max(max - min, 0.0001)
  const at = (x: number, y: number) => height[((y + size) % size) * size + ((x + size) % size)] ?? 0
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const index = y * size + x
      const dx = (at(x - 1, y) - at(x + 1, y)) * 2.8
      const dy = (at(x, y - 1) - at(x, y + 1)) * 1.2
      const length = Math.hypot(dx, dy, 1)
      const pixel = index * 4
      normalData.data[pixel] = Math.round((dx / length) * 127 + 128)
      normalData.data[pixel + 1] = Math.round((dy / length) * 127 + 128)
      normalData.data[pixel + 2] = Math.round((1 / length) * 127 + 128)
      normalData.data[pixel + 3] = 255
      const bump = Math.round((((height[index] ?? min) - min) / span) * 255)
      bumpData.data[pixel] = bump
      bumpData.data[pixel + 1] = bump
      bumpData.data[pixel + 2] = bump
      bumpData.data[pixel + 3] = 255
    }
  }

  colorCtx.putImageData(colorData, 0, 0)
  roughCtx.putImageData(roughData, 0, 0)
  normalCtx.putImageData(normalData, 0, 0)
  bumpCtx.putImageData(bumpData, 0, 0)
  const color = tile(colorCanvas, THREE.SRGBColorSpace)
  const roughness = tile(roughCanvas, THREE.NoColorSpace)
  const normal = tile(normalCanvas, THREE.NoColorSpace)
  const bump = tile(bumpCanvas, THREE.NoColorSpace)
  return {
    color,
    roughness,
    normal,
    bump,
    dispose() {
      color.dispose()
      roughness.dispose()
      normal.dispose()
      bump.dispose()
    },
  } satisfies OakSurface
}
