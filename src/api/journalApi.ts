export type MuseThemeSummary = {
  id: number
  title: string
  rationale: string | null
  characterTag: string | null
  status: string
}

export type JournalEntry = {
  date: string
  done: string
  plan: string
  museArticleTitle: string
  museTheme: MuseThemeSummary | null
}

type ApiResponse<T> = {
  success: boolean
  message: string
  data: T | null
}

function authHeaders(token: string, json = false): HeadersInit {
  const headers: Record<string, string> = { Authorization: `Bearer ${token}` }
  if (json) {
    headers['Content-Type'] = 'application/json'
  }
  return headers
}

async function readPayload<T>(response: Response): Promise<ApiResponse<T>> {
  const payload = await response.json().catch(() => null) as ApiResponse<T> | null
  if (!response.ok || !payload?.success || payload.data == null) {
    throw new Error(payload?.message || `請求失敗（${response.status}）`)
  }
  return payload
}

export async function listJournal(token: string, from: string, to: string): Promise<JournalEntry[]> {
  const params = new URLSearchParams({ from, to })
  const response = await fetch(`/api/journal?${params}`, { headers: authHeaders(token) })
  const payload = await readPayload<JournalEntry[]>(response)
  return payload.data ?? []
}

export async function saveJournal(
  token: string,
  date: string,
  body: { done: string; plan: string; museArticleTitle: string },
): Promise<JournalEntry> {
  const response = await fetch(`/api/journal/${date}`, {
    method: 'PUT',
    headers: authHeaders(token, true),
    body: JSON.stringify(body),
  })
  const payload = await readPayload<JournalEntry>(response)
  return payload.data as JournalEntry
}
