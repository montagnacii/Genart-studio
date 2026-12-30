type ApiResponse<T> = {
  success: boolean
  message: string
  data: T | null
}

export type PixaiCreateTask = {
  id: string
  status: string
  paidQuota: number | null
}

export type PixaiTaskStatus = {
  id: string
  status: string
  mediaUrls: string[]
  seed: string | null
  paidQuota: number | null
}

export type PixaiModelOption = {
  modelVersionId: string
  name: string
  family: string
  supportsNegativePrompt: boolean
  modes: string[]
  defaultMode: string | null
  promptMaxLength: number
  loraBaseModelType: string
  supportsStyle: boolean
}

export type PixaiStyleOption = {
  key: string
  label: string
}

export type PixaiModels = {
  defaultModelVersionId: string
  models: PixaiModelOption[]
  aspectRatios: string[]
  sizes: string[]
  styles: PixaiStyleOption[]
}

export type PixaiLoraInput = {
  modelId: string
  weight: number
}

export type PixaiLoraOption = {
  modelId: string
  versionId: string
  title: string
  triggerWords: string | null
  thumbnailUrl: string | null
}

export type PixaiLoraSearch = {
  items: PixaiLoraOption[]
  hasMore: boolean
}

export type PixaiMarketItem = {
  id: string
  title: string
  type: string | null
  versionId: string
  versionName: string | null
  modelType: string | null
  loraBaseModelType: string | null
  loraBaseModelTypes: string[]
  triggerWords: string | null
  thumbnailUrl: string | null
  previewUrl: string | null
}

export type PixaiMarketSearch = {
  items: PixaiMarketItem[]
  hasMore: boolean
}

export type PixaiModelVersion = {
  id: string
  modelTitle: string | null
  thumbnailUrl: string | null
  previewUrl: string | null
}

export type PixaiFavoriteLora = {
  modelVersionId: string
  title: string
  thumbnailUrl: string | null
  loraBaseModelType: string | null
  triggerWords: string | null
  defaultWeight: number
  agentEnabled: boolean
  note: string | null
  createdAt: string | null
}

export type PixaiFavoriteLoraImport = {
  items: PixaiFavoriteLora[]
  failed: { input: string; message: string }[]
}

export type PixaiPromptHelperMode = 'disable' | 'low' | 'medium' | 'enable'

export type PixaiCreateBody = {
  prompt: string
  negativePrompt?: string
  aspectRatio?: string
  modelVersionId?: string
  size?: string
  width?: number
  height?: number
  mode?: string
  seed?: number
  batchSize?: number
  styleKey?: string
  promptHelper?: PixaiPromptHelperMode
  loras?: PixaiLoraInput[]
}

export type PixaiSizePreset = {
  id: string | null
  width: number
  height: number
  ratioLabel: string | null
  accessStatus: string | null
  requiredMembershipTier: number
}

export type PixaiSizeRange = {
  name: string | null
  minWidth: number
  maxWidth: number
  minHeight: number
  maxHeight: number
  step: number
  accessStatus: string | null
  requiredMembershipTier: number
  presets: PixaiSizePreset[]
}

export type PixaiSizeConfig = {
  ranges: PixaiSizeRange[]
}

export type PixaiHistoryImage = {
  artworkId: number
  thumbnailUrl: string | null
  originalFileUrl: string
  width: number | null
  height: number | null
  published: boolean
}

export type PixaiHistoryLora = {
  modelId: string | null
  versionId: string
  title: string | null
  weight: number | null
  triggerWords: string | null
  thumbnailUrl: string | null
  previewUrl: string | null
  loraBaseModelType: string | null
  loraBaseModelTypes: string[] | null
}

export type PixaiHistoryBatch = {
  taskId: string
  prompt: string | null
  negativePrompt: string | null
  modelVersionId: string | null
  seed: string | null
  paidQuota: number | null
  aspectRatio: string | null
  size: string | null
  useCustomSize: boolean | null
  customWidth: number | null
  customHeight: number | null
  mode: string | null
  batchSize: number | null
  styleKey: string | null
  promptHelper: string | null
  rewrittenPrompt: string | null
  loras: PixaiHistoryLora[]
  createdAt: string | null
  images: PixaiHistoryImage[]
}

function javaApiUrl(path: string): string {
  const base = (import.meta.env.VITE_JAVA_API_BASE ?? '').replace(/\/$/, '')
  return `${base}${path}`
}

function authHeaders(token: string, json = false): HeadersInit {
  const headers: Record<string, string> = { Authorization: `Bearer ${token}` }
  if (json) {
    headers['Content-Type'] = 'application/json'
  }
  return headers
}

async function readPayload<T>(response: Response): Promise<ApiResponse<T> | null> {
  try {
    return (await response.json()) as ApiResponse<T>
  } catch {
    return null
  }
}

function failMessage(response: Response, payload: ApiResponse<unknown> | null, fallback: string): string {
  if (response.status === 401) {
    return '未登入或 token 無效'
  }
  if (response.status === 403) {
    return '沒有權限'
  }
  return payload?.message || `${fallback}（${response.status}）`
}

function readQuota(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

export async function listPixaiModels(token: string): Promise<PixaiModels> {
  let response: Response
  try {
    response = await fetch(javaApiUrl('/api/admin/pixai/models'), {
      headers: authHeaders(token),
    })
  } catch {
    throw new Error('連不到生圖服務。雲端後端可能正在喚醒，請稍候再試。')
  }
  const payload = await readPayload<PixaiModels>(response)
  if (!response.ok || !payload?.success || !payload.data?.models?.length) {
    throw new Error(failMessage(response, payload, '無法載入模型清單'))
  }
  return {
    defaultModelVersionId: payload.data.defaultModelVersionId,
    models: payload.data.models,
    aspectRatios: Array.isArray(payload.data.aspectRatios) ? payload.data.aspectRatios : [],
    sizes: Array.isArray(payload.data.sizes) ? payload.data.sizes : ['1k', '1.5k'],
    styles: Array.isArray(payload.data.styles) ? payload.data.styles : [],
  }
}

export async function searchPixaiLoras(
  token: string,
  params: { modelVersionId: string; keyword?: string; offset?: number },
): Promise<PixaiLoraSearch> {
  const query = new URLSearchParams({ modelVersionId: params.modelVersionId })
  if (params.keyword?.trim()) {
    query.set('keyword', params.keyword.trim())
  }
  if (params.offset && params.offset > 0) {
    query.set('offset', String(params.offset))
  }
  let response: Response
  try {
    response = await fetch(javaApiUrl(`/api/admin/pixai/loras?${query.toString()}`), {
      headers: authHeaders(token),
    })
  } catch {
    throw new Error('連不到生圖服務。雲端後端可能正在喚醒，請稍候再試。')
  }
  const payload = await readPayload<PixaiLoraSearch>(response)
  if (!response.ok || !payload?.success || !payload.data) {
    throw new Error(failMessage(response, payload, '無法搜尋 LoRA'))
  }
  return {
    items: Array.isArray(payload.data.items) ? payload.data.items : [],
    hasMore: Boolean(payload.data.hasMore),
  }
}

function readMarketItem(value: unknown): PixaiMarketItem | null {
  if (!value || typeof value !== 'object') {
    return null
  }
  const item = value as Partial<PixaiMarketItem>
  if (typeof item.versionId !== 'string' || !item.versionId || typeof item.title !== 'string') {
    return null
  }
  return {
    id: typeof item.id === 'string' ? item.id : item.versionId,
    title: item.title,
    type: typeof item.type === 'string' ? item.type : null,
    versionId: item.versionId,
    versionName: typeof item.versionName === 'string' ? item.versionName : null,
    modelType: typeof item.modelType === 'string' ? item.modelType : null,
    loraBaseModelType: typeof item.loraBaseModelType === 'string' ? item.loraBaseModelType : null,
    loraBaseModelTypes: Array.isArray(item.loraBaseModelTypes)
      ? item.loraBaseModelTypes.filter((entry): entry is string => typeof entry === 'string' && entry.length > 0)
      : [],
    triggerWords: typeof item.triggerWords === 'string' && item.triggerWords.trim() ? item.triggerWords : null,
    thumbnailUrl: typeof item.thumbnailUrl === 'string' && item.thumbnailUrl ? item.thumbnailUrl : null,
    previewUrl: typeof item.previewUrl === 'string' && item.previewUrl ? item.previewUrl : null,
  }
}

export async function searchPixaiLoraMarket(
  token: string,
  params: { modelVersionId: string; keyword?: string; offset?: number; size?: number },
): Promise<PixaiMarketSearch> {
  const query = new URLSearchParams({ modelVersionId: params.modelVersionId })
  if (params.keyword?.trim()) {
    query.set('keyword', params.keyword.trim())
  }
  if (params.offset && params.offset > 0) {
    query.set('offset', String(params.offset))
  }
  if (params.size && params.size > 0) {
    query.set('size', String(params.size))
  }
  let response: Response
  try {
    response = await fetch(javaApiUrl(`/api/admin/pixai/loras/search?${query.toString()}`), {
      headers: authHeaders(token),
    })
  } catch {
    throw new Error('連不到生圖服務。雲端後端可能正在喚醒，請稍候再試。')
  }
  const payload = await readPayload<PixaiMarketSearch>(response)
  if (!response.ok || !payload?.success || !payload.data) {
    throw new Error(failMessage(response, payload, '無法搜尋 LoRA'))
  }
  return {
    items: Array.isArray(payload.data.items)
      ? payload.data.items.map(readMarketItem).filter((item): item is PixaiMarketItem => item !== null)
      : [],
    hasMore: Boolean(payload.data.hasMore),
  }
}

export async function getPixaiModelVersion(token: string, versionId: string): Promise<PixaiModelVersion> {
  let response: Response
  try {
    response = await fetch(javaApiUrl(`/api/admin/pixai/model-versions/${encodeURIComponent(versionId)}`), {
      headers: authHeaders(token),
    })
  } catch {
    throw new Error('連不到生圖服務。雲端後端可能正在喚醒，請稍候再試。')
  }
  const payload = await readPayload<PixaiModelVersion>(response)
  if (!response.ok || !payload?.success || !payload.data?.id) {
    throw new Error(failMessage(response, payload, '無法載入模型封面'))
  }
  return {
    id: payload.data.id,
    modelTitle: typeof payload.data.modelTitle === 'string' ? payload.data.modelTitle : null,
    thumbnailUrl: typeof payload.data.thumbnailUrl === 'string' && payload.data.thumbnailUrl
      ? payload.data.thumbnailUrl
      : null,
    previewUrl: typeof payload.data.previewUrl === 'string' && payload.data.previewUrl
      ? payload.data.previewUrl
      : null,
  }
}

function readFavoriteLora(value: unknown): PixaiFavoriteLora | null {
  if (!value || typeof value !== 'object') {
    return null
  }
  const item = value as Partial<PixaiFavoriteLora>
  if (typeof item.modelVersionId !== 'string' || !item.modelVersionId || typeof item.title !== 'string') {
    return null
  }
  const weight = Number(item.defaultWeight)
  return {
    modelVersionId: item.modelVersionId,
    title: item.title,
    thumbnailUrl: typeof item.thumbnailUrl === 'string' && item.thumbnailUrl ? item.thumbnailUrl : null,
    loraBaseModelType: typeof item.loraBaseModelType === 'string' ? item.loraBaseModelType : null,
    triggerWords: typeof item.triggerWords === 'string' && item.triggerWords.trim() ? item.triggerWords : null,
    defaultWeight: Number.isFinite(weight) ? Math.min(1, Math.max(0, weight)) : 0.7,
    agentEnabled: Boolean(item.agentEnabled),
    note: typeof item.note === 'string' && item.note.trim() ? item.note : null,
    createdAt: typeof item.createdAt === 'string' ? item.createdAt : null,
  }
}

export async function listPixaiFavoriteLoras(token: string): Promise<PixaiFavoriteLora[]> {
  let response: Response
  try {
    response = await fetch(javaApiUrl('/api/admin/pixai/favorite-loras'), {
      headers: authHeaders(token),
    })
  } catch {
    throw new Error('連不到生圖服務。雲端後端可能正在喚醒，請稍候再試。')
  }
  const payload = await readPayload<{ items?: unknown[] }>(response)
  if (!response.ok || !payload?.success || !payload.data) {
    throw new Error(failMessage(response, payload, '無法載入收藏 LoRA'))
  }
  return Array.isArray(payload.data.items)
    ? payload.data.items.map(readFavoriteLora).filter((item): item is PixaiFavoriteLora => item !== null)
    : []
}

export async function importPixaiFavoriteLoras(
  token: string,
  input: string,
  note?: string,
): Promise<PixaiFavoriteLoraImport> {
  let response: Response
  try {
    response = await fetch(javaApiUrl('/api/admin/pixai/favorite-loras'), {
      method: 'POST',
      headers: authHeaders(token, true),
      body: JSON.stringify({ input, note: note?.trim() || undefined }),
    })
  } catch {
    throw new Error('連不到生圖服務。雲端後端可能正在喚醒，請稍候再試。')
  }
  const payload = await readPayload<{ items?: unknown[]; failed?: unknown[] }>(response)
  if (!response.ok || !payload?.success || !payload.data) {
    throw new Error(failMessage(response, payload, '無法收藏 LoRA'))
  }
  const failed = Array.isArray(payload.data.failed)
    ? payload.data.failed.flatMap((entry) => {
        if (!entry || typeof entry !== 'object') {
          return []
        }
        const item = entry as { input?: unknown; message?: unknown }
        if (typeof item.input !== 'string' || typeof item.message !== 'string') {
          return []
        }
        return [{ input: item.input, message: item.message }]
      })
    : []
  return {
    items: Array.isArray(payload.data.items)
      ? payload.data.items.map(readFavoriteLora).filter((item): item is PixaiFavoriteLora => item !== null)
      : [],
    failed,
  }
}

export async function updatePixaiFavoriteLora(
  token: string,
  modelVersionId: string,
  patch: { defaultWeight?: number; agentEnabled?: boolean; note?: string },
): Promise<PixaiFavoriteLora> {
  let response: Response
  try {
    response = await fetch(
      javaApiUrl(`/api/admin/pixai/favorite-loras/${encodeURIComponent(modelVersionId)}`),
      {
        method: 'PATCH',
        headers: authHeaders(token, true),
        body: JSON.stringify(patch),
      },
    )
  } catch {
    throw new Error('連不到生圖服務。雲端後端可能正在喚醒，請稍候再試。')
  }
  const payload = await readPayload<unknown>(response)
  const parsed = payload?.data ? readFavoriteLora(payload.data) : null
  if (!response.ok || !payload?.success || !parsed) {
    throw new Error(failMessage(response, payload, '無法更新收藏 LoRA 設定'))
  }
  return parsed
}

export async function deletePixaiFavoriteLora(token: string, modelVersionId: string): Promise<void> {
  let response: Response
  try {
    response = await fetch(
      javaApiUrl(`/api/admin/pixai/favorite-loras/${encodeURIComponent(modelVersionId)}`),
      {
        method: 'DELETE',
        headers: authHeaders(token),
      },
    )
  } catch {
    throw new Error('連不到生圖服務。雲端後端可能正在喚醒，請稍候再試。')
  }
  const payload = await readPayload<unknown>(response)
  if (!response.ok || !payload?.success) {
    throw new Error(failMessage(response, payload, '無法取消收藏'))
  }
}

export async function getPixaiSizeConfig(token: string, versionId: string): Promise<PixaiSizeConfig> {
  let response: Response
  try {
    response = await fetch(javaApiUrl(`/api/admin/pixai/model-versions/${encodeURIComponent(versionId)}/size-config`), {
      headers: authHeaders(token),
    })
  } catch {
    throw new Error('連不到生圖服務。雲端後端可能正在喚醒，請稍候再試。')
  }
  const payload = await readPayload<PixaiSizeConfig>(response)
  if (!response.ok || !payload?.success || !payload.data) {
    throw new Error(failMessage(response, payload, '無法載入尺寸範圍'))
  }
  return {
    ranges: Array.isArray(payload.data.ranges)
      ? payload.data.ranges.map((range) => ({
          name: typeof range.name === 'string' ? range.name : null,
          minWidth: Number(range.minWidth) || 0,
          maxWidth: Number(range.maxWidth) || 0,
          minHeight: Number(range.minHeight) || 0,
          maxHeight: Number(range.maxHeight) || 0,
          step: Number(range.step) || 0,
          accessStatus: typeof range.accessStatus === 'string' ? range.accessStatus : null,
          requiredMembershipTier: Number(range.requiredMembershipTier) || 0,
          presets: Array.isArray(range.presets)
            ? range.presets
                .filter((preset) => Number(preset.width) > 0 && Number(preset.height) > 0)
                .map((preset) => ({
                  id: typeof preset.id === 'string' ? preset.id : null,
                  width: Number(preset.width),
                  height: Number(preset.height),
                  ratioLabel: typeof preset.ratioLabel === 'string' ? preset.ratioLabel : null,
                  accessStatus: typeof preset.accessStatus === 'string' ? preset.accessStatus : null,
                  requiredMembershipTier: Number(preset.requiredMembershipTier) || 0,
                }))
            : [],
        }))
      : [],
  }
}

export async function createPixaiTask(token: string, body: PixaiCreateBody): Promise<PixaiCreateTask> {
  let response: Response
  try {
    response = await fetch(javaApiUrl('/api/admin/pixai/tasks'), {
      method: 'POST',
      headers: authHeaders(token, true),
      body: JSON.stringify(body),
    })
  } catch {
    throw new Error('連不到生圖服務。雲端後端可能正在喚醒，請稍候再試。')
  }
  const payload = await readPayload<PixaiCreateTask>(response)
  if (!response.ok || !payload?.success || !payload.data?.id) {
    throw new Error(failMessage(response, payload, '無法建立生圖任務'))
  }
  return {
    id: payload.data.id,
    status: payload.data.status,
    paidQuota: readQuota(payload.data.paidQuota),
  }
}

export async function getPixaiTask(token: string, taskId: string): Promise<PixaiTaskStatus> {
  let response: Response
  try {
    response = await fetch(javaApiUrl(`/api/admin/pixai/tasks/${encodeURIComponent(taskId)}`), {
      headers: authHeaders(token),
    })
  } catch {
    throw new Error('連不到生圖服務。雲端後端可能正在喚醒，請稍候再試。')
  }
  const payload = await readPayload<PixaiTaskStatus>(response)
  if (!response.ok || !payload?.success || !payload.data?.id) {
    throw new Error(failMessage(response, payload, '無法查詢生圖狀態'))
  }
  return {
    id: payload.data.id,
    status: payload.data.status,
    mediaUrls: Array.isArray(payload.data.mediaUrls) ? payload.data.mediaUrls.filter(Boolean) : [],
    seed: payload.data.seed ?? null,
    paidQuota: readQuota(payload.data.paidQuota),
  }
}

export async function fetchPixaiImage(token: string, taskId: string, index: number): Promise<Blob> {
  let response: Response
  try {
    response = await fetch(
      javaApiUrl(`/api/admin/pixai/tasks/${encodeURIComponent(taskId)}/images/${index}`),
      { headers: authHeaders(token) },
    )
  } catch {
    throw new Error('連不到生圖服務。雲端後端可能正在喚醒，請稍候再試。')
  }
  if (!response.ok) {
    const payload = await readPayload<unknown>(response)
    throw new Error(failMessage(response, payload, '無法下載圖片'))
  }
  return await response.blob()
}

export async function fetchSavedArtworkPng(token: string, artworkId: number): Promise<Blob> {
  let response: Response
  try {
    response = await fetch(
      javaApiUrl(`/api/artworks/${artworkId}/download`),
      { headers: authHeaders(token) },
    )
  } catch {
    throw new Error('連不到後端服務，無法下載已保存的圖片。')
  }
  if (!response.ok) {
    const payload = await readPayload<unknown>(response)
    throw new Error(failMessage(response, payload, '無法下載已保存的 PNG'))
  }
  return await response.blob()
}

export async function savePixaiTaskToHistory(
  token: string,
  taskId: string,
  body: {
    prompt?: string
    negativePrompt?: string
    modelVersionId?: string
    seed?: string | null
    paidQuota?: number | null
    aspectRatio?: string
    size?: string
    useCustomSize?: boolean
    customWidth?: number
    customHeight?: number
    mode?: string
    batchSize?: number
    styleKey?: string
    promptHelper?: PixaiPromptHelperMode
    loras?: PixaiHistoryLora[]
  },
): Promise<PixaiHistoryBatch> {
  const response = await fetch(javaApiUrl(`/api/admin/pixai/tasks/${encodeURIComponent(taskId)}/save`), {
    method: 'POST',
    headers: authHeaders(token, true),
    body: JSON.stringify(body),
  })
  const payload = await readPayload<PixaiHistoryBatch>(response)
  if (!response.ok || !payload?.success || !payload.data) {
    throw new Error(failMessage(response, payload, '自動保存生圖紀錄失敗'))
  }
  return payload.data
}

export async function listPixaiHistory(token: string, limit = 25): Promise<PixaiHistoryBatch[]> {
  const response = await fetch(javaApiUrl(`/api/admin/pixai/history?limit=${limit}`), {
    headers: authHeaders(token),
  })
  const payload = await readPayload<{ items?: PixaiHistoryBatch[] }>(response)
  if (!response.ok || !payload?.success || !payload.data) {
    throw new Error(failMessage(response, payload, '無法載入歷史紀錄'))
  }
  return Array.isArray(payload.data.items) ? payload.data.items : []
}

export type PixaiPublishBody = {
  title?: string
  description?: string
  tags?: string[]
  isPublic?: boolean
}

export async function publishPixaiHistoryArtwork(
  token: string,
  artworkId: number,
  body?: PixaiPublishBody,
): Promise<PixaiHistoryImage> {
  const response = await fetch(javaApiUrl(`/api/admin/pixai/history/${artworkId}/publish`), {
    method: 'POST',
    headers: authHeaders(token, Boolean(body)),
    body: body ? JSON.stringify(body) : undefined,
  })
  const payload = await readPayload<PixaiHistoryImage>(response)
  if (!response.ok || !payload?.success || !payload.data) {
    throw new Error(failMessage(response, payload, '存入畫廊失敗'))
  }
  return payload.data
}

export async function blobToPng(blob: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(blob)
  const canvas = document.createElement('canvas')
  canvas.width = bitmap.width
  canvas.height = bitmap.height
  const context = canvas.getContext('2d')
  if (!context) {
    bitmap.close()
    throw new Error('無法轉成 PNG')
  }
  context.drawImage(bitmap, 0, 0)
  bitmap.close()
  const png = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, 'image/png')
  })
  if (!png) {
    throw new Error('無法轉成 PNG')
  }
  return png
}

export function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}
