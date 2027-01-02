import * as THREE from 'three'
import {
  getPublicCollectionBook,
  type PublicCollectionArtworkPage,
  type PublicCollectionBookResponse,
} from '@/api/collectionApi'
import { INTRO_SPREAD_COUNT } from '@/data/demoCatalog'
import {
  rasterCollectionAnalysisTexture,
  rasterCollectionIntroTexture,
  rasterCollectionPlateTexture,
  type CollectionBookIntroData,
  type CollectionBookWorkData,
} from '@/lib/book3d/rasterizeFolioPages'
import { resolveThumbnailUrl } from '@/lib/resolveThumbnailUrl'

const GPU_SPREAD_WINDOW = 3

function yieldFrame() {
  return new Promise<void>((resolve) => {
    requestAnimationFrame(() => resolve())
  })
}

function parseParametersJson(raw: string | null | undefined): Record<string, string> {
  if (!raw || !raw.trim()) {
    return {}
  }
  try {
    const parsed = JSON.parse(raw) as unknown
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {}
    }
    const result: Record<string, string> = {}
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (v === null || v === undefined) {
        continue
      }
      const text = typeof v === 'string' ? v.trim() : String(v).trim()
      if (text) {
        result[k] = text
      }
    }
    return result
  } catch {
    return {}
  }
}

function yearOf(dateStr: string | null | undefined): string {
  if (!dateStr) {
    return ''
  }
  const d = new Date(dateStr)
  return Number.isNaN(d.getTime()) ? '' : String(d.getFullYear())
}

export type ActiveSpreadInfo = {
  bookId: string
  spread: number
  totalSpreads: number
  isIntro: boolean
  workIndex: number
  totalWorks: number
  workId: number | null
  workTitle: string
  positivePrompt: string | null
}

export class CollectionBookSession {
  readonly bookId: string
  book: PublicCollectionBookResponse | null = null
  readonly textures: THREE.Texture[] = []
  private parsedWorks: CollectionBookWorkData[] = []
  private decoded = new Map<string, HTMLImageElement>()
  private owned = new Set<THREE.Texture>()
  private gpuReady = new WeakSet<THREE.Texture>()
  private rasterKeys = new Set<string>()
  private anisotropy = 1
  private fontsReady: Promise<void> | null = null
  private loadPromise: Promise<PublicCollectionBookResponse> | null = null
  private fillPromise: Promise<void> | null = null
  private renderer: THREE.WebGLRenderer | null = null
  private currentSpread = 0
  private cancelled = false

  constructor(bookId: string) {
    this.bookId = bookId
  }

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

  async ensureLoaded(): Promise<PublicCollectionBookResponse> {
    if (this.book) {
      return this.book
    }
    if (!this.loadPromise) {
      this.loadPromise = getPublicCollectionBook(Number(this.bookId))
        .then((data) => {
          this.book = data
          this.parsedWorks = data.pages.map((p) => ({
            id: p.id,
            title: p.title,
            sourceTool: p.sourceTool,
            positivePrompt: p.positivePrompt,
            parameters: parseParametersJson(p.parametersJson),
            width: p.width,
            height: p.height,
          }))
          // 預先設定陣列長度，讓 FolioRig 立即知道總跨頁數（扉頁 1 跨頁 + 每幅作品 1 跨頁）
          const totalPages = INTRO_SPREAD_COUNT * 2 + data.pages.length * 2
          if (this.textures.length < totalPages) {
            this.textures.length = totalPages
          }
          return data
        })
        .catch((error) => {
          this.loadPromise = null
          throw error
        })
    }
    return this.loadPromise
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

  private async loadImageElement(src: string): Promise<HTMLImageElement | null> {
    const image = new Image()
    image.crossOrigin = 'anonymous'
    image.decoding = 'async'
    image.src = src
    try {
      await image.decode()
    } catch {
      await new Promise<void>((resolve) => {
        image.onload = () => resolve()
        image.onerror = () => resolve()
      })
    }
    return image.naturalWidth > 0 ? image : null
  }

  private async decodeImage(url: string): Promise<HTMLImageElement | null> {
    if (!url) {
      return null
    }
    const cached = this.decoded.get(url)
    if (cached && cached.naturalWidth > 0) {
      return cached
    }
    let image = await this.loadImageElement(url)
    // 若瀏覽器先前以無 CORS 標頭快取了 immutable 圖片，附帶查詢參數繞過舊快取再試一次
    if (!image && /^https?:\/\//i.test(url)) {
      const sep = url.includes('?') ? '&' : '?'
      image = await this.loadImageElement(`${url}${sep}cors=1`)
    }
    if (image && image.naturalWidth > 0) {
      this.decoded.set(url, image)
      return image
    }
    return null
  }

  private async resolvePaperImage(): Promise<HTMLImageElement | null> {
    const paperUrl = resolveThumbnailUrl(this.book?.pageImageUrl)
    if (!paperUrl) {
      return null
    }
    return this.decodeImage(paperUrl)
  }

  async rasterIntro() {
    if (this.rasterKeys.has('intro') && this.textures[1]) {
      return this.textures[1]
    }
    const data = await this.ensureLoaded()
    await this.fonts()
    const paperImage = await this.resolvePaperImage()
    const intro: CollectionBookIntroData = {
      title: data.title,
      volumeLabel: data.volumeLabel,
      description: data.description,
      ownerName: data.ownerName,
      artworkCount: data.artworkCount,
      year: yearOf(data.createdAt),
    }
    const texture = rasterCollectionIntroTexture(intro, this.anisotropy, paperImage)
    this.put(1, texture, 'intro')
    return texture
  }

  async rasterWork(workIndex: number, yieldCpu = false) {
    const data = this.book
    const page: PublicCollectionArtworkPage | undefined = data?.pages[workIndex]
    const parsed = this.parsedWorks[workIndex]
    if (!page || !parsed) {
      return
    }
    const leftIndex = INTRO_SPREAD_COUNT * 2 + workIndex * 2
    const rightIndex = leftIndex + 1
    const plateKey = `plate:${page.id}:${workIndex}`
    const analysisKey = `analysis:${page.id}:${workIndex}`
    if (this.rasterKeys.has(plateKey) && this.rasterKeys.has(analysisKey)) {
      return
    }
    await this.fonts()
    const paperImage = await this.resolvePaperImage()
    const thumbUrl = resolveThumbnailUrl(page.thumbnailUrl)
    const image = thumbUrl ? await this.decodeImage(thumbUrl) : null
    if (yieldCpu) {
      await yieldFrame()
    }
    if (!this.rasterKeys.has(plateKey)) {
      const texture = rasterCollectionPlateTexture(image, workIndex, page.title, this.anisotropy, paperImage)
      this.put(leftIndex, texture, plateKey)
    }
    if (yieldCpu) {
      await yieldFrame()
    }
    if (!this.rasterKeys.has(analysisKey)) {
      const texture = rasterCollectionAnalysisTexture(parsed, workIndex, this.anisotropy, paperImage)
      this.put(rightIndex, texture, analysisKey)
    }
  }

  initTexture(texture: THREE.Texture | undefined | null) {
    if (!texture || !this.renderer || this.gpuReady.has(texture)) {
      return
    }
    this.renderer.initTexture(texture)
    this.gpuReady.add(texture)
  }

  pagesForSpread(spread: number) {
    const left = spread * 2
    return [left, left + 1, left + 2, left + 3]
  }

  warmupSpread(spread: number) {
    const last = Math.max(0, Math.ceil(this.textures.length / 2) - 1)
    const from = Math.max(0, spread - 1)
    const to = Math.min(last, spread + GPU_SPREAD_WINDOW)
    for (let s = from; s <= to; s += 1) {
      for (const index of this.pagesForSpread(s)) {
        this.initTexture(this.textures[index])
      }
    }
  }

  async prepareInitial() {
    await this.ensureLoaded()
    await this.rasterIntro()
    this.initTexture(this.textures[1])
    if ((this.book?.pages.length ?? 0) > 0) {
      await this.rasterWork(0, false)
      this.warmupSpread(INTRO_SPREAD_COUNT)
    }
  }

  fillRemaining(fromWork = 1) {
    if (this.fillPromise) {
      return this.fillPromise
    }
    this.fillPromise = (async () => {
      const total = this.book?.pages.length ?? 0
      for (let index = fromWork; index < total; index += 1) {
        if (this.cancelled) {
          break
        }
        await this.rasterWork(index, true)
        if (index <= this.currentSpread + GPU_SPREAD_WINDOW - INTRO_SPREAD_COUNT) {
          this.warmupSpread(INTRO_SPREAD_COUNT + index)
        }
      }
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
    const total = this.book?.pages.length ?? 0
    const targetWork = Math.max(from, to) - INTRO_SPREAD_COUNT
    const end = Math.min(total - 1, targetWork + 1)
    for (let work = Math.max(0, targetWork); work <= end; work += 1) {
      await this.rasterWork(work, false)
    }
    this.warmupSpread(to)
  }

  getSpreadInfo(spread: number): ActiveSpreadInfo {
    const totalWorks = this.book?.pages.length ?? 0
    const totalSpreads = INTRO_SPREAD_COUNT + totalWorks
    const isIntro = spread < INTRO_SPREAD_COUNT
    const workIndex = isIntro ? -1 : spread - INTRO_SPREAD_COUNT
    const work = !isIntro && workIndex >= 0 ? this.book?.pages[workIndex] ?? null : null
    return {
      bookId: this.bookId,
      spread,
      totalSpreads,
      isIntro,
      workIndex,
      totalWorks,
      workId: work?.id ?? null,
      workTitle: work?.title ?? '',
      positivePrompt: work?.positivePrompt?.trim() || null,
    }
  }

  dispose() {
    this.cancelled = true
    for (const tex of this.owned) {
      tex.dispose()
    }
    this.owned.clear()
    this.rasterKeys.clear()
    this.textures.length = 0
  }
}

class CollectionBookCacheManager {
  private sessions = new Map<string, CollectionBookSession>()
  private renderer: THREE.WebGLRenderer | null = null
  private anisotropy = 1

  attachRenderer(renderer: THREE.WebGLRenderer, anisotropy: number) {
    this.renderer = renderer
    this.anisotropy = anisotropy
    for (const session of this.sessions.values()) {
      session.attachRenderer(renderer, anisotropy)
    }
  }

  detachRenderer() {
    this.renderer = null
    for (const session of this.sessions.values()) {
      session.detachRenderer()
    }
  }

  getSession(bookId: string): CollectionBookSession {
    let session = this.sessions.get(bookId)
    if (!session) {
      session = new CollectionBookSession(bookId)
      if (this.renderer) {
        session.attachRenderer(this.renderer, this.anisotropy)
      }
      this.sessions.set(bookId, session)
    }
    return session
  }

  clear() {
    for (const session of this.sessions.values()) {
      session.dispose()
    }
    this.sessions.clear()
  }
}

export const collectionBookCache = new CollectionBookCacheManager()
