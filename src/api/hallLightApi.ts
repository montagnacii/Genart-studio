import type { HallDocument } from '@/lighting/hallLightModel'

type ApiResponse<T> = {
  success: boolean
  message: string
  data: T | null
}

export type HallLightPayload = {
  document: HallDocument | null
}

function authHeaders(token: string): HeadersInit {
  return {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  }
}

export async function fetchHallLight(): Promise<HallDocument | null> {
  const response = await fetch('/api/public/hall-light')
  if (!response.ok) {
    throw new Error(`光影設定讀取失敗（${response.status}）`)
  }
  const payload = await response.json() as ApiResponse<HallLightPayload>
  return payload.data?.document ?? null
}

export async function saveHallLight(token: string, document: HallDocument): Promise<HallDocument> {
  const response = await fetch('/api/admin/hall-light', {
    method: 'PUT',
    headers: authHeaders(token),
    body: JSON.stringify(document),
  })
  const payload = await response.json().catch(() => null) as ApiResponse<HallLightPayload> | null
  if (!response.ok || !payload?.success || !payload.data?.document) {
    throw new Error(payload?.message || `光影設定儲存失敗（${response.status}）`)
  }
  return payload.data.document
}
