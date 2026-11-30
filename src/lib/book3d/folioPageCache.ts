import * as THREE from 'three'
import {
  CATALOG_INDEX_URL,
  INTRO_SPREAD_COUNT,
  type CatalogIndex,
  type CatalogWork,
} from '@/data/demoCatalog'
import { folioMark, folioMeasure } from '@/lib/book3d/folioPerf'
import {
  rasterAnalysisTexture,
  rasterIntroTexture,
  rasterPlateTexture,
} from '@/lib/book3d/rasterizeFolioPages'

const GPU_SPREAD_WINDOW = 3

function yieldFrame() {
  return new Promise<void>((resolve) => {
    requestAnimationFrame(() => resolve())
  })
}

export class FolioPageCache {
  works: CatalogWork[] = []
  readonly textures: THREE.Texture[] = []
  private decoded = new Map<string, HTMLImageElement>()
  private decodeStarts = new Map<string, number>()
  private owned = new Set<THREE.Texture>()
  private gpuReady = new WeakSet<THREE.Texture>()
  private rasterKeys = new Set<string>()
  private anisotropy = 1
  private fontsReady: Promise<void> | null = null
  private indexPromise: Promise<CatalogWork[]> | null = null
  private decodeAllPromise: Promise<void> | null = null
  private fillPromise: Promise<void> | null = null
  private renderer: THREE.WebGLRenderer | null = null
  private currentSpread = 0
  private cancelled = false

  attachRenderer(renderer: THREE.WebGLRenderer, anisotropy: number) {
    this.renderer = renderer
    this.anisotropy = anisotropy
    this.cancelled = false
  }

  detachRenderer() {
    this.renderer = null
    this.gpuReady = new WeakSet()
    this.cancelled = true
  }

  owns(texture: THREE.Texture) {
    return this.owned.has(texture)
  }

  async ensureIndex() {
    if (this.works.length) {
      folioMark('index.json cache hit', { count: this.works.length })
      return this.works
    }
    if (!this.indexPromise) {
      const started = performance.now()
      this.indexPromise = fetch(CATALOG_INDEX_URL)
        .then(async (response) => {
          if (!response.ok) {
            throw new Error('典藏圖鑑索引讀取失敗')
          }
          const data = (await response.json()) as CatalogIndex
          folioMeasure('index.json load', started, { bytes: data.works?.length ?? 0 })
          this.works = data.works ?? []
          return this.works
        })
        .catch((error) => {
          this.indexPromise = null
          throw error
        })
    }
    return this.indexPromise
  }

  bindEndpaper(pageFace: THREE.Texture) {
    this.textures[0] = pageFace
  }

  beginDecodeAll() {
    if (this.decodeAllPromise) {
      return this.decodeAllPromise
    }
    this.decodeAllPromise = (async () => {
      const started = performance.now()
      await Promise.all(this.works.map((work) => this.decodeImage(work.imageUrl)))
      folioMeasure('png decode all', started, { count: this.works.length })
    })()
    return this.decodeAllPromise
  }

  private async decodeImage(url: string) {
    const cached = this.decoded.get(url)
    if (cached && cached.naturalWidth > 0) {
      return cached
    }
    const started = performance.now()
    this.decodeStarts.set(url, started)
    folioMark('png fetch start', { url: url.slice(-48) })
    const image = new Image()
    image.decoding = 'async'
    image.src = url
    try {
      await image.decode()
    } catch {
      await new Promise<void>((resolve, reject) => {
        image.onload = () => resolve()
        image.onerror = () => reject(new Error(`png load failed ${url}`))
      }).catch(() => undefined)
    }
    const fetchStart = this.decodeStarts.get(url) ?? started
    folioMeasure('png load+decode', fetchStart, {
      w: image.naturalWidth,
      h: image.naturalHeight,
    })
    this.decoded.set(url, image)
    return image
  }

  private async fonts() {
    if (!this.fontsReady) {
      this.fontsReady = document.fonts.ready.then(() => undefined).catch(() => undefined)
    }
    await this.fontsReady
  }

  private put(index: number, texture: THREE.Texture, key: string) {
    this.textures[index] = texture
    this.owned.add(texture)
    this.rasterKeys.add(key)
  }

  async rasterIntro() {
    if (this.rasterKeys.has('intro') && this.textures[1]) {
      folioMark('intro raster cache hit')
      return this.textures[1]
    }
    await this.fonts()
    const started = performance.now()
    const texture = rasterIntroTexture(this.anisotropy)
    folioMeasure('canvas intro', started)
    this.put(1, texture, 'intro')
    return texture
  }

  async rasterWork(workIndex: number, yieldCpu = false) {
    const work = this.works[workIndex]
    if (!work) {
      return
    }
    const leftIndex = INTRO_SPREAD_COUNT * 2 + workIndex * 2
    const rightIndex = leftIndex + 1
    const plateKey = `plate:${work.file_name}`
    const analysisKey = `analysis:${work.file_name}`
    if (this.rasterKeys.has(plateKey) && this.rasterKeys.has(analysisKey)) {
      return
    }
    await this.fonts()
    const image = await this.decodeImage(work.imageUrl)
    if (yieldCpu) {
      await yieldFrame()
    }
    if (!this.rasterKeys.has(plateKey)) {
      const started = performance.now()
      const texture = rasterPlateTexture(image, workIndex, work.file_name, this.anisotropy)
      folioMeasure('canvas plate', started, { work: workIndex })
      this.put(leftIndex, texture, plateKey)
    }
    if (yieldCpu) {
      await yieldFrame()
    }
    if (!this.rasterKeys.has(analysisKey)) {
      const started = performance.now()
      const texture = rasterAnalysisTexture(work, workIndex, this.anisotropy)
      folioMeasure('canvas analysis', started, { work: workIndex })
      this.put(rightIndex, texture, analysisKey)
    }
    if (this.textures.length < rightIndex + 1) {
      this.textures.length = rightIndex + 1
    }
  }

  initTexture(texture: THREE.Texture | undefined | null) {
    if (!texture || !this.renderer || this.gpuReady.has(texture)) {
      return
    }
    const started = performance.now()
    this.renderer.initTexture(texture)
    this.gpuReady.add(texture)
    folioMeasure('gpu initTexture', started)
  }

  pagesForSpread(spread: number) {
    const left = spread * 2
    return [left, left + 1, left + 2, left + 3]
  }

  warmupSpread(spread: number) {
    const last = Math.max(0, Math.ceil(this.textures.length / 2) - 1)
    const from = Math.max(0, spread - 1)
    const to = Math.min(last, spread + GPU_SPREAD_WINDOW)
    for (let page = from; page <= to; page += 1) {
      for (const index of this.pagesForSpread(page)) {
        this.initTexture(this.textures[index])
      }
    }
  }

  async ensureFirstWork() {
    await this.rasterIntro()
    this.initTexture(this.textures[1])
    if (this.works.length) {
      await this.rasterWork(0, false)
      this.warmupSpread(INTRO_SPREAD_COUNT)
    }
  }

  fillRemaining(fromWork = 1) {
    if (this.fillPromise) {
      return this.fillPromise
    }
    this.fillPromise = (async () => {
      this.beginDecodeAll()
      for (let index = fromWork; index < this.works.length; index += 1) {
        if (this.cancelled) {
          break
        }
        await this.rasterWork(index, true)
        if (index <= this.currentSpread + GPU_SPREAD_WINDOW - INTRO_SPREAD_COUNT) {
          this.warmupSpread(INTRO_SPREAD_COUNT + index)
        }
      }
      folioMark('background raster complete', { pages: this.textures.length })
    })().finally(() => {
      this.fillPromise = null
    })
    return this.fillPromise
  }

  onSpread(spread: number) {
    this.currentSpread = spread
    this.warmupSpread(spread)
  }

  async beforeFlip(from: number, to: number) {
    const lastWork = Math.max(from, to) - INTRO_SPREAD_COUNT
    for (let work = 0; work <= lastWork; work += 1) {
      await this.rasterWork(work, false)
    }
    this.warmupSpread(to)
    const ready = this.pagesForSpread(to).every((index) => Boolean(this.textures[index]))
    folioMark('flip textures ready', { from, to, ready })
  }
}

export const folioPageCache = new FolioPageCache()
