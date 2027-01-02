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
  thumbnailUrl: string | null
  trigger: string
  tags: string[]
  count: number | null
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
  thumbnailUrl: string | null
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

function publicLibraryBase() {
  const worker = (import.meta.env.VITE_PUBLIC_PROMPT_LIBRARY_API_URL ?? '').replace(/\/$/, '')
  const useJava = import.meta.env.VITE_PROMPT_LIBRARY_USE_JAVA === 'true'
  if (worker && !useJava) {
    return worker
  }
  return (import.meta.env.VITE_JAVA_API_BASE ?? '').replace(/\/$/, '')
}

function publicLibraryUrl(path: string) {
  return `${publicLibraryBase()}${path}`
}

async function readEnvelope<T>(response: Response): Promise<ApiEnvelope<T> | null> {
  try {
    return (await response.json()) as ApiEnvelope<T>
  } catch {
    return null
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  return requestAt(javaApiUrl(path), init, '連不到提示詞服務。雲端後端可能正在喚醒，請稍候再試。')
}

async function requestPublic<T>(path: string, init?: RequestInit): Promise<T> {
  return requestAt(publicLibraryUrl(path), init, '連不到公開圖庫。雲端後端可能正在喚醒，請稍候再試。')
}

async function wait(ms: number) {
  await new Promise((resolve) => window.setTimeout(resolve, ms))
}

async function fetchOnce(url: string, init: RequestInit | undefined) {
  return fetch(url, { ...init, signal: AbortSignal.timeout(45000) })
}

async function requestAt<T>(url: string, init: RequestInit | undefined, offlineMessage: string): Promise<T> {
  let response: Response | undefined
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      response = await fetchOnce(url, init)
      if (response.status !== 502 && response.status !== 503) {
        break
      }
    } catch {
      response = undefined
    }
    if (attempt === 0) {
      await wait(2000)
    }
  }
  if (!response) {
    throw new Error(offlineMessage)
  }
  const payload = await readEnvelope<T>(response)
  if (response.status === 502 || response.status === 503) {
    throw new Error(offlineMessage)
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

export type ArtistCategory = {
  id: number
  name: string
  color: string
  sortOrder: number
  artistCount: number
}

export type ArtistLibrary = {
  favoriteCount: number
  categories: ArtistCategory[]
  testedCount: number
}

export type ArtistMark = {
  artistSlug: string
  favorite: boolean
  categoryIds: number[]
  tested: boolean
}

export const ARTIST_CATEGORY_COLORS = ['#7C6CF6', '#3C8DFF', '#2F9E6B', '#E2A322', '#E25B7A', '#8D6E63'] as const

export function artistCategoryColor(index: number) {
  return ARTIST_CATEGORY_COLORS[index % ARTIST_CATEGORY_COLORS.length] ?? ARTIST_CATEGORY_COLORS[0]
}

export function listArtists(query: {
  q?: string
  tier?: string
  page: number
  size?: number
  token?: string
  categoryId?: number
  saved?: boolean
  tested?: boolean
  sort?: 'posts-max' | 'posts-min' | 'name-az' | 'name-za' | 'random'
  seed?: number
}) {
  const params = new URLSearchParams({
    page: String(query.page),
    size: String(query.size ?? 25),
  })
  if (query.sort) {
    params.set('sort', query.sort)
  }
  if (query.sort === 'random' && query.seed != null) {
    params.set('seed', String(query.seed))
  }
  if (query.q?.trim()) {
    params.set('q', query.q.trim())
  }
  if (query.tier) {
    params.set('tier', query.tier)
  }
  if (query.categoryId != null) {
    params.set('categoryId', String(query.categoryId))
  }
  if (query.saved) {
    params.set('saved', 'true')
  }
  if (query.tested) {
    params.set('tested', 'true')
  }
  const personal = Boolean(query.tier || query.saved || query.tested || query.categoryId != null)
  const send = personal ? request : requestPublic
  return send<PagePayload<PromptArtist>>(`/api/public/prompt-library/artists?${params}`, {
    headers: personal && query.token ? { Authorization: `Bearer ${query.token}` } : undefined,
  })
}

export function listArtistLibrary(token: string) {
  return request<ArtistLibrary>('/api/prompt-library/artist-categories', {
    headers: { Authorization: `Bearer ${token}` },
  })
}

export function lookupArtistMarks(token: string, artistSlugs: string[]) {
  return request<ArtistMark[]>('/api/prompt-library/artist-categories/marks', {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({ artistSlugs }),
  })
}

export function toggleArtistFavorite(token: string, artistSlug: string) {
  return request<ArtistMark>('/api/prompt-library/artist-favorites/toggle', {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({ artistSlugs: [artistSlug] }),
  })
}

export function toggleArtistTested(token: string, artistSlug: string) {
  return request<ArtistMark>('/api/prompt-library/artist-tested/toggle', {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({ artistSlugs: [artistSlug] }),
  })
}

export function toggleArtistCategory(token: string, categoryId: number, artistSlug: string) {
  return request<ArtistMark>(`/api/prompt-library/artist-categories/${categoryId}/toggle`, {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({ artistSlugs: [artistSlug] }),
  })
}

export function createArtistCategory(token: string, body: { name: string; color?: string }) {
  return request<ArtistCategory>('/api/prompt-library/artist-categories', {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify(body),
  })
}

export function updateArtistCategory(token: string, id: number, body: { name?: string; color?: string }) {
  return request<ArtistCategory>(`/api/prompt-library/artist-categories/${id}`, {
    method: 'PATCH',
    headers: authHeaders(token),
    body: JSON.stringify(body),
  })
}

export async function deleteArtistCategory(token: string, id: number) {
  let response: Response
  try {
    response = await fetch(javaApiUrl(`/api/prompt-library/artist-categories/${id}`), {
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

export function listCharacters(query: {
  q?: string
  series?: string[]
  hairColors?: string[]
  eyeColors?: string[]
  categoryId?: number
  token?: string
  page: number
  size?: number
}) {
  const params = new URLSearchParams({
    page: String(query.page),
    size: String(query.size ?? 25),
  })
  if (query.q?.trim()) {
    params.set('q', query.q.trim())
  }
  if (query.categoryId != null) {
    params.set('categoryId', String(query.categoryId))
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
  const personal = query.categoryId != null
  const send = personal ? request : requestPublic
  return send<PagePayload<PromptCharacter>>(`/api/public/prompt-library/characters?${params}`, {
    headers: personal && query.token ? { Authorization: `Bearer ${query.token}` } : undefined,
  })
}

export function listCharacterFacets() {
  return requestPublic<FacetGroup[]>('/api/public/prompt-library/character-facets')
}

export type CharacterMark = {
  characterTag: string
  categoryIds: number[]
}

export function listCharacterCategories(token: string) {
  return request<ArtistCategory[]>('/api/prompt-library/character-categories', {
    headers: { Authorization: `Bearer ${token}` },
  })
}

export function lookupCharacterMarks(token: string, characterTags: string[]) {
  return request<CharacterMark[]>('/api/prompt-library/character-categories/marks', {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({ artistSlugs: characterTags }),
  })
}

export function toggleCharacterCategory(token: string, categoryId: number, characterTag: string) {
  return request<CharacterMark>(`/api/prompt-library/character-categories/${categoryId}/toggle`, {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({ artistSlugs: [characterTag] }),
  })
}

export function createCharacterCategory(token: string, body: { name: string; color?: string }) {
  return request<ArtistCategory>('/api/prompt-library/character-categories', {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify(body),
  })
}

export function updateCharacterCategory(token: string, id: number, body: { name?: string; color?: string }) {
  return request<ArtistCategory>(`/api/prompt-library/character-categories/${id}`, {
    method: 'PATCH',
    headers: authHeaders(token),
    body: JSON.stringify(body),
  })
}

export async function deleteCharacterCategory(token: string, id: number) {
  let response: Response
  try {
    response = await fetch(javaApiUrl(`/api/prompt-library/character-categories/${id}`), {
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

export function listSeries(query: { q?: string; limit?: number } = {}) {
  const params = new URLSearchParams({
    limit: String(query.limit ?? 50),
  })
  if (query.q?.trim()) {
    params.set('q', query.q.trim())
  }
  return requestPublic<PromptSeries[]>(`/api/public/prompt-library/series?${params}`)
}

export function listModifiers() {
  return requestPublic<ModifierGroup[]>('/api/public/prompt-library/modifiers')
}

export type LensTag = {
  id: number
  group: string
  tagEn: string
  labelZh: string
  previewUrl: string | null
  popularity?: number
  aliases?: string | null
  restricted?: boolean
}

export type TagRestrictedResult = {
  id: number
  categoryType: string
  tagEn: string
  restricted: boolean
}

export type LensCatalogue = {
  groups: { group: string; tags: LensTag[] }[]
  hiddenCount: number
  totalCount?: number
}

export function listLens(includeRestricted = false) {
  return requestPublic<LensCatalogue>(
    `/api/public/prompt-library/lens?includeRestricted=${includeRestricted ? 'true' : 'false'}`,
  )
}

export function listStyles(includeRestricted = false) {
  return requestPublic<LensCatalogue>(
    `/api/public/prompt-library/styles?includeRestricted=${includeRestricted ? 'true' : 'false'}`,
  )
}

export function listCatalog(type: string, includeRestricted = false) {
  return requestPublic<LensCatalogue>(
    `/api/public/prompt-library/catalog?type=${encodeURIComponent(type)}&includeRestricted=${includeRestricted ? 'true' : 'false'}`,
  )
}

export function updateCatalogTagRestricted(token: string, id: number, restricted: boolean) {
  return request<TagRestrictedResult>(`/api/admin/prompt-library/catalog/${id}/restricted`, {
    method: 'PATCH',
    headers: authHeaders(token),
    body: JSON.stringify({ restricted }),
  })
}

export type DrawSlot = {
  coreSlot: string
  tagEn: string
  labelZh: string
  popularity: number
  source: 'locked' | 'theme' | 'random'
}

export type DrawRequest = {
  characterTags?: string
  themePrompt?: string
  lockedSlots?: Record<string, string>
  minPopularity?: number
  includeRestricted?: boolean
  rerollSlots?: string[]
  enabledSlots?: string[]
}

export type DrawResult = {
  characterTags: string
  themePrompt: string | null
  slots: DrawSlot[]
  themeProp: DrawSlot | null
  warning: string | null
}

export function drawPrompt(body: DrawRequest) {
  return request<DrawResult>('/api/public/prompt-library/draw', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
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
