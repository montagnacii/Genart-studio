import type { StrokePaintResponse } from '@/types/strokePaint'

export const DEFAULT_DEMO_IMAGE = '/demos/stroke-paint/reference.jpg'
export const DEFAULT_DEMO_VIDEO = '/demos/stroke-paint/painting.mp4'

function apiUrl(path: string): string {
  const base = (import.meta.env.VITE_API_BASE ?? '').replace(/\/$/, '')
  return `${base}${path}`
}

export async function requestStrokePaint(file: File, seed = 42): Promise<StrokePaintResponse> {
  const body = new FormData()
  body.append('file', file)
  body.append('seed', String(seed))

  let response: Response
  try {
    response = await fetch(apiUrl('/api/stroke-paint'), {
      method: 'POST',
      body,
    })
  } catch {
    throw new Error('連不到分析服務。請確認 FastAPI 已在 8000 埠啟動。')
  }

  if (!response.ok) {
    if (response.status === 502 || response.status === 503 || response.status === 504) {
      throw new Error('分析服務沒有回應（502）。請確認 FastAPI 已在 8000 埠啟動後再上傳。')
    }
    let detail = `伺服器回應 ${response.status}`
    try {
      const payload = (await response.json()) as { detail?: string }
      if (payload.detail) {
        detail = payload.detail
      }
    } catch {
      /* keep fallback */
    }
    throw new Error(detail)
  }

  return (await response.json()) as StrokePaintResponse
}

function triggerFileDownload(href: string, filename: string) {
  const link = document.createElement('a')
  link.href = href
  link.download = filename
  link.click()
}

export function downloadDemoMp4() {
  triggerFileDownload(DEFAULT_DEMO_VIDEO, 'stroke-paint-demo.mp4')
}

export function downloadBlob(blob: Blob, filename: string) {
  const href = URL.createObjectURL(blob)
  triggerFileDownload(href, filename)
  window.setTimeout(() => URL.revokeObjectURL(href), 4000)
}

export async function transcodeToMp4(blob: Blob): Promise<Blob> {
  const body = new FormData()
  body.append('file', blob, 'strokes.webm')
  let response: Response
  try {
    response = await fetch(apiUrl('/api/transcode-mp4'), {
      method: 'POST',
      body,
    })
  } catch {
    throw new Error('連不到轉檔服務。請確認 FastAPI 已在 8000 埠啟動。')
  }
  if (!response.ok) {
    throw new Error(`轉成 MP4 失敗（${response.status}）`)
  }
  return await response.blob()
}

export async function loadDefaultDemoFile(): Promise<File> {
  const response = await fetch(DEFAULT_DEMO_IMAGE)
  if (!response.ok) {
    throw new Error('找不到預設範例圖')
  }
  const blob = await response.blob()
  return new File([blob], 'reference.jpg', { type: blob.type || 'image/jpeg' })
}
