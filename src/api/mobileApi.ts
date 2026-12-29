import type { GalleryItem } from './galleryApi'

export type DailyReviewFilterStatus = 'PENDING' | 'RERUN' | 'ALL'
export type DailyReviewAction = 'APPROVE' | 'RERUN' | 'REJECT'
export type MobileTodoCategory = 'TODO' | 'IDEA'

export type DailyReviewListResponse = {
  pendingCount: number
  rerunCount: number
  items: GalleryItem[]
}

export type DailyReviewActionResponse = {
  action: DailyReviewAction
  item: GalleryItem
  remainingPending: number
  remainingRerun: number
}

export type MobileTodoItem = {
  id: number
  content: string
  category: MobileTodoCategory
  completed: boolean
  targetDate: string | null
  completedAt: string | null
  createdAt: string
  updatedAt: string
}

export type CreateMobileTodoInput = {
  content: string
  category?: MobileTodoCategory
  targetDate?: string | null
}

export type UpdateMobileTodoInput = {
  content?: string
  category?: MobileTodoCategory
  completed?: boolean
  targetDate?: string | null
}

type ApiResponse<T> = {
  success: boolean
  message: string
  data: T | null
}

function javaApiBase(): string {
  return (import.meta.env.VITE_JAVA_API_BASE ?? '').replace(/\/$/, '')
}

function javaApiUrl(path: string): string {
  return `${javaApiBase()}${path}`
}

export function resolveMobileAssetUrl(url: string | null | undefined): string {
  if (!url) {
    return ''
  }
  if (/^https?:\/\//i.test(url) || url.startsWith('data:')) {
    return url
  }
  const base = javaApiBase()
  if (!base) {
    return url
  }
  return url.startsWith('/') ? `${base}${url}` : `${base}/${url}`
}

async function sendMobile<T>(token: string, path: string, init: RequestInit = {}): Promise<T> {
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
    throw new Error('連不到後端服務，請確認網路或後端是否已啟動。')
  }

  const payload = (await response.json().catch(() => null)) as ApiResponse<T> | null
  if (response.status === 401) {
    throw new Error('未登入或登入已過期，請重新登入。')
  }
  if (response.status === 403) {
    throw new Error('此功能僅限管理員使用。')
  }
  if (!response.ok || !payload?.success) {
    throw new Error(payload?.message || `請求失敗（${response.status}）`)
  }
  return payload.data as T
}

export function fetchDailyReview(
  token: string,
  status: DailyReviewFilterStatus = 'PENDING',
): Promise<DailyReviewListResponse> {
  const params = new URLSearchParams({ status })
  return sendMobile<DailyReviewListResponse>(token, `/api/mobile/daily-review?${params}`)
}

export function submitDailyReviewAction(
  token: string,
  id: number,
  action: DailyReviewAction,
  note?: string,
): Promise<DailyReviewActionResponse> {
  return sendMobile<DailyReviewActionResponse>(token, `/api/mobile/daily-review/${id}/action`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, note: note?.trim() || undefined }),
  })
}

export function listMobileTodos(
  token: string,
  filters: { category?: MobileTodoCategory; date?: string; completed?: boolean } = {},
): Promise<MobileTodoItem[]> {
  const params = new URLSearchParams()
  if (filters.category) {
    params.set('category', filters.category)
  }
  if (filters.date) {
    params.set('date', filters.date)
  }
  if (filters.completed !== undefined) {
    params.set('completed', String(filters.completed))
  }
  const qs = params.toString()
  return sendMobile<MobileTodoItem[]>(token, `/api/mobile/todos${qs ? `?${qs}` : ''}`)
}

export function createMobileTodo(
  token: string,
  input: CreateMobileTodoInput,
): Promise<MobileTodoItem> {
  return sendMobile<MobileTodoItem>(token, '/api/mobile/todos', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  })
}

export function updateMobileTodo(
  token: string,
  id: number,
  patch: UpdateMobileTodoInput,
): Promise<MobileTodoItem> {
  return sendMobile<MobileTodoItem>(token, `/api/mobile/todos/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  })
}

export function deleteMobileTodo(token: string, id: number): Promise<void> {
  return sendMobile<void>(token, `/api/mobile/todos/${id}`, {
    method: 'DELETE',
  })
}
