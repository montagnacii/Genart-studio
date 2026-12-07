export type GalleryItemType = 'SAFEBOORU' | 'AIGC'

export type GallerySource = 'ALL' | 'SAFEBOORU' | 'MY_AIGC' | 'PUBLIC_EXPLORE'

export type GalleryItem = {
  id: number
  itemType: GalleryItemType
  thumbnailUrl: string | null
  originalFileUrl: string | null
  positivePrompt: string | null
  negativePrompt: string | null
  parametersJson: string | null
  score: number | null
  externalId: string | null
  sourceTool: string | null
  isFavorite: boolean
  isPublic: boolean
  isOwner: boolean
  width: number | null
  height: number | null
  fileName: string | null
  originalCreatedAt: string | null
  createdAt: string
  updatedAt: string
}

export type GalleryPage = {
  content: GalleryItem[]
  totalElements: number
  totalPages: number
  currentPage: number
  favoriteCount: number
}

export type GalleryQuery = {
  page: number
  size: number
  keyword: string
  favoriteOnly: boolean
  sort: string
  sourceFilter: GallerySource
}

type ApiResponse<T> = {
  success: boolean
  message: string
  data: T | null
}

function javaApiUrl(path: string): string {
  const base = (import.meta.env.VITE_JAVA_API_BASE ?? '').replace(/\/$/, '')
  return `${base}${path}`
}

function authHeaders(token: string): HeadersInit {
  return { Authorization: `Bearer ${token}` }
}

async function readPayload<T>(response: Response): Promise<ApiResponse<T> | null> {
  try {
    return (await response.json()) as ApiResponse<T>
  } catch {
    return null
  }
}

async function send<T>(token: string, path: string, init: RequestInit = {}): Promise<T> {
  let response: Response
  try {
    response = await fetch(javaApiUrl(path), {
      ...init,
      headers: { ...authHeaders(token), ...init.headers },
    })
  } catch {
    throw new Error('連不到圖片服務。請確認 Java API 已在 8080 埠啟動。')
  }
  const payload = await readPayload<T>(response)
  if (response.status === 401) {
    throw new Error(payload?.message || '未登入或 token 無效')
  }
  if (!response.ok || !payload?.success || payload.data == null) {
    throw new Error(payload?.message || `圖片服務回應 ${response.status}`)
  }
  return payload.data
}

export function galleryKey(item: GalleryItem): string {
  return `${item.itemType}-${item.id}`
}

export async function listGallery(token: string, query: GalleryQuery): Promise<GalleryPage> {
  const params = new URLSearchParams({
    page: String(query.page),
    size: String(query.size),
    favoriteOnly: String(query.favoriteOnly),
    sort: query.sort,
    sourceFilter: query.sourceFilter,
  })
  if (query.keyword.trim()) {
    params.set('keyword', query.keyword.trim())
  }
  return send(token, `/api/gallery?${params}`)
}

export function toggleGalleryFavorite(token: string, item: GalleryItem): Promise<GalleryItem> {
  return send(token, `/api/gallery/${item.itemType}/${item.id}/favorite`, { method: 'PATCH' })
}

export function toggleArtworkVisibility(token: string, id: number): Promise<GalleryItem> {
  return send(token, `/api/artworks/${id}/visibility`, { method: 'PATCH' })
}

export function uploadArtwork(token: string, file: File): Promise<GalleryItem[]> {
  const body = new FormData()
  body.append('files', file)
  return send(token, '/api/artworks/upload', { method: 'POST', body })
}

export async function downloadArtwork(token: string, item: GalleryItem): Promise<void> {
  let response: Response
  try {
    response = await fetch(javaApiUrl(`/api/artworks/${item.id}/download`), {
      headers: authHeaders(token),
    })
  } catch {
    throw new Error('連不到圖片服務。請確認 Java API 已在 8080 埠啟動。')
  }
  if (!response.ok) {
    throw new Error('下載失敗')
  }
  const blob = await response.blob()
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = item.fileName || `artwork-${item.id}.png`
  link.click()
  URL.revokeObjectURL(url)
}
