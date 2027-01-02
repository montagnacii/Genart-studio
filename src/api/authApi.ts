import type { AuthUser, ExternalLink, UserRole } from '../auth/types'

type AuthPayload = {
  token: string
  userId: string
  username: string
  role?: string
  avatarUrl?: string | null
  email?: string | null
  bio?: string | null
  externalLinksJson?: string | null
}

type MePayload = {
  userId: string
  username: string
  role?: string
  avatarUrl?: string | null
  email?: string | null
  bio?: string | null
  externalLinksJson?: string | null
}

export type ProfileUpdateInput = {
  username?: string
  bio?: string
  externalLinks?: ExternalLink[]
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

async function postAuth(
  path: string,
  username: string,
  password: string,
  extra?: Record<string, string | number | boolean>,
): Promise<AuthPayload> {
  let response: Response
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), 20000)
  try {
    response = await fetch(javaApiUrl(path), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password, ...extra }),
      signal: controller.signal,
    })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new Error('登入逾時，請再試一次。')
    }
    throw new Error('連不到登入服務。請確認 Java API 已在 8080 埠啟動。')
  } finally {
    window.clearTimeout(timer)
  }

  let payload: ApiResponse<AuthPayload> | null = null
  try {
    payload = (await response.json()) as ApiResponse<AuthPayload>
  } catch {
    payload = null
  }

  if (!response.ok || !payload?.success || !payload.data?.token) {
    throw new Error(payload?.message || `登入服務回應 ${response.status}`)
  }

  return payload.data
}

export function loginRequest(username: string, password: string, remember = false): Promise<AuthPayload> {
  return postAuth('/api/auth/login', username, password, { remember })
}

export async function registerChallengeRequest(): Promise<{ token: string; prompt: string }> {
  let response: Response
  try {
    response = await fetch(javaApiUrl('/api/auth/register-challenge'))
  } catch {
    throw new Error('連不到登入服務。請確認 Java API 已在 8080 埠啟動。')
  }
  let payload: ApiResponse<{ token: string; prompt: string }> | null = null
  try {
    payload = (await response.json()) as ApiResponse<{ token: string; prompt: string }>
  } catch {
    payload = null
  }
  if (!response.ok || !payload?.success || !payload.data?.token || !payload.data.prompt) {
    throw new Error(payload?.message || '無法取得驗證題')
  }
  return payload.data
}

export function registerRequest(
  username: string,
  password: string,
  challengeToken: string,
  challengeAnswer: number,
  email?: string,
): Promise<AuthPayload> {
  const extra: Record<string, string | number | boolean> = {
    challengeToken,
    challengeAnswer,
  }
  if (email && email.trim()) {
    extra.email = email.trim()
  }
  return postAuth('/api/auth/register', username, password, extra)
}

export async function forgotPasswordRequest(
  email: string,
): Promise<{ message: string; expiresInMinutes: number }> {
  let response: Response
  try {
    response = await fetch(javaApiUrl('/api/auth/forgot-password'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: email.trim() }),
    })
  } catch {
    throw new Error('連不到登入服務。請確認 Java API 已啟動。')
  }
  const payload = (await response.json().catch(() => null)) as ApiResponse<{
    message: string
    expiresInMinutes: number
  }> | null
  if (!response.ok || !payload?.success || !payload.data) {
    throw new Error(payload?.message || `寄送驗證碼失敗（${response.status}）`)
  }
  return payload.data
}

export async function resetPasswordRequest(
  email: string,
  code: string,
  newPassword: string,
): Promise<void> {
  let response: Response
  try {
    response = await fetch(javaApiUrl('/api/auth/reset-password'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: email.trim(),
        code: code.trim(),
        newPassword,
      }),
    })
  } catch {
    throw new Error('連不到登入服務。請確認 Java API 已啟動。')
  }
  const payload = (await response.json().catch(() => null)) as ApiResponse<null> | null
  if (!response.ok || !payload?.success) {
    throw new Error(payload?.message || `重設密碼失敗（${response.status}）`)
  }
}

export async function googleLoginRequest(idToken: string): Promise<AuthPayload> {
  let response: Response
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), 20000)
  try {
    response = await fetch(javaApiUrl('/api/auth/google'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken }),
      signal: controller.signal,
    })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new Error('登入逾時，請再試一次。')
    }
    throw new Error('連不到登入服務。請確認 Java API 已在 8080 埠啟動。')
  } finally {
    window.clearTimeout(timer)
  }

  let payload: ApiResponse<AuthPayload> | null = null
  try {
    payload = (await response.json()) as ApiResponse<AuthPayload>
  } catch {
    payload = null
  }

  if (!response.ok || !payload?.success || !payload.data?.token) {
    throw new Error(payload?.message || `登入服務回應 ${response.status}`)
  }

  return payload.data
}

export function normalizeRole(role: string | undefined): UserRole {
  return role === 'ADMIN' ? 'ADMIN' : 'USER'
}

export async function meRequest(token: string): Promise<MePayload> {
  let response: Response
  try {
    response = await fetch(javaApiUrl('/api/auth/me'), {
      headers: { Authorization: `Bearer ${token}` },
    })
  } catch {
    throw new Error('連不到登入服務。請確認 Java API 已在 8080 埠啟動。')
  }

  let payload: ApiResponse<MePayload> | null = null
  try {
    payload = (await response.json()) as ApiResponse<MePayload>
  } catch {
    payload = null
  }

  if (response.status === 401) {
    throw new Error('未登入或 token 無效')
  }
  if (!response.ok || !payload?.success || !payload.data) {
    throw new Error(payload?.message || `登入服務回應 ${response.status}`)
  }
  return payload.data
}

export async function updateProfileRequest(
  token: string,
  input: ProfileUpdateInput,
): Promise<MePayload> {
  const payloadBody: Record<string, string> = {}
  if (input.username !== undefined) {
    payloadBody.username = input.username
  }
  if (input.bio !== undefined) {
    payloadBody.bio = input.bio
  }
  if (input.externalLinks !== undefined) {
    const cleaned = input.externalLinks
      .map((link) => ({ label: link.label.trim(), url: link.url.trim() }))
      .filter((link) => link.url.length > 0)
    payloadBody.externalLinksJson = cleaned.length > 0 ? JSON.stringify(cleaned) : ''
  }

  let response: Response
  try {
    response = await fetch(javaApiUrl('/api/auth/profile'), {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payloadBody),
    })
  } catch {
    throw new Error('連不到登入服務。請確認 Java API 已在 8080 埠啟動。')
  }

  let payload: ApiResponse<MePayload> | null = null
  try {
    payload = (await response.json()) as ApiResponse<MePayload>
  } catch {
    payload = null
  }

  if (response.status === 401) {
    throw new Error('未登入或 token 無效')
  }
  if (!response.ok || !payload?.success || !payload.data) {
    throw new Error(payload?.message || `更新個人資料失敗（${response.status}）`)
  }
  return payload.data
}

export async function uploadAvatarRequest(token: string, file: File): Promise<MePayload> {
  const body = new FormData()
  body.append('file', file)

  let response: Response
  try {
    response = await fetch(javaApiUrl('/api/auth/avatar'), {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body,
    })
  } catch {
    throw new Error('連不到登入服務。請確認 Java API 已在 8080 埠啟動。')
  }

  let payload: ApiResponse<MePayload> | null = null
  try {
    payload = (await response.json()) as ApiResponse<MePayload>
  } catch {
    payload = null
  }

  if (response.status === 401) {
    throw new Error('未登入或 token 無效')
  }
  if (!response.ok || !payload?.success || !payload.data) {
    throw new Error(payload?.message || `頭貼上傳失敗（${response.status}）`)
  }
  return payload.data
}

function parseExternalLinks(raw: string | null | undefined): ExternalLink[] {
  if (!raw || !raw.trim()) {
    return []
  }
  try {
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) {
      return []
    }
    return parsed
      .filter((item): item is { label?: unknown; url?: unknown } => Boolean(item) && typeof item === 'object')
      .map((item) => ({
        label: typeof item.label === 'string' ? item.label.trim() : '',
        url: typeof item.url === 'string' ? item.url.trim() : '',
      }))
      .filter((item) => item.url.length > 0)
  } catch {
    return []
  }
}

export function toAuthUser(
  userId: string,
  username: string,
  role?: string,
  avatarUrl?: string | null,
  email?: string | null,
  bio?: string | null,
  externalLinksJson?: string | null,
): AuthUser {
  const name = username.trim()
  const cleanEmail = email?.trim() || ''
  const cleanAvatar = avatarUrl?.trim() || null
  const cleanBio = bio?.trim() || ''
  return {
    id: userId,
    name,
    email: cleanEmail,
    avatarUrl: cleanAvatar,
    bio: cleanBio,
    externalLinks: parseExternalLinks(externalLinksJson),
    initials: name.slice(0, 1).toUpperCase() || '?',
    label: cleanEmail && cleanEmail !== name ? cleanEmail : '已登入',
    role: normalizeRole(role),
  }
}
