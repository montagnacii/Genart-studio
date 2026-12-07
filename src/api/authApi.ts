import type { AuthUser } from '../auth/types'

type AuthPayload = {
  token: string
  userId: string
  username: string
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

async function postAuth(path: string, username: string, password: string): Promise<AuthPayload> {
  let response: Response
  try {
    response = await fetch(javaApiUrl(path), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    })
  } catch {
    throw new Error('連不到登入服務。請確認 Java API 已在 8080 埠啟動。')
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

export function loginRequest(username: string, password: string): Promise<AuthPayload> {
  return postAuth('/api/auth/login', username, password)
}

export function registerRequest(username: string, password: string): Promise<AuthPayload> {
  return postAuth('/api/auth/register', username, password)
}

export async function googleLoginRequest(idToken: string): Promise<AuthPayload> {
  let response: Response
  try {
    response = await fetch(javaApiUrl('/api/auth/google'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken }),
    })
  } catch {
    throw new Error('連不到登入服務。請確認 Java API 已在 8080 埠啟動。')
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

export function toAuthUser(userId: string, username: string): AuthUser {
  const name = username.trim()
  return {
    id: userId,
    name,
    email: name,
    initials: name.slice(0, 1).toUpperCase() || '?',
    label: '已登入',
  }
}
