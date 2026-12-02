export type PagePayload<T> = {
  content: T[]
  totalElements: number
  totalPages: number
  currentPage: number
}

export type PromptCharacter = {
  name: string
  tag: string
  seriesName: string
  seriesTag: string
  thumbnailUrl: string
  trigger: string
  tags: string[]
}

export type PromptSeries = {
  name: string
  tag: string
  characterCount: number
}

export type FacetOption = {
  value: string
  label: string
  count: number
}

export type FacetGroup = {
  id: string
  label: string
  options: FacetOption[]
}

export type PromptArtist = {
  name: string
  tag: string
  thumbnailUrl: string
  count: number | null
  tier: number | null
  weightSuggestion: number | null
  notes: string | null
}

export type ModifierTag = {
  id: number
  category: string
  tagEn: string
  labelZh: string
  defaultWeight: number | null
  sortOrder: number
  favorite: boolean
}

export type ModifierGroup = {
  category: string
  tags: ModifierTag[]
}

export type ArtistTierInput = {
  artistTag: string
  tier: number
  weightSuggestion: number | null
  notes: string | null
}

export type ArtistTierResult = {
  id: number
  artistTag: string
  tier: number
  weightSuggestion: number | null
  notes: string | null
}

export type PromptPreset = {
  id: number
  presetName: string
  characterTag: string | null
  seriesName: string | null
  artistTagsJson: unknown
  clothingTags: string | null
  poseExpressionTags: string | null
  extraTags: string | null
  createdAt: string
  updatedAt: string
}

export type PresetDraft = {
  presetName: string
  characterTag: string | null
  seriesName: string | null
  artistTagsJson: unknown
  clothingTags: string | null
  poseExpressionTags: string | null
  extraTags: string | null
}

type ApiEnvelope<T> = {
  success: boolean
  message: string
  data: T | null
}

function javaApiUrl(path: string) {
  const base = (import.meta.env.VITE_JAVA_API_BASE ?? '').replace(/\/$/, '')
  return `${base}${path}`
}

async function readEnvelope<T>(response: Response): Promise<ApiEnvelope<T> | null> {
  try {
    return (await response.json()) as ApiEnvelope<T>
  } catch {
    return null
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response
  try {
    response = await fetch(javaApiUrl(path), init)
  } catch {
    throw new Error('連不到提示詞服務。請確認 Java API 已在 8080 埠啟動。')
  }
  const payload = await readEnvelope<T>(response)
  if (response.status === 502 || response.status === 503) {
    throw new Error('連不到提示詞服務。請確認 Java API 已在 8080 埠啟動。')
  }
  if (!response.ok || !payload?.success || payload.data === null) {
    throw new Error(payload?.message || `請求失敗（${response.status}）`)
  }
  return payload.data
}

function authHeaders(token: string): HeadersInit {
  return {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  }
}

export function listArtists(query: { q?: string; tier?: string; page: number; size?: number }) {
  const params = new URLSearchParams({
    page: String(query.page),
    size: String(query.size ?? 36),
  })
  if (query.q?.trim()) {
    params.set('q', query.q.trim())
  }
  if (query.tier) {
    params.set('tier', query.tier)
  }
  return request<PagePayload<PromptArtist>>(`/api/public/prompt-library/artists?${params}`)
}

export function listCharacters(query: {
  q?: string
  series?: string[]
  hairColors?: string[]
  eyeColors?: string[]
  page: number
  size?: number
}) {
  const params = new URLSearchParams({
    page: String(query.page),
    size: String(query.size ?? 36),
  })
  if (query.q?.trim()) {
    params.set('q', query.q.trim())
  }
  for (const value of query.series ?? []) {
    params.append('series', value)
  }
  for (const value of query.hairColors ?? []) {
    params.append('hairColors', value)
  }
  for (const value of query.eyeColors ?? []) {
    params.append('eyeColors', value)
  }
  return request<PagePayload<PromptCharacter>>(`/api/public/prompt-library/characters?${params}`)
}

export function listCharacterFacets() {
  return request<FacetGroup[]>('/api/public/prompt-library/character-facets')
}

export function listSeries(query: { q?: string; limit?: number } = {}) {
  const params = new URLSearchParams({
    limit: String(query.limit ?? 50),
  })
  if (query.q?.trim()) {
    params.set('q', query.q.trim())
  }
  return request<PromptSeries[]>(`/api/public/prompt-library/series?${params}`)
}

export function listModifiers() {
  return request<ModifierGroup[]>('/api/public/prompt-library/modifiers')
}

export function saveArtistTier(token: string, body: ArtistTierInput) {
  return request<ArtistTierResult>('/api/prompt-library/artist-tier', {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify(body),
  })
}

export function saveArtistTierBatch(token: string, items: ArtistTierInput[]) {
  return request<ArtistTierResult[]>('/api/prompt-library/artist-tier/batch', {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({ items }),
  })
}

export function listPresets(token: string) {
  return request<PromptPreset[]>('/api/prompt-library/presets', {
    headers: { Authorization: `Bearer ${token}` },
  })
}

export function createPreset(token: string, body: PresetDraft) {
  return request<PromptPreset>('/api/prompt-library/presets', {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify(body),
  })
}

export async function deletePreset(token: string, id: number) {
  let response: Response
  try {
    response = await fetch(javaApiUrl(`/api/prompt-library/presets/${id}`), {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    })
  } catch {
    throw new Error('連不到提示詞服務。請確認 Java API 已在 8080 埠啟動。')
  }
  const payload = await readEnvelope<null>(response)
  if (!response.ok || !payload?.success) {
    throw new Error(payload?.message || `請求失敗（${response.status}）`)
  }
}
