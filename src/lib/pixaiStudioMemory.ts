const BASKET_KEY = 'genart.pixai.promptBasket'
const STUDIO_KEY = 'genart.pixai.studio'

export type RememberedLora = {
  modelId: string
  versionId: string
  title: string
  triggerWords: string | null
  thumbnailUrl: string | null
  previewUrl: string | null
  loraBaseModelType: string | null
  loraBaseModelTypes: string[]
  weight: number
}

export type PixaiStudioMemory = {
  modelVersionId: string
  prompt: string
  negativePrompt: string
  aspectRatio: string
  size: string
  useCustomSize: boolean
  customWidth: number
  customHeight: number
  mode: string
  batchSize: 1 | 4
  styleKey: string
  promptHelper: 'disable' | 'low' | 'medium' | 'enable'
  seedText: string
  lockSeed: boolean
  loras: RememberedLora[]
}

export function readBasketPrompt(): string {
  try {
    return localStorage.getItem(BASKET_KEY)?.trim() ?? ''
  } catch {
    return ''
  }
}

export function writeBasketPrompt(text: string) {
  try {
    const value = text.trim()
    if (value) {
      localStorage.setItem(BASKET_KEY, value)
    } else {
      localStorage.removeItem(BASKET_KEY)
    }
  } catch {
    // 瀏覽器關掉儲存時，帶入按鈕會顯示籃子是空的。
  }
}

export function readStudioMemory(): PixaiStudioMemory | null {
  try {
    const raw = localStorage.getItem(STUDIO_KEY)
    if (!raw) {
      return null
    }
    const parsed = JSON.parse(raw) as Partial<PixaiStudioMemory>
    if (!parsed || typeof parsed !== 'object') {
      return null
    }
    return {
      modelVersionId: typeof parsed.modelVersionId === 'string' ? parsed.modelVersionId : '',
      prompt: typeof parsed.prompt === 'string' ? parsed.prompt : '',
      negativePrompt: typeof parsed.negativePrompt === 'string' ? parsed.negativePrompt : '',
      aspectRatio: typeof parsed.aspectRatio === 'string' ? parsed.aspectRatio : '3:5',
      size: typeof parsed.size === 'string' ? parsed.size : '1k',
      useCustomSize: Boolean(parsed.useCustomSize),
      customWidth: typeof parsed.customWidth === 'number' && parsed.customWidth > 0 ? parsed.customWidth : 768,
      customHeight: typeof parsed.customHeight === 'number' && parsed.customHeight > 0 ? parsed.customHeight : 1280,
      mode: typeof parsed.mode === 'string' ? parsed.mode : '',
      batchSize: parsed.batchSize === 4 ? 4 : 1,
      styleKey: typeof parsed.styleKey === 'string' ? parsed.styleKey : '',
      promptHelper:
        parsed.promptHelper === 'disable'
        || parsed.promptHelper === 'low'
        || parsed.promptHelper === 'medium'
        || parsed.promptHelper === 'enable'
          ? parsed.promptHelper
          : 'low',
      seedText: typeof parsed.seedText === 'string' ? parsed.seedText : '',
      lockSeed: Boolean(parsed.lockSeed),
      loras: Array.isArray(parsed.loras) ? parsed.loras.filter(isLora).map(normalizeLora) : [],
    }
  } catch {
    return null
  }
}

export function writeStudioMemory(value: PixaiStudioMemory) {
  try {
    localStorage.setItem(STUDIO_KEY, JSON.stringify(value))
  } catch {
    // 記不住時，下次進來用預設參數。
  }
}

function isLora(value: unknown): value is Partial<RememberedLora> & { versionId: string; title: string } {
  if (!value || typeof value !== 'object') {
    return false
  }
  const item = value as Partial<RememberedLora>
  return typeof item.versionId === 'string' && item.versionId.length > 0 && typeof item.title === 'string'
}

function normalizeLora(item: Partial<RememberedLora> & { versionId: string; title: string }): RememberedLora {
  return {
    modelId: typeof item.modelId === 'string' && item.modelId ? item.modelId : item.versionId,
    versionId: item.versionId,
    title: item.title,
    triggerWords: typeof item.triggerWords === 'string' ? item.triggerWords : null,
    thumbnailUrl: typeof item.thumbnailUrl === 'string' ? item.thumbnailUrl : null,
    previewUrl: typeof item.previewUrl === 'string' ? item.previewUrl : null,
    loraBaseModelType: typeof item.loraBaseModelType === 'string' ? item.loraBaseModelType : null,
    loraBaseModelTypes: Array.isArray(item.loraBaseModelTypes)
      ? item.loraBaseModelTypes.filter((entry): entry is string => typeof entry === 'string' && entry.length > 0)
      : [],
    weight: typeof item.weight === 'number' ? item.weight : 0.7,
  }
}
