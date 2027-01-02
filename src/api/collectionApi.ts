export type CollectionArtworkSummary = {
  id: number
  title: string
  thumbnailUrl: string | null
}

export type PublicCollectionArtworkPage = {
  id: number
  title: string
  thumbnailUrl: string | null
  sourceTool: string | null
  positivePrompt: string | null
  negativePrompt: string | null
  parametersJson: string | null
  width: number | null
  height: number | null
}

export type PublicCollectionBookResponse = {
  id: number
  title: string
  volumeLabel: string | null
  description: string | null
  ownerName: string
  artworkCount: number
  createdAt: string
  pageImageUrl: string | null
  pages: PublicCollectionArtworkPage[]
}

export type BookCoverPreset = {
  id: number
  name: string
  themeTag: string | null
  description: string | null
  spineColor: string
  frontCoverUrl: string | null
  spineImageUrl: string | null
  backCoverUrl: string | null
  pageImageUrl: string | null
  promptTemplate: string | null
  builtIn: boolean
  enabled: boolean
  sortOrder: number
  createdAt: string
  updatedAt: string
}

export type CreateBookCoverPresetInput = {
  name: string
  themeTag?: string
  description?: string
  spineColor?: string
  promptTemplate?: string
  enabled?: boolean
}

export type UpdateBookCoverPresetInput = {
  name?: string
  themeTag?: string
  description?: string
  spineColor?: string
  promptTemplate?: string
  enabled?: boolean
  sortOrder?: number
  clearFrontCover?: boolean
  clearSpineImage?: boolean
  clearBackCover?: boolean
  clearPageImage?: boolean
}

export type ArtworkCollection = {
  id: number
  title: string
  volumeLabel: string | null
  description: string | null
  spineColor: string
  coverArtworkId: number | null
  coverPresetId: number | null
  coverThumbnailUrl: string | null
  frontCoverUrl: string | null
  spineImageUrl: string | null
  backCoverUrl: string | null
  pageImageUrl: string | null
  shelfRow: number
  spineWidth: number
  isPublic: boolean
  artworkCount: number
  artworkIds: number[]
  items: CollectionArtworkSummary[]
  createdAt: string
  updatedAt: string
}

export type UpdateBookAppearanceInput = {
  spineColor?: string
  shelfRow?: number
  spineWidth?: number
  isPublic?: boolean
  coverPresetId?: number | null
  clearFrontCover?: boolean
  clearSpineImage?: boolean
  clearBackCover?: boolean
  clearPageImage?: boolean
}

export type SaveCollectionInput = {
  title: string
  volumeLabel?: string
  description?: string
  spineColor?: string
  coverArtworkId?: number | null
  coverPresetId?: number | null
  isPublic?: boolean
  artworkIds: number[]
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

async function send<T>(token: string, path: string, init: RequestInit = {}): Promise<T> {
  let response: Response
  try {
    response = await fetch(javaApiUrl(path), {
      ...init,
      headers: {
        Authorization: `Bearer ${token}`,
        ...init.headers,
      },
    })
  } catch {
    throw new Error('連不到作品集服務。請確認 Java API 已在 8080 埠啟動。')
  }
  let payload: ApiResponse<T> | null = null
  try {
    payload = (await response.json()) as ApiResponse<T>
  } catch {
    payload = null
  }
  if (response.status === 401) {
    throw new Error(payload?.message || '未登入或 token 無效')
  }
  if (!response.ok || !payload?.success) {
    throw new Error(payload?.message || `作品集服務回應 ${response.status}`)
  }
  return payload.data as T
}

export async function listPublicCollections(): Promise<ArtworkCollection[]> {
  let response: Response
  try {
    response = await fetch(javaApiUrl('/api/public/collections'))
  } catch {
    throw new Error('連不到作品集服務。請確認 Java API 已在 8080 埠啟動。')
  }
  let payload: ApiResponse<ArtworkCollection[]> | null = null
  try {
    payload = (await response.json()) as ApiResponse<ArtworkCollection[]>
  } catch {
    payload = null
  }
  if (!response.ok || !payload?.success || !Array.isArray(payload.data)) {
    throw new Error(payload?.message || `公開書架載入失敗（${response.status}）`)
  }
  return payload.data
}

export async function getPublicCollectionBook(id: number): Promise<PublicCollectionBookResponse> {
  let response: Response
  try {
    response = await fetch(javaApiUrl(`/api/public/collections/${id}`))
  } catch {
    throw new Error('連不到作品集服務。請確認 Java API 已在 8080 埠啟動。')
  }
  let payload: ApiResponse<PublicCollectionBookResponse> | null = null
  try {
    payload = (await response.json()) as ApiResponse<PublicCollectionBookResponse>
  } catch {
    payload = null
  }
  if (!response.ok || !payload?.success || !payload.data) {
    throw new Error(payload?.message || `作品集內頁載入失敗（${response.status}）`)
  }
  return payload.data
}

export function listCollections(token: string): Promise<ArtworkCollection[]> {
  return send(token, '/api/collections')
}

export function listAdminCollections(token: string): Promise<ArtworkCollection[]> {
  return send(token, '/api/admin/collections')
}

export function updateBookAppearance(
  token: string,
  id: number,
  input: UpdateBookAppearanceInput,
): Promise<ArtworkCollection> {
  return send(token, `/api/admin/collections/${id}/appearance`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  })
}

export function uploadBookTexture(
  token: string,
  id: number,
  part: 'front' | 'spine' | 'back' | 'page',
  file: File,
): Promise<ArtworkCollection> {
  const body = new FormData()
  body.append('file', file)
  return send(token, `/api/admin/collections/${id}/texture?part=${encodeURIComponent(part)}`, {
    method: 'POST',
    body,
  })
}

export function createCollection(
  token: string,
  input: SaveCollectionInput,
): Promise<ArtworkCollection> {
  return send(token, '/api/collections', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  })
}

export function updateCollection(
  token: string,
  id: number,
  input: SaveCollectionInput,
): Promise<ArtworkCollection> {
  return send(token, `/api/collections/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  })
}

export function deleteCollection(token: string, id: number): Promise<void> {
  return send(token, `/api/collections/${id}`, { method: 'DELETE' })
}

export async function listPublicBookCoverPresets(): Promise<BookCoverPreset[]> {
  let response: Response
  try {
    response = await fetch(javaApiUrl('/api/public/book-cover-presets'))
  } catch {
    throw new Error('連不到書皮服務。請確認 Java API 已在 8080 埠啟動。')
  }
  let payload: ApiResponse<BookCoverPreset[]> | null = null
  try {
    payload = (await response.json()) as ApiResponse<BookCoverPreset[]>
  } catch {
    payload = null
  }
  if (!response.ok || !payload?.success || !Array.isArray(payload.data)) {
    throw new Error(payload?.message || `平台書皮載入失敗（${response.status}）`)
  }
  return payload.data
}

export function listAdminBookCoverPresets(token: string): Promise<BookCoverPreset[]> {
  return send(token, '/api/admin/book-cover-presets')
}

export function createBookCoverPreset(
  token: string,
  input: CreateBookCoverPresetInput,
): Promise<BookCoverPreset> {
  return send(token, '/api/admin/book-cover-presets', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  })
}

export function updateBookCoverPreset(
  token: string,
  id: number,
  input: UpdateBookCoverPresetInput,
): Promise<BookCoverPreset> {
  return send(token, `/api/admin/book-cover-presets/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  })
}

export function uploadBookCoverPresetTexture(
  token: string,
  id: number,
  part: 'front' | 'spine' | 'back' | 'page',
  file: File,
): Promise<BookCoverPreset> {
  const body = new FormData()
  body.append('file', file)
  return send(token, `/api/admin/book-cover-presets/${id}/texture?part=${encodeURIComponent(part)}`, {
    method: 'POST',
    body,
  })
}

export function deleteBookCoverPreset(token: string, id: number): Promise<void> {
  return send(token, `/api/admin/book-cover-presets/${id}`, { method: 'DELETE' })
}
