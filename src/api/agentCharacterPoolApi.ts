export type RecognitionStatus = 'VERIFIED' | 'UNTESTED' | 'BLACKLISTED' | 'NEEDS_REVIEW'

export type CharacterPoolItem = {
  id: number
  characterTag: string
  seriesTag: string | null
  seriesName: string | null
  trigger: string | null
  appearancePrompt: string | null
  defaultOutfitTags: string | null
  recognitionStatus: RecognitionStatus
  enabled: boolean
  weight: number
  birthdayMonth: number | null
  birthdayDay: number | null
  popularity: number | null
  lastUsedDate: string | null
  useCount: number
  recognitionSuccessCount: number
  recognitionFailCount: number
  identityNotes: string | null
  source: string | null
  verifiedAt: string | null
  createdAt: string
  updatedAt: string
}

export type CharacterPoolUpsertRequest = {
  characterTag: string
  seriesTag?: string | null
  seriesName?: string | null
  trigger?: string | null
  appearancePrompt?: string | null
  defaultOutfitTags?: string | null
  recognitionStatus?: RecognitionStatus
  enabled?: boolean
  weight?: number
  birthdayMonth?: number | null
  birthdayDay?: number | null
  popularity?: number | null
  identityNotes?: string | null
  source?: string | null
}

export type CharacterPoolPatchRequest = {
  seriesTag?: string | null
  seriesName?: string | null
  trigger?: string | null
  appearancePrompt?: string | null
  defaultOutfitTags?: string | null
  recognitionStatus?: RecognitionStatus
  enabled?: boolean
  weight?: number
  birthdayMonth?: number | null
  birthdayDay?: number | null
  clearBirthday?: boolean
  popularity?: number | null
  identityNotes?: string | null
  source?: string | null
}

export type CharacterPoolPage = {
  content: CharacterPoolItem[]
  page: number
  size: number
  totalElements: number
  totalPages: number
}

export type CharacterPoolImportError = {
  index: number
  characterTag: string | null
  reason: string
}

export type CharacterPoolImportResponse = {
  inserted: number
  updated: number
  skipped: number
  unmatchedTags: string[]
  errors: CharacterPoolImportError[]
}

type ApiEnvelope<T> = {
  success: boolean
  message: string
  data: T | null
}

function javaApiUrl(path: string): string {
  const base = (import.meta.env.VITE_JAVA_API_BASE ?? '').replace(/\/$/, '')
  return `${base}${path}`
}

async function sendPool<T>(token: string, path: string, init: RequestInit = {}): Promise<T> {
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
    throw new Error('連不到後端服務，請確認 Java API 已啟動。')
  }
  const payload = (await response.json().catch(() => null)) as ApiEnvelope<T> | null
  if (!response.ok || !payload?.success) {
    throw new Error(payload?.message || `請求失敗（HTTP ${response.status}）`)
  }
  return payload.data as T
}

export function listCharacterPool(
  token: string,
  query: {
    status?: RecognitionStatus | ''
    seriesTag?: string
    q?: string
    page?: number
    size?: number
  } = {},
): Promise<CharacterPoolPage> {
  const params = new URLSearchParams()
  if (query.status) params.set('status', query.status)
  if (query.seriesTag?.trim()) params.set('seriesTag', query.seriesTag.trim())
  if (query.q?.trim()) params.set('q', query.q.trim())
  if (query.page != null) params.set('page', String(query.page))
  if (query.size != null) params.set('size', String(query.size))
  const qs = params.toString()
  return sendPool(token, `/api/admin/agent-character-pool${qs ? `?${qs}` : ''}`)
}

export function upsertCharacterPool(
  token: string,
  body: CharacterPoolUpsertRequest,
): Promise<CharacterPoolItem> {
  return sendPool(token, '/api/admin/agent-character-pool', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

export function patchCharacterPool(
  token: string,
  characterTag: string,
  body: CharacterPoolPatchRequest,
): Promise<CharacterPoolItem> {
  return sendPool(token, `/api/admin/agent-character-pool/${encodeURIComponent(characterTag)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

export function importCharacterPool(
  token: string,
  items: CharacterPoolUpsertRequest[],
): Promise<CharacterPoolImportResponse> {
  return sendPool(token, '/api/admin/agent-character-pool/import', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(items),
  })
}

export type DailyCharacterAssignmentItem = {
  id: number
  date: string
  characterTag: string
  seriesTag: string | null
  seriesName: string | null
  selectionReason: 'BIRTHDAY' | 'ROTATION' | 'MANUAL'
  status: 'RESERVED' | 'USED'
  createdAt: string
  updatedAt: string
}

export function listDailyCharacterAssignments(
  token: string,
  query: { from?: string; to?: string } = {},
): Promise<DailyCharacterAssignmentItem[]> {
  const params = new URLSearchParams()
  if (query.from) params.set('from', query.from)
  if (query.to) params.set('to', query.to)
  const qs = params.toString()
  return sendPool(token, `/api/admin/agent-character-pool/assignments${qs ? `?${qs}` : ''}`)
}

export function assignDailyCharacterByAdmin(
  token: string,
  date: string,
  characterTag: string,
): Promise<DailyCharacterAssignmentItem> {
  return sendPool(token, `/api/admin/agent-character-pool/assignments/${encodeURIComponent(date)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ characterTag }),
  })
}

export function deleteDailyCharacterAssignment(
  token: string,
  date: string,
): Promise<null> {
  return sendPool(token, `/api/admin/agent-character-pool/assignments/${encodeURIComponent(date)}`, {
    method: 'DELETE',
  })
}
