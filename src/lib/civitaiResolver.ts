export type ParsedModelEntry = {
  id: string
  rawItem: string
  rawPath: string
  cleanName: string
  weight: string | null
  hash: string | null
  modelType: 'Checkpoint' | 'LORA' | null
  source?: 'civitai' | 'pixai'
  pixaiInfo?: ResolvedCivitaiModel | null
}

export type ResolvedCivitaiModel = {
  matched: boolean
  matchType: 'hash' | 'query' | 'none'
  url: string
  modelId: number | null
  modelVersionId: number | null
  modelName: string | null
  versionName: string | null
  trainedWords: string[]
  previewUrl: string | null
}

type BackendResolvePayload = {
  matched: boolean
  matchType: 'hash' | 'query' | 'none'
  modelId: number | null
  modelVersionId: number | null
  modelName: string | null
  versionName: string | null
  trainedWords: string[]
  previewUrl: string | null
}

type ApiResponse<T> = {
  success: boolean
  message: string
  data: T | null
}

type StoredCacheEntry = {
  value: ResolvedCivitaiModel
  expiresAt: number
}

const CIVITAI_LINK_ORIGIN = 'https://civitai.red'
const STORAGE_KEY = 'genart.civitai.cache.v3'
const POSITIVE_TTL_MS = 24 * 60 * 60 * 1000
const NEGATIVE_TTL_MS = 15 * 60 * 1000
const MAX_STORAGE_ENTRIES = 200
const FETCH_TIMEOUT_MS = 6000

const memoryCache = new Map<string, StoredCacheEntry>()
const inFlight = new Map<string, Promise<ResolvedCivitaiModel>>()

function javaApiUrl(path: string): string {
  const base = (import.meta.env.VITE_JAVA_API_BASE ?? '').replace(/\/$/, '')
  return `${base}${path}`
}

export function normalizeModelName(raw: string): string {
  if (!raw) {
    return ''
  }
  let text = raw.trim()
  if (!text) {
    return ''
  }
  text = text.replace(/\s*\([-+]?\d+(?:\.\d+)?\)\s*$/, '').trim()
  const slash = Math.max(text.lastIndexOf('/'), text.lastIndexOf('\\'))
  if (slash >= 0) {
    text = text.slice(slash + 1)
  }
  text = text.replace(/\.(safetensors|ckpt|pt|pth|bin|gguf|onnx)$/i, '')
  return text.trim()
}

export function buildFallbackUrl(cleanName: string): string {
  return `${CIVITAI_LINK_ORIGIN}/search/models?query=${encodeURIComponent(cleanName)}`
}

export function buildModelUrl(modelId: number, modelVersionId: number): string {
  return `${CIVITAI_LINK_ORIGIN}/models/${modelId}?modelVersionId=${modelVersionId}`
}

export function isModelParameterKey(key: string): boolean {
  const low = key.trim().toLowerCase()
  if (!low || low.includes('hash') || low.includes('resolution') || low.includes('color mode')) {
    return false
  }
  return (
    low === 'model'
    || low === 'checkpoint'
    || low === 'loras'
    || low === 'lora'
    || low.includes('text encoder')
    || low.includes('unet')
    || low.includes('diffusion model')
  )
}

function extractLoraHashes(allParams: Record<string, string>): Map<string, string> {
  const map = new Map<string, string>()
  const raw = Object.entries(allParams).find(([k]) => {
    const low = k.trim().toLowerCase()
    return low === 'lora hashes' || low === 'lora_hashes' || low === 'hashes'
  })?.[1]
  if (!raw || !raw.trim()) {
    return map
  }
  const trimmed = raw.trim().replace(/^["']|["']$/g, '')
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as Record<string, unknown>
      for (const [k, v] of Object.entries(parsed)) {
        if (typeof v === 'string' && v.trim()) {
          const key = normalizeModelName(k.replace(/^lora:/i, '')).toLowerCase()
          if (key) {
            map.set(key, v.trim())
          }
        }
      }
      return map
    } catch {
      // fall through to key: value parsing
    }
  }
  for (const part of trimmed.split(',')) {
    const idx = part.lastIndexOf(':')
    if (idx <= 0) {
      continue
    }
    const name = normalizeModelName(part.slice(0, idx)).toLowerCase()
    const hash = part.slice(idx + 1).trim().replace(/[^A-Za-z0-9]/g, '')
    if (name && hash.length >= 8) {
      map.set(name, hash)
    }
  }
  return map
}

function extractModelHash(allParams: Record<string, string>): string | null {
  for (const [k, v] of Object.entries(allParams)) {
    const low = k.trim().toLowerCase()
    if (low === 'model hash' || low === 'model_hash' || low === 'autov2') {
      const cleaned = v.trim().replace(/[^A-Za-z0-9]/g, '')
      if (cleaned.length >= 8) {
        return cleaned
      }
    }
  }
  return null
}

function isPixaiSource(allParams: Record<string, string>): boolean {
  for (const [k, v] of Object.entries(allParams)) {
    const lowKey = k.trim().toLowerCase()
    if (
      lowKey === '來源工具'
      || lowKey === 'source'
      || lowKey === 'sourcetool'
      || lowKey === 'source_tool'
      || lowKey === 'pixaitaskid'
    ) {
      if (lowKey === 'pixaitaskid' && v.trim()) {
        return true
      }
      if (v.trim().toLowerCase().includes('pixai')) {
        return true
      }
    }
  }
  return false
}

function buildPixaiModelUrl(modelId: string | null, versionId: string | null, cleanName: string): string {
  if (modelId && versionId) {
    return `https://pixai.art/model/${encodeURIComponent(modelId)}-${encodeURIComponent(versionId)}`
  }
  if (modelId) {
    return `https://pixai.art/model/${encodeURIComponent(modelId)}`
  }
  if (versionId) {
    return `https://pixai.art/model/${encodeURIComponent(versionId)}`
  }
  if (/^\d{10,}$/.test(cleanName)) {
    return `https://pixai.art/model/${encodeURIComponent(cleanName)}`
  }
  return `https://pixai.art/search?q=${encodeURIComponent(cleanName)}`
}

function splitTriggerWords(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.map((v) => String(v ?? '').trim()).filter(Boolean)
  }
  if (typeof raw === 'string' && raw.trim()) {
    return raw
      .split(/[,，\n]+/)
      .map((s) => s.trim())
      .filter(Boolean)
  }
  return []
}

function parsePixaiLoraEntries(paramKey: string, rawValue: string): ParsedModelEntry[] | null {
  const trimmed = rawValue.trim()
  if (!trimmed.startsWith('[') && !trimmed.startsWith('{')) {
    return null
  }
  try {
    const parsed = JSON.parse(trimmed) as unknown
    // Case 1: Array of HistoryLoraSnapshot objects from pixai-studio
    if (Array.isArray(parsed)) {
      const entries: ParsedModelEntry[] = []
      parsed.forEach((item, index) => {
        if (!item || typeof item !== 'object') {
          return
        }
        const rec = item as Record<string, unknown>
        const modelId = typeof rec.modelId === 'string' && rec.modelId.trim() ? rec.modelId.trim() : null
        const versionId = typeof rec.versionId === 'string' && rec.versionId.trim() ? rec.versionId.trim() : null
        const title = typeof rec.title === 'string' && rec.title.trim()
          ? rec.title.trim()
          : (typeof rec.name === 'string' && rec.name.trim() ? rec.name.trim() : null)
        const cleanName = title || versionId || modelId || ''
        if (!cleanName) {
          return
        }
        const weightNum = typeof rec.weight === 'number'
          ? rec.weight
          : (typeof rec.weight === 'string' && rec.weight.trim() ? Number(rec.weight) : null)
        const weight = weightNum !== null && Number.isFinite(weightNum) ? String(weightNum) : null
        const trainedWords = splitTriggerWords(rec.triggerWords ?? rec.trainedWords)
        const previewUrl = (typeof rec.thumbnailUrl === 'string' && rec.thumbnailUrl.trim())
          ? rec.thumbnailUrl.trim()
          : ((typeof rec.previewUrl === 'string' && rec.previewUrl.trim()) ? rec.previewUrl.trim() : null)
        const versionName = typeof rec.loraBaseModelType === 'string' && rec.loraBaseModelType.trim()
          ? rec.loraBaseModelType.trim()
          : (typeof rec.versionName === 'string' && rec.versionName.trim() ? rec.versionName.trim() : null)
        const url = buildPixaiModelUrl(modelId, versionId, cleanName)
        entries.push({
          id: `${paramKey}:pixai:${index}:${versionId || modelId || cleanName}`,
          rawItem: weight ? `${cleanName} (${weight})` : cleanName,
          rawPath: cleanName,
          cleanName,
          weight,
          hash: null,
          modelType: 'LORA',
          source: 'pixai',
          pixaiInfo: {
            matched: Boolean(modelId || versionId || trainedWords.length > 0 || previewUrl),
            matchType: 'none',
            url,
            modelId: null,
            modelVersionId: null,
            modelName: title || cleanName,
            versionName,
            trainedWords,
            previewUrl,
          },
        })
      })
      return entries
    }

    // Case 2: Map of { versionId: weight }
    if (parsed && typeof parsed === 'object') {
      const entries: ParsedModelEntry[] = []
      Object.entries(parsed as Record<string, unknown>).forEach(([k, v], index) => {
        const cleanName = k.trim()
        if (!cleanName) {
          return
        }
        const weight = (typeof v === 'number' || (typeof v === 'string' && v.trim())) ? String(v) : null
        const isNumericId = /^\d{10,}$/.test(cleanName)
        entries.push({
          id: `${paramKey}:pixai:${index}:${cleanName}`,
          rawItem: weight ? `${cleanName} (${weight})` : cleanName,
          rawPath: cleanName,
          cleanName,
          weight,
          hash: null,
          modelType: 'LORA',
          source: 'pixai',
          pixaiInfo: {
            matched: isNumericId,
            matchType: 'none',
            url: buildPixaiModelUrl(null, isNumericId ? cleanName : null, cleanName),
            modelId: null,
            modelVersionId: null,
            modelName: cleanName,
            versionName: null,
            trainedWords: [],
            previewUrl: null,
          },
        })
      })
      return entries
    }
  } catch {
    return null
  }
  return null
}

export function parseModelEntries(
  paramKey: string,
  rawValue: string,
  allParams: Record<string, string> = {},
): ParsedModelEntry[] {
  if (!rawValue || !rawValue.trim()) {
    return []
  }
  const lowKey = paramKey.trim().toLowerCase()
  const isLoraKey = lowKey.includes('lora')
  const pixai = isPixaiSource(allParams)

  if (isLoraKey) {
    const pixaiJsonEntries = parsePixaiLoraEntries(paramKey, rawValue)
    if (pixaiJsonEntries) {
      return pixaiJsonEntries
    }
  }

  const isPrimaryModel =
    lowKey === 'model'
    || lowKey === 'checkpoint'
    || lowKey.includes('unet')
    || lowKey.includes('diffusion model')
  const modelType: 'Checkpoint' | 'LORA' | null = isLoraKey
    ? 'LORA'
    : isPrimaryModel
      ? 'Checkpoint'
      : null
  const loraHashes = isLoraKey && !pixai ? extractLoraHashes(allParams) : new Map<string, string>()
  const modelHash = isPrimaryModel && !pixai ? extractModelHash(allParams) : null

  const rawParts = isLoraKey || rawValue.includes(',')
    ? rawValue.split(',').map((s) => s.trim()).filter(Boolean)
    : [rawValue.trim()]

  const entries: ParsedModelEntry[] = []
  rawParts.forEach((part, index) => {
    const weightMatch = part.match(/\s*\(([-+]?\d+(?:\.\d+)?)\)\s*$/)
    const weight = weightMatch?.[1] ?? null
    const rawPath = weightMatch ? part.slice(0, weightMatch.index).trim() : part
    const cleanName = normalizeModelName(rawPath)
    if (!cleanName) {
      return
    }
    if (pixai && isLoraKey) {
      const isNumericId = /^\d{10,}$/.test(cleanName)
      entries.push({
        id: `${paramKey}:pixai:${index}:${cleanName}`,
        rawItem: part,
        rawPath,
        cleanName,
        weight,
        hash: null,
        modelType: 'LORA',
        source: 'pixai',
        pixaiInfo: {
          matched: isNumericId,
          matchType: 'none',
          url: buildPixaiModelUrl(null, isNumericId ? cleanName : null, cleanName),
          modelId: null,
          modelVersionId: null,
          modelName: cleanName,
          versionName: null,
          trainedWords: [],
          previewUrl: null,
        },
      })
      return
    }
    const matchedHash = isLoraKey
      ? (loraHashes.get(cleanName.toLowerCase()) ?? null)
      : (rawParts.length === 1 ? modelHash : null)
    entries.push({
      id: `${paramKey}:${index}:${cleanName}`,
      rawItem: part,
      rawPath,
      cleanName,
      weight,
      hash: matchedHash,
      modelType,
      source: 'civitai',
    })
  })
  return entries
}

function readStorageMap(): Record<string, StoredCacheEntry> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) {
      return {}
    }
    const parsed = JSON.parse(raw) as Record<string, StoredCacheEntry>
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

function writeStorageEntry(key: string, entry: StoredCacheEntry) {
  try {
    const now = Date.now()
    const map = readStorageMap()
    for (const [k, v] of Object.entries(map)) {
      if (!v || v.expiresAt <= now) {
        delete map[k]
      }
    }
    const keys = Object.keys(map)
    if (keys.length >= MAX_STORAGE_ENTRIES) {
      keys.slice(0, keys.length - MAX_STORAGE_ENTRIES + 1).forEach((k) => delete map[k])
    }
    map[key] = entry
    localStorage.setItem(STORAGE_KEY, JSON.stringify(map))
  } catch {
    // ignore storage quota errors
  }
}

function getCached(cacheKey: string): ResolvedCivitaiModel | null {
  const now = Date.now()
  const mem = memoryCache.get(cacheKey)
  if (mem) {
    if (mem.expiresAt > now) {
      return mem.value
    }
    memoryCache.delete(cacheKey)
  }
  const disk = readStorageMap()[cacheKey]
  if (disk && disk.expiresAt > now && disk.value) {
    memoryCache.set(cacheKey, disk)
    return disk.value
  }
  return null
}

function setCached(cacheKey: string, value: ResolvedCivitaiModel) {
  const ttl = value.matched ? POSITIVE_TTL_MS : NEGATIVE_TTL_MS
  const entry: StoredCacheEntry = { value, expiresAt: Date.now() + ttl }
  memoryCache.set(cacheKey, entry)
  writeStorageEntry(cacheKey, entry)
}

function fallbackResult(cleanName: string): ResolvedCivitaiModel {
  return {
    matched: false,
    matchType: 'none',
    url: buildFallbackUrl(cleanName),
    modelId: null,
    modelVersionId: null,
    modelName: null,
    versionName: null,
    trainedWords: [],
    previewUrl: null,
  }
}

export async function resolveCivitaiModel(input: {
  rawName: string
  hash?: string | null
  modelType?: 'Checkpoint' | 'LORA' | null
}): Promise<ResolvedCivitaiModel> {
  const cleanName = normalizeModelName(input.rawName)
  const cleanHash = (input.hash ?? '').trim().replace(/[^A-Za-z0-9]/g, '')
  const cleanType = input.modelType ?? ''
  if (!cleanName && !cleanHash) {
    return fallbackResult(input.rawName || '')
  }

  const cacheKey = `${cleanHash ? `h:${cleanHash}` : ''}|t:${cleanType}|n:${cleanName.toLowerCase()}`
  const cached = getCached(cacheKey)
  if (cached) {
    return cached
  }

  const existing = inFlight.get(cacheKey)
  if (existing) {
    return existing
  }

  const task = (async (): Promise<ResolvedCivitaiModel> => {
    const params = new URLSearchParams()
    if (cleanName) {
      params.set('name', cleanName)
    }
    if (cleanHash) {
      params.set('hash', cleanHash)
    }
    if (cleanType) {
      params.set('type', cleanType)
    }

    const controller = new AbortController()
    const timer = window.setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)
    try {
      const response = await fetch(javaApiUrl(`/api/public/civitai/resolve?${params.toString()}`), {
        signal: controller.signal,
      })
      if (!response.ok) {
        const miss = fallbackResult(cleanName || cleanHash)
        setCached(cacheKey, miss)
        return miss
      }
      const payload = (await response.json()) as ApiResponse<BackendResolvePayload>
      const data = payload?.data
      if (data?.matched && data.modelId && data.modelVersionId) {
        const resolved: ResolvedCivitaiModel = {
          matched: true,
          matchType: data.matchType,
          url: buildModelUrl(data.modelId, data.modelVersionId),
          modelId: data.modelId,
          modelVersionId: data.modelVersionId,
          modelName: data.modelName,
          versionName: data.versionName,
          trainedWords: Array.isArray(data.trainedWords) ? data.trainedWords : [],
          previewUrl: data.previewUrl,
        }
        setCached(cacheKey, resolved)
        return resolved
      }
      const miss = fallbackResult(cleanName || cleanHash)
      setCached(cacheKey, miss)
      return miss
    } catch {
      const miss = fallbackResult(cleanName || cleanHash)
      setCached(cacheKey, miss)
      return miss
    } finally {
      window.clearTimeout(timer)
      inFlight.delete(cacheKey)
    }
  })()

  inFlight.set(cacheKey, task)
  return task
}
