export type SafebooruRecord = {
  id: number
  userId: string
  externalId: string | null
  originalCreatedAt: string | null
  score: number | null
  imageUrl: string
  width: number | null
  height: number | null
  prompt: string | null
  isFavorite: boolean
  createdAt: string
  updatedAt: string
}

export type SafebooruPage = {
  content: SafebooruRecord[]
  totalElements: number
  totalPages: number
  currentPage: number
  favoriteCount: number
}

export type SafebooruQuery = {
  page: number
  size: number
  keyword: string
  favoriteOnly: boolean
  sort: string
}

export type CsvImportResult = {
  imported: number
  skipped: number
  truncated: boolean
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

async function readPayload<T>(response: Response): Promise<ApiResponse<T> | null> {
  try {
    return (await response.json()) as ApiResponse<T>
  } catch {
    return null
  }
}

function authHeaders(token: string): HeadersInit {
  return { Authorization: `Bearer ${token}` }
}

export async function listMySafebooru(token: string, query: SafebooruQuery): Promise<SafebooruPage> {
  const params = new URLSearchParams({
    page: String(query.page),
    size: String(query.size),
    favoriteOnly: String(query.favoriteOnly),
    sort: query.sort,
  })
  if (query.keyword.trim()) {
    params.set('keyword', query.keyword.trim())
  }

  let response: Response
  try {
    response = await fetch(javaApiUrl(`/api/safebooru?${params}`), {
      headers: authHeaders(token),
    })
  } catch {
    throw new Error('連不到圖片服務。請確認 Java API 已在 8080 埠啟動。')
  }

  const payload = await readPayload<SafebooruPage>(response)
  if (response.status === 401) {
    throw new Error(payload?.message || '未登入或 token 無效')
  }
  if (!response.ok || !payload?.success || !payload.data) {
    throw new Error(payload?.message || `圖片服務回應 ${response.status}`)
  }
  return payload.data
}

export async function toggleFavorite(token: string, id: number): Promise<SafebooruRecord> {
  let response: Response
  try {
    response = await fetch(javaApiUrl(`/api/safebooru/${id}/favorite`), {
      method: 'PATCH',
      headers: authHeaders(token),
    })
  } catch {
    throw new Error('連不到圖片服務。請確認 Java API 已在 8080 埠啟動。')
  }

  const payload = await readPayload<SafebooruRecord>(response)
  if (response.status === 401) {
    throw new Error(payload?.message || '未登入或 token 無效')
  }
  if (!response.ok || !payload?.success || !payload.data) {
    throw new Error(payload?.message || `收藏更新失敗（${response.status}）`)
  }
  return payload.data
}

export async function importCsv(token: string, file: File): Promise<CsvImportResult> {
  const body = new FormData()
  body.append('file', file)

  let response: Response
  try {
    response = await fetch(javaApiUrl('/api/safebooru/import'), {
      method: 'POST',
      headers: authHeaders(token),
      body,
    })
  } catch {
    throw new Error('連不到圖片服務。請確認 Java API 已在 8080 埠啟動。')
  }

  const payload = await readPayload<CsvImportResult>(response)
  if (response.status === 401) {
    throw new Error(payload?.message || '未登入或 token 無效')
  }
  if (!response.ok || !payload?.success || !payload.data) {
    throw new Error(payload?.message || `匯入失敗（${response.status}）`)
  }
  return payload.data
}
