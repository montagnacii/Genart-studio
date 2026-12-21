import type { AuthUser, UserRole } from '../auth/types'

type AuthPayload = {
  token: string
  userId: string
  username: string
  role?: string
}

type MePayload = {
  userId: string
  username: string
  role?: string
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
): Promise<AuthPayload> {
  return postAuth('/api/auth/register', username, password, {
    challengeToken,
    challengeAnswer,
  })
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

export function toAuthUser(userId: string, username: string, role?: string): AuthUser {
  const name = username.trim()
  return {
    id: userId,
    name,
    email: name,
    initials: name.slice(0, 1).toUpperCase() || '?',
    label: '已登入',
    role: normalizeRole(role),
  }
}
