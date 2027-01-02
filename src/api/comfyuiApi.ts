export const DEFAULT_COMFYUI_URL = 'http://127.0.0.1:8188'
export const GENART_RECEIVER_CLASS_TYPE = 'GenArtStudioReceiver'

export type ComfyUiConnectionMode = 'direct' | 'proxy'

type ApiResponse<T> = {
  success: boolean
  message: string
  data: T | null
}

export type ComfyUiPing = {
  connected: boolean
  baseUrl: string
  deviceName: string | null
  vramTotalMb: number | null
  vramFreeMb: number | null
  queueRunning: number
  queuePending: number
  error: string | null
}

export type ComfyUiModelCatalogItem = {
  name: string
  title: string
  group: string
  previewUrl: string | null
}

export type ComfyUiLoraCatalogItem = {
  name: string
  title: string
  group: string
  previewUrl: string | null
  triggerWords: string | null
  baseModel: string | null
}

export type ComfyUiOptions = {
  checkpoints: string[]
  unets: string[]
  clips: string[]
  clipTypes: string[]
  vaes: string[]
  loras: string[]
  samplers: string[]
  schedulers: string[]
}

export type ComfyUiQueueResponse = {
  promptId: string
  number: number | null
  nodeErrors: Record<string, unknown> | null
}

export type ComfyUiOutputImage = {
  filename: string
  subfolder: string
  type: string
  nodeId: string
}

export type ComfyUiHistoryStatus = {
  promptId: string
  status: 'queued' | 'running' | 'pending' | 'completed' | 'error'
  queueRunning: number
  queuePending: number
  images: ComfyUiOutputImage[]
  error: string | null
}

export type ComfyUiWorkflowGraph = Record<
  string,
  {
    class_type: string
    inputs: Record<string, unknown>
    _meta?: { title?: string }
  }
>

export type StandardLoraItem = {
  name: string
  strengthModel: number
  strengthClip: number
}

export type StandardWorkflowParams = {
  loaderType?: 'checkpoint' | 'unet'
  checkpoint: string
  unet?: string
  clip?: string
  clipType?: string
  vae?: string
  lora?: string
  loraStrengthModel?: number
  loraStrengthClip?: number
  loras?: StandardLoraItem[]
  positivePrompt: string
  negativePrompt: string
  width: number
  height: number
  batchSize: number
  steps: number
  cfg: number
  samplerName: string
  scheduler: string
  seed: number
  filenamePrefix?: string
}

function javaApiUrl(path: string): string {
  const base = (import.meta.env.VITE_JAVA_API_BASE ?? '').replace(/\/$/, '')
  return `${base}${path}`
}

async function sendComfy<T>(token: string, path: string, init: RequestInit = {}): Promise<T> {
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
  let payload: ApiResponse<T> | null = null
  try {
    payload = (await response.json()) as ApiResponse<T>
  } catch {
    payload = null
  }
  if (!response.ok || (payload && !payload.success)) {
    throw new Error(payload?.message || `ComfyUI 請求失敗（HTTP ${response.status}）`)
  }
  if (!payload) {
    throw new Error('後端回應格式異常')
  }
  return payload.data as T
}

function baseUrlQuery(baseUrl: string): string {
  const trimmed = baseUrl.trim()
  return trimmed ? `baseUrl=${encodeURIComponent(trimmed)}` : ''
}

function normalizeDirectBase(baseUrl: string): string {
  const trimmed = (baseUrl || DEFAULT_COMFYUI_URL).trim().replace(/\/+$/, '')
  return trimmed || DEFAULT_COMFYUI_URL
}

function directFetchError(base: string, err: unknown): string {
  const detail = err instanceof Error ? err.message : ''
  const isNetworkOrCors =
    !detail ||
    detail.includes('Failed to fetch') ||
    detail.includes('NetworkError') ||
    detail.includes('Load failed')
  if (isNetworkOrCors) {
    return `瀏覽器無法直連 ComfyUI（${base}）。請確認：1) 繪世啟動器已按下啟動且 ComfyUI 正在運行；2) 啟動參數已加入 --enable-cors-header *（或改切「後端代理」模式）。`
  }
  return `直連 ComfyUI 失敗（${base}）：${detail}`
}

async function fetchDirectJson(url: string, init?: RequestInit): Promise<Record<string, unknown>> {
  const response = await fetch(url, init)
  const text = await response.text()
  const json = text.trim() ? (JSON.parse(text) as Record<string, unknown>) : {}
  if (!response.ok) {
    const errObj = json.error as Record<string, unknown> | string | undefined
    const msg =
      typeof errObj === 'string'
        ? errObj
        : typeof errObj?.message === 'string'
          ? errObj.message
          : `ComfyUI 回傳錯誤（HTTP ${response.status}）`
    throw new Error(msg)
  }
  return json
}

function containsPromptIdInQueue(queueArray: unknown, promptId: string): boolean {
  if (!Array.isArray(queueArray)) return false
  return queueArray.some((entry) => Array.isArray(entry) && entry.length > 1 && String(entry[1]) === promptId)
}

async function fetchDirectInputList(base: string, nodeName: string, inputName: string): Promise<string[]> {
  try {
    const json = await fetchDirectJson(`${base}/object_info/${encodeURIComponent(nodeName)}`)
    const node = json[nodeName] as Record<string, unknown> | undefined
    const input = node?.input as Record<string, unknown> | undefined
    const required = input?.required as Record<string, unknown> | undefined
    const field = required?.[inputName]
    if (Array.isArray(field) && Array.isArray(field[0])) {
      return field[0].filter((item): item is string => typeof item === 'string')
    }
    return []
  } catch {
    return []
  }
}

export async function pingComfyUi(
  token: string,
  baseUrl: string,
  mode: ComfyUiConnectionMode = 'proxy',
): Promise<ComfyUiPing> {
  if (mode === 'direct') {
    const base = normalizeDirectBase(baseUrl)
    try {
      const [stats, queue] = await Promise.all([
        fetchDirectJson(`${base}/system_stats`),
        fetchDirectJson(`${base}/queue`),
      ])
      let deviceName: string | null = null
      let vramTotalMb: number | null = null
      let vramFreeMb: number | null = null
      const devices = stats.devices
      if (Array.isArray(devices) && devices.length > 0) {
        const dev = devices[0] as Record<string, unknown>
        if (typeof dev.name === 'string') deviceName = dev.name
        const total = Number(dev.vram_total ?? 0)
        const free = Number(dev.vram_free ?? 0)
        if (total > 0) vramTotalMb = Math.floor(total / (1024 * 1024))
        if (free > 0) vramFreeMb = Math.floor(free / (1024 * 1024))
      }
      const running = Array.isArray(queue.queue_running) ? queue.queue_running.length : 0
      const pending = Array.isArray(queue.queue_pending) ? queue.queue_pending.length : 0
      return {
        connected: true,
        baseUrl: base,
        deviceName,
        vramTotalMb,
        vramFreeMb,
        queueRunning: running,
        queuePending: pending,
        error: null,
      }
    } catch (err) {
      return {
        connected: false,
        baseUrl: base,
        deviceName: null,
        vramTotalMb: null,
        vramFreeMb: null,
        queueRunning: 0,
        queuePending: 0,
        error: directFetchError(base, err),
      }
    }
  }
  const qs = baseUrlQuery(baseUrl)
  return sendComfy(token, `/api/admin/comfyui/ping${qs ? `?${qs}` : ''}`)
}

function resolvePreviewBase(baseUrl: string): string {
  const base = normalizeDirectBase(baseUrl)
  if (
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') &&
    (base === 'http://127.0.0.1:8188' || base === 'http://localhost:8188')
  ) {
    return '/comfy-proxy'
  }
  return base
}

function buildFallbackModelCatalog(
  base: string,
  modelType: 'checkpoints' | 'diffusion_models',
  names: string[],
): ComfyUiModelCatalogItem[] {
  const previewBase = resolvePreviewBase(base)
  return names.map((name) => {
    const norm = name.replace(/\\/g, '/')
    const parts = norm.split('/')
    const group = parts.length > 1 ? (parts[0] || '未分類') : '未分類'
    const file = parts[parts.length - 1] || name
    const title = file.replace(/\.safetensors$/i, '')
    return {
      name,
      title,
      group,
      previewUrl: `${previewBase}/genart/models/preview?type=${encodeURIComponent(modelType)}&name=${encodeURIComponent(name)}`,
    }
  })
}

export async function fetchComfyUiModelCatalog(
  baseUrl: string,
  mode: ComfyUiConnectionMode,
  modelType: 'checkpoints' | 'diffusion_models',
  fallbackNames: string[],
): Promise<ComfyUiModelCatalogItem[]> {
  const base = normalizeDirectBase(baseUrl)
  const previewBase = resolvePreviewBase(base)
  if (mode === 'direct' || previewBase === '/comfy-proxy') {
    try {
      const json = await fetchDirectJson(`${previewBase}/genart/models?type=${encodeURIComponent(modelType)}`)
      const rawItems = Array.isArray(json.items) ? json.items : []
      return rawItems.map((raw) => {
        const rec = raw as Record<string, unknown>
        const name = String(rec.name ?? '')
        const previewPath = typeof rec.previewPath === 'string' && rec.previewPath ? rec.previewPath : null
        return {
          name,
          title: typeof rec.title === 'string' ? rec.title : name,
          group: typeof rec.group === 'string' && rec.group ? rec.group : '未分類',
          previewUrl: previewPath ? `${previewBase}${previewPath}` : null,
        }
      })
    } catch {
      return buildFallbackModelCatalog(base, modelType, fallbackNames)
    }
  }
  return buildFallbackModelCatalog(base, modelType, fallbackNames)
}

function buildFallbackLoraCatalog(base: string, names: string[]): ComfyUiLoraCatalogItem[] {
  const previewBase = resolvePreviewBase(base)
  return names.map((name) => {
    const norm = name.replace(/\\/g, '/')
    const parts = norm.split('/')
    const group = parts.length > 1 ? (parts[0] || '未分類') : '未分類'
    const file = parts[parts.length - 1] || name
    const title = file.replace(/\.safetensors$/i, '')
    return {
      name,
      title,
      group,
      previewUrl: `${previewBase}/genart/loras/preview?name=${encodeURIComponent(name)}`,
      triggerWords: null,
      baseModel: null,
    }
  })
}

function cleanTriggerWords(raw: unknown): string | null {
  if (typeof raw !== 'string' || !raw.trim()) return null
  const text = raw.trim()
  if (text.includes("'word':") || text.includes('"word":')) {
    const matches = [...text.matchAll(/['"]word['"]\s*:\s*['"]([^'"]+)['"]/g)]
      .map((m) => m[1]?.trim())
      .filter((w): w is string => Boolean(w))
    const unique = Array.from(new Set(matches)).slice(0, 5)
    return unique.length ? unique.join(', ') : null
  }
  return text
}

export async function fetchComfyUiLoraCatalog(
  baseUrl: string,
  mode: ComfyUiConnectionMode,
  fallbackNames: string[],
): Promise<ComfyUiLoraCatalogItem[]> {
  const base = normalizeDirectBase(baseUrl)
  const previewBase = resolvePreviewBase(base)
  if (mode === 'direct' || previewBase === '/comfy-proxy') {
    try {
      const json = await fetchDirectJson(`${previewBase}/genart/loras`)
      const rawItems = Array.isArray(json.items) ? json.items : []
      return rawItems.map((raw) => {
        const rec = raw as Record<string, unknown>
        const name = String(rec.name ?? '')
        const previewPath = typeof rec.previewPath === 'string' && rec.previewPath ? rec.previewPath : null
        return {
          name,
          title: typeof rec.title === 'string' ? rec.title : name,
          group: typeof rec.group === 'string' && rec.group ? rec.group : '未分類',
          previewUrl: previewPath ? `${previewBase}${previewPath}` : null,
          triggerWords: cleanTriggerWords(rec.triggerWords),
          baseModel: typeof rec.baseModel === 'string' && rec.baseModel ? rec.baseModel : null,
        }
      })
    } catch {
      return buildFallbackLoraCatalog(base, fallbackNames)
    }
  }
  return buildFallbackLoraCatalog(base, fallbackNames)
}

export async function fetchComfyUiOptions(
  token: string,
  baseUrl: string,
  mode: ComfyUiConnectionMode = 'proxy',
): Promise<ComfyUiOptions> {
  if (mode === 'direct') {
    const base = normalizeDirectBase(baseUrl)
    const [checkpoints, unets, clips, clipTypes, vaes, loras, samplers, schedulers] = await Promise.all([
      fetchDirectInputList(base, 'CheckpointLoaderSimple', 'ckpt_name'),
      fetchDirectInputList(base, 'UNETLoader', 'unet_name'),
      fetchDirectInputList(base, 'CLIPLoader', 'clip_name'),
      fetchDirectInputList(base, 'CLIPLoader', 'type'),
      fetchDirectInputList(base, 'VAELoader', 'vae_name'),
      fetchDirectInputList(base, 'LoraLoader', 'lora_name'),
      fetchDirectInputList(base, 'KSampler', 'sampler_name'),
      fetchDirectInputList(base, 'KSampler', 'scheduler'),
    ])
    return { checkpoints, unets, clips, clipTypes, vaes, loras, samplers, schedulers }
  }
  const qs = baseUrlQuery(baseUrl)
  return sendComfy(token, `/api/admin/comfyui/options${qs ? `?${qs}` : ''}`)
}

export async function queueComfyUiPrompt(
  token: string,
  baseUrl: string,
  workflow: ComfyUiWorkflowGraph,
  clientId: string,
  mode: ComfyUiConnectionMode = 'proxy',
): Promise<ComfyUiQueueResponse> {
  if (mode === 'direct') {
    const base = normalizeDirectBase(baseUrl)
    try {
      const json = await fetchDirectJson(`${base}/prompt`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: workflow, client_id: clientId }),
      })
      return {
        promptId: typeof json.prompt_id === 'string' ? json.prompt_id : '',
        number: typeof json.number === 'number' ? json.number : null,
        nodeErrors: (json.node_errors as Record<string, unknown> | null) ?? null,
      }
    } catch (err) {
      throw new Error(directFetchError(base, err))
    }
  }
  return sendComfy(token, '/api/admin/comfyui/prompt', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ baseUrl: baseUrl.trim(), workflow, clientId }),
  })
}

export async function fetchComfyUiHistory(
  token: string,
  baseUrl: string,
  promptId: string,
  mode: ComfyUiConnectionMode = 'proxy',
): Promise<ComfyUiHistoryStatus> {
  if (mode === 'direct') {
    const base = normalizeDirectBase(baseUrl)
    try {
      const [historyRoot, queue] = await Promise.all([
        fetchDirectJson(`${base}/history/${encodeURIComponent(promptId)}`),
        fetchDirectJson(`${base}/queue`),
      ])
      const running = Array.isArray(queue.queue_running) ? queue.queue_running.length : 0
      const pending = Array.isArray(queue.queue_pending) ? queue.queue_pending.length : 0
      const entry = historyRoot[promptId] as Record<string, unknown> | undefined
      if (!entry) {
        const isRunning = containsPromptIdInQueue(queue.queue_running, promptId)
        const isPending = containsPromptIdInQueue(queue.queue_pending, promptId)
        const status = isRunning ? 'running' : isPending ? 'queued' : 'pending'
        return { promptId, status, queueRunning: running, queuePending: pending, images: [], error: null }
      }
      const statusObj = entry.status as Record<string, unknown> | undefined
      const statusStr = typeof statusObj?.status_str === 'string' ? statusObj.status_str : ''
      if (statusStr === 'error') {
        return {
          promptId,
          status: 'error',
          queueRunning: running,
          queuePending: pending,
          images: [],
          error: 'ComfyUI 執行工作流時發生錯誤',
        }
      }
      const images: ComfyUiOutputImage[] = []
      const outputs = entry.outputs as Record<string, Record<string, unknown>> | undefined
      if (outputs && typeof outputs === 'object') {
        for (const [nodeId, nodeOut] of Object.entries(outputs)) {
          const imgs = nodeOut?.images
          if (Array.isArray(imgs)) {
            for (const img of imgs) {
              const rec = img as Record<string, unknown>
              if (typeof rec.filename === 'string' && rec.filename) {
                images.push({
                  filename: rec.filename,
                  subfolder: typeof rec.subfolder === 'string' ? rec.subfolder : '',
                  type: typeof rec.type === 'string' ? rec.type : 'output',
                  nodeId,
                })
              }
            }
          }
        }
      }
      return {
        promptId,
        status: 'completed',
        queueRunning: running,
        queuePending: pending,
        images,
        error: null,
      }
    } catch (err) {
      throw new Error(directFetchError(base, err))
    }
  }
  const qs = baseUrlQuery(baseUrl)
  return sendComfy(
    token,
    `/api/admin/comfyui/history/${encodeURIComponent(promptId)}${qs ? `?${qs}` : ''}`,
  )
}

export async function interruptComfyUi(
  token: string,
  baseUrl: string,
  mode: ComfyUiConnectionMode = 'proxy',
): Promise<void> {
  if (mode === 'direct') {
    const base = normalizeDirectBase(baseUrl)
    try {
      await fetch(`${base}/interrupt`, { method: 'POST' })
      return
    } catch (err) {
      throw new Error(directFetchError(base, err))
    }
  }
  const qs = baseUrlQuery(baseUrl)
  return sendComfy(token, `/api/admin/comfyui/interrupt${qs ? `?${qs}` : ''}`, {
    method: 'POST',
  })
}

export type ComfyUiOpenLocationResponse = {
  path: string
  selected: boolean
}

export async function openComfyUiOutputLocation(
  token: string,
  payload: {
    baseUrl: string
    filename?: string
    subfolder?: string
    type?: string
    artworkId?: number | null
  },
): Promise<ComfyUiOpenLocationResponse> {
  return sendComfy(token, '/api/admin/comfyui/open-location', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      baseUrl: payload.baseUrl.trim(),
      filename: payload.filename || '',
      subfolder: payload.subfolder || '',
      type: payload.type || 'output',
      artworkId: payload.artworkId ?? null,
    }),
  })
}

export async function fetchComfyUiImageBlob(
  token: string,
  baseUrl: string,
  image: ComfyUiOutputImage,
  mode: ComfyUiConnectionMode = 'proxy',
): Promise<Blob> {
  if (mode === 'direct') {
    const base = normalizeDirectBase(baseUrl)
    const params = new URLSearchParams({
      filename: image.filename,
      subfolder: image.subfolder || '',
      type: image.type || 'output',
    })
    const response = await fetch(`${base}/view?${params.toString()}`)
    if (!response.ok) {
      throw new Error(`載入生成圖片失敗（HTTP ${response.status}）`)
    }
    return response.blob()
  }
  const params = new URLSearchParams()
  if (baseUrl.trim()) {
    params.set('baseUrl', baseUrl.trim())
  }
  params.set('filename', image.filename)
  params.set('subfolder', image.subfolder || '')
  params.set('type', image.type || 'output')

  const response = await fetch(javaApiUrl(`/api/admin/comfyui/view?${params.toString()}`), {
    headers: { Authorization: `Bearer ${token}` },
  })
  if (!response.ok) {
    throw new Error(`載入生成圖片失敗（HTTP ${response.status}）`)
  }
  return response.blob()
}

export function buildStandardWorkflow(params: StandardWorkflowParams): ComfyUiWorkflowGraph {
  const useUnet = params.loaderType === 'unet' && Boolean(params.unet && params.unet.trim())
  const useExternalClip = Boolean(params.clip && params.clip.trim())
  const useExternalVae = Boolean(params.vae && params.vae.trim())

  const loraList: StandardLoraItem[] =
    params.loras && params.loras.length > 0
      ? params.loras.filter((item) => item.name.trim())
      : params.lora && params.lora.trim()
        ? [
            {
              name: params.lora.trim(),
              strengthModel: params.loraStrengthModel ?? 0.8,
              strengthClip: params.loraStrengthClip ?? 0.8,
            },
          ]
        : []

  let currentModelSource: [string, number] = ['4', 0]
  let currentClipSource: [string, number] = useExternalClip ? ['11', 0] : ['4', 1]
  const vaeSource: [string, number] = useExternalVae ? ['12', 0] : ['4', 2]

  const loraNodes: ComfyUiWorkflowGraph = {}
  loraList.forEach((item, index) => {
    const nodeId = String(100 + index)
    loraNodes[nodeId] = {
      class_type: 'LoraLoader',
      _meta: { title: `Load LoRA #${index + 1}` },
      inputs: {
        lora_name: item.name.trim(),
        strength_model: item.strengthModel,
        strength_clip: item.strengthClip,
        model: currentModelSource,
        clip: currentClipSource,
      },
    }
    currentModelSource = [nodeId, 0]
    currentClipSource = [nodeId, 1]
  })

  const workflow: ComfyUiWorkflowGraph = {
    '3': {
      class_type: 'KSampler',
      _meta: { title: 'KSampler' },
      inputs: {
        seed: params.seed,
        steps: params.steps,
        cfg: params.cfg,
        sampler_name: params.samplerName,
        scheduler: params.scheduler,
        denoise: 1,
        model: currentModelSource,
        positive: ['6', 0],
        negative: ['7', 0],
        latent_image: ['5', 0],
      },
    },
    '4': useUnet
      ? {
          class_type: 'UNETLoader',
          _meta: { title: 'Load Diffusion Model (UNET)' },
          inputs: {
            unet_name: params.unet!.trim(),
            weight_dtype: 'default',
          },
        }
      : {
          class_type: 'CheckpointLoaderSimple',
          _meta: { title: 'Load Checkpoint' },
          inputs: {
            ckpt_name: params.checkpoint,
          },
        },
    '5': {
      class_type: 'EmptyLatentImage',
      _meta: { title: 'Empty Latent Image' },
      inputs: {
        width: params.width,
        height: params.height,
        batch_size: params.batchSize,
      },
    },
    '6': {
      class_type: 'CLIPTextEncode',
      _meta: { title: 'Positive Prompt' },
      inputs: {
        text: params.positivePrompt,
        clip: currentClipSource,
      },
    },
    '7': {
      class_type: 'CLIPTextEncode',
      _meta: { title: 'Negative Prompt' },
      inputs: {
        text: params.negativePrompt,
        clip: currentClipSource,
      },
    },
    '8': {
      class_type: 'VAEDecode',
      _meta: { title: 'VAE Decode' },
      inputs: {
        samples: ['3', 0],
        vae: vaeSource,
      },
    },
    '9': {
      class_type: 'SaveImage',
      _meta: { title: 'Save Image' },
      inputs: {
        filename_prefix: params.filenamePrefix || 'GenartStudio',
        images: ['8', 0],
      },
    },
    ...loraNodes,
  }

  if (useExternalClip && params.clip) {
    workflow['11'] = {
      class_type: 'CLIPLoader',
      _meta: { title: 'Load CLIP' },
      inputs: {
        clip_name: params.clip.trim(),
        type: params.clipType?.trim() || 'stable_diffusion',
        device: 'default',
      },
    }
  }

  if (useExternalVae && params.vae) {
    workflow['12'] = {
      class_type: 'VAELoader',
      _meta: { title: 'Load VAE' },
      inputs: {
        vae_name: params.vae.trim(),
      },
    }
  }

  return workflow
}

export type EditableTextNode = {
  nodeId: string
  title: string
  field: string
  value: string
}

export type EditableSamplerNode = {
  nodeId: string
  title: string
  seedField: string | null
  seed: number | null
  steps: number | null
  cfg: number | null
}

export type EditableLatentNode = {
  nodeId: string
  title: string
  width: number | null
  height: number | null
  batchSize: number | null
}

export type EditableReceiverNode = {
  nodeId: string
  title: string
  positive: string
  negative: string
  width: number
  height: number
  batchSize: number
  seed: number
  steps: number
  cfg: number
  samplerName: string
  scheduler: string
  filenamePrefix: string
}

export function inspectWorkflowNodes(workflow: ComfyUiWorkflowGraph): {
  receiverNode: EditableReceiverNode | null
  textNodes: EditableTextNode[]
  samplerNodes: EditableSamplerNode[]
  latentNodes: EditableLatentNode[]
} {
  let receiverNode: EditableReceiverNode | null = null
  const textNodes: EditableTextNode[] = []
  const samplerNodes: EditableSamplerNode[] = []
  const latentNodes: EditableLatentNode[] = []

  for (const [nodeId, node] of Object.entries(workflow)) {
    if (!node || typeof node !== 'object' || !node.inputs) {
      continue
    }
    const classType = String(node.class_type || '')
    const title = node._meta?.title || `${classType} (#${nodeId})`
    const inputs = node.inputs

    if (classType === GENART_RECEIVER_CLASS_TYPE && !receiverNode) {
      receiverNode = {
        nodeId,
        title,
        positive: typeof inputs.positive === 'string' ? inputs.positive : '',
        negative: typeof inputs.negative === 'string' ? inputs.negative : '',
        width: typeof inputs.width === 'number' ? inputs.width : 832,
        height: typeof inputs.height === 'number' ? inputs.height : 1216,
        batchSize: typeof inputs.batch_size === 'number' ? inputs.batch_size : 1,
        seed: typeof inputs.seed === 'number' ? inputs.seed : 0,
        steps: typeof inputs.steps === 'number' ? inputs.steps : 28,
        cfg: typeof inputs.cfg === 'number' ? inputs.cfg : 5.5,
        samplerName: typeof inputs.sampler_name === 'string' ? inputs.sampler_name : 'euler_ancestral',
        scheduler: typeof inputs.scheduler === 'string' ? inputs.scheduler : 'normal',
        filenamePrefix: typeof inputs.filename_prefix === 'string' ? inputs.filename_prefix : 'GenArtStudio',
      }
      continue
    }

    if (
      classType.includes('CLIPTextEncode') ||
      classType.includes('Text') ||
      classType.includes('Prompt')
    ) {
      for (const field of ['text', 'string', 'prompt', 'positive', 'negative']) {
        if (typeof inputs[field] === 'string') {
          textNodes.push({
            nodeId,
            title: field === 'text' ? title : `${title} · ${field}`,
            field,
            value: inputs[field] as string,
          })
        }
      }
    }

    if (classType === 'KSampler' || classType === 'KSamplerAdvanced') {
      const seedField =
        typeof inputs.seed === 'number'
          ? 'seed'
          : typeof inputs.noise_seed === 'number'
            ? 'noise_seed'
            : null
      samplerNodes.push({
        nodeId,
        title,
        seedField,
        seed: seedField ? Number(inputs[seedField]) : null,
        steps: typeof inputs.steps === 'number' ? inputs.steps : null,
        cfg: typeof inputs.cfg === 'number' ? inputs.cfg : null,
      })
    }

    if (classType.includes('Empty') && classType.includes('Latent')) {
      latentNodes.push({
        nodeId,
        title,
        width: typeof inputs.width === 'number' ? inputs.width : null,
        height: typeof inputs.height === 'number' ? inputs.height : null,
        batchSize: typeof inputs.batch_size === 'number' ? inputs.batch_size : null,
      })
    }
  }

  return { receiverNode, textNodes, samplerNodes, latentNodes }
}

export type MuseGenerationEngine = 'PIXAI' | 'COMFYUI'

export type MuseEngineStatus = {
  engine: MuseGenerationEngine
  pendingComfyCount: number
  updatedAt: string | null
}

export function getMuseEngineStatus(token: string): Promise<MuseEngineStatus> {
  return sendComfy<MuseEngineStatus>(token, '/api/admin/muse-engine')
}

export function updateMuseEngine(token: string, engine: MuseGenerationEngine): Promise<MuseEngineStatus> {
  return sendComfy<MuseEngineStatus>(token, '/api/admin/muse-engine', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ engine }),
  })
}
