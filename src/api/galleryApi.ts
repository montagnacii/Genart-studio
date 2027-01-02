export type GalleryItemType = 'AIGC'

export type GallerySource = 'ALL' | 'MY_AIGC' | 'PUBLIC_EXPLORE'

export type ArtworkReviewStatus = 'PENDING' | 'APPROVED' | 'RERUN' | 'REJECTED'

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
  title: string | null
  tags: string[]
  reviewStatus: ArtworkReviewStatus
  authorName: string | null
  authorAvatarUrl: string | null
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

export function getArtwork(token: string, id: number): Promise<GalleryItem> {
  return send(token, `/api/artworks/${id}`)
}

export function updateArtworkMetadata(
  token: string,
  id: number,
  input: {
    title?: string
    tags?: string[]
    positivePrompt?: string
    negativePrompt?: string
  },
): Promise<GalleryItem> {
  return send(token, `/api/artworks/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  })
}

export function batchArtworks(
  token: string,
  ids: number[],
  action: 'DELETE' | 'SET_PUBLIC' | 'SET_PRIVATE',
): Promise<number> {
  return send(token, '/api/artworks/batch', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ids, action }),
  })
}

export function listPendingReviewArtworks(token: string): Promise<GalleryItem[]> {
  return send(token, '/api/admin/artworks/pending')
}

export function listRejectedReviewArtworks(token: string): Promise<GalleryItem[]> {
  return send(token, '/api/admin/artworks/rejected')
}

export function reviewArtwork(
  token: string,
  id: number,
  status: 'APPROVED' | 'REJECTED',
): Promise<GalleryItem> {
  return send(token, `/api/admin/artworks/${id}/review`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status }),
  })
}

export function toggleArtworkVisibility(token: string, id: number): Promise<GalleryItem> {
  return send(token, `/api/artworks/${id}/visibility`, { method: 'PATCH' })
}

export async function deleteArtwork(token: string, id: number): Promise<void> {
  let response: Response
  try {
    response = await fetch(javaApiUrl(`/api/artworks/${id}`), {
      method: 'DELETE',
      headers: authHeaders(token),
    })
  } catch {
    throw new Error('連不到圖片服務。請確認 Java API 已在 8080 埠啟動。')
  }
  const payload = await readPayload<null>(response)
  if (response.status === 401) {
    throw new Error(payload?.message || '未登入或 token 無效')
  }
  if (!response.ok || (payload && !payload.success)) {
    throw new Error(payload?.message || `刪除失敗（${response.status}）`)
  }
}

export type UploadArtworkMetadata = {
  title?: string
  sourceTool?: string
  positivePrompt?: string
  negativePrompt?: string
}

export function uploadArtwork(
  token: string,
  file: File,
  metadata?: UploadArtworkMetadata,
): Promise<GalleryItem[]> {
  const body = new FormData()
  body.append('files', file)
  if (metadata?.title?.trim()) {
    body.append('title', metadata.title.trim())
  }
  if (metadata?.sourceTool?.trim()) {
    body.append('sourceTool', metadata.sourceTool.trim())
  }
  if (metadata?.positivePrompt?.trim()) {
    body.append('positivePrompt', metadata.positivePrompt.trim())
  }
  if (metadata?.negativePrompt?.trim()) {
    body.append('negativePrompt', metadata.negativePrompt.trim())
  }
  return send(token, '/api/artworks/upload', { method: 'POST', body })
}

export async function fetchArtworkOriginalBlobUrl(
  token: string,
  id: number,
  signal?: AbortSignal,
): Promise<string> {
  const response = await fetch(javaApiUrl(`/api/artworks/${id}/download`), {
    headers: authHeaders(token),
    signal,
  })
  if (!response.ok) {
    throw new Error('原圖載入失敗')
  }
  const blob = await response.blob()
  return URL.createObjectURL(blob)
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
