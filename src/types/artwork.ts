export interface GenerationMeta {
  model: string
  loras: { name: string; weight: number }[]
  positivePrompt: string
  negativePrompt?: string
  sampler?: string
  steps?: number
  cfgScale?: number
  seed?: string
  resolution: string
}

export interface Artwork {
  id: string
  title: string
  imageUrl: string
  thumbnailUrl: string
  bookId: string | null
  createdAt: string
  tags: string[]
  meta: GenerationMeta
  externalLinks?: {
    pixiv?: string
    twitter?: string
  }
  isFavorite?: boolean
}

export interface BookCollection {
  id: string
  title: string
  subtitle: string
  spineColor: string
  accentColor: string
  description: string
  coverArtUrl: string
}

export interface DraftSheet {
  id: string
  kind: 'artwork' | 'lab'
  artworkId?: string
  rotation: number
  offsetX: number
  offsetY: number
  zIndex: number
}
