<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import {
  buildStandardWorkflow,
  DEFAULT_COMFYUI_URL,
  fetchComfyUiHistory,
  fetchComfyUiImageBlob,
  fetchComfyUiLoraCatalog,
  fetchComfyUiModelCatalog,
  fetchComfyUiOptions,
  getMuseEngineStatus,
  inspectWorkflowNodes,
  interruptComfyUi,
  openComfyUiOutputLocation,
  pingComfyUi,
  queueComfyUiPrompt,
  updateMuseEngine,
  type ComfyUiConnectionMode,
  type ComfyUiLoraCatalogItem,
  type ComfyUiModelCatalogItem,
  type ComfyUiOptions,
  type ComfyUiOutputImage,
  type ComfyUiPing,
  type ComfyUiWorkflowGraph,
  type EditableLatentNode,
  type EditableReceiverNode,
  type EditableSamplerNode,
  type EditableTextNode,
  type MuseEngineStatus,
  type MuseGenerationEngine,
  type StandardLoraItem,
} from '@/api/comfyuiApi'
import {
  fetchArtworkOriginalBlobUrl,
  listGallery,
  toggleArtworkVisibility,
  updateArtworkMetadata,
  uploadArtwork,
  type GalleryItem,
} from '@/api/galleryApi'
import ComfyuiLoraPicker from '@/components/comfyui/ComfyuiLoraPicker.vue'
import ComfyuiModelPicker from '@/components/comfyui/ComfyuiModelPicker.vue'
import PixaiAspectRatioStage from '@/components/pixai/PixaiAspectRatioStage.vue'
import { useAuth } from '@/composables/useAuth'
import { readBasketPrompt } from '@/lib/pixaiStudioMemory'
import { formatPixels, resolvePresetPixels, type PixaiSizeRange } from '@/lib/pixaiSizes'
import { resolveThumbnailUrl } from '@/lib/resolveThumbnailUrl'

type StudioMode = 'standard' | 'workflow'
type SettingsSection = 'model' | 'size' | 'sampling' | 'lora'

type ComfyBatchImage = {
  key: string
  previewUrl: string
  blob?: Blob
  filename: string
  subfolder?: string
  type?: string
  artworkId: number | null
  published: boolean
}

type ComfyHistoryBatch = {
  id: string
  createdAt: string
  images: ComfyBatchImage[]
  prompt: string
  negativePrompt: string
  modelLabel: string
  loaderType: 'checkpoint' | 'unet'
  checkpoint: string
  unet: string
  externalClip: string
  clipType: string
  externalVae: string
  width: number
  height: number
  batchSize: number
  steps: number
  cfg: number
  samplerName: string
  scheduler: string
  seed: number | null
  loras: StandardLoraItem[]
  saving: boolean
}

type PromptPresetItem = {
  id: string
  name: string
  text: string
  builtin?: boolean
}

const DEFAULT_POSITIVE_PREFIX = 'newest, score_9, score_8, masterpiece, best quality,'
const DEFAULT_NEGATIVE_PROMPT =
  'worst quality, low quality, score_1, score_2, score_3, artist name, blurry, artifacts, chromatic aberration, text, watermark'

const BUILTIN_PREFIX_PRESETS: PromptPresetItem[] = [
  {
    id: 'builtin-quality',
    name: '預設品質前綴',
    text: DEFAULT_POSITIVE_PREFIX,
    builtin: true,
  },
  {
    id: 'builtin-none',
    name: '無前綴',
    text: '',
    builtin: true,
  },
]

const BUILTIN_NEGATIVE_PRESETS: PromptPresetItem[] = [
  {
    id: 'builtin-default-neg',
    name: '預設負向（Anima / 通用）',
    text: DEFAULT_NEGATIVE_PROMPT,
    builtin: true,
  },
  {
    id: 'builtin-light-neg',
    name: '精簡負向',
    text: 'worst quality, low quality, blurry, watermark, text',
    builtin: true,
  },
]

const STORAGE_URL_KEY = 'genart.comfyui.baseUrl'
const STORAGE_MODE_KEY = 'genart.comfyui.connectionMode'
const STORAGE_STUDIO_MODE_KEY = 'genart.comfyui.studioMode'
const STORAGE_WORKFLOW_KEY = 'genart.comfyui.lastWorkflow'
const STORAGE_PROMPT_H_KEY = 'genart.comfyui.promptHeight'
const STORAGE_PREFIX_TEXT_KEY = 'genart.comfyui.positivePrefix'
const STORAGE_PREFIX_ON_KEY = 'genart.comfyui.positivePrefixEnabled'
const STORAGE_PREFIX_PRESETS_KEY = 'genart.comfyui.positivePrefixPresets'
const STORAGE_NEG_TEXT_KEY = 'genart.comfyui.negativePrompt'
const STORAGE_NEG_PRESETS_KEY = 'genart.comfyui.negativePresets'
const STORAGE_DEFAULT_CKPT_KEY = 'genart.comfyui.defaultCheckpoint'
const STORAGE_DEFAULT_UNET_KEY = 'genart.comfyui.defaultUnet'
const STORAGE_DEFAULT_LORAS_MAP_KEY = 'genart.comfyui.defaultLorasByModel'
const BUILTIN_DEFAULT_MODEL_KEYWORD = 'anima-base-v1.0'
const COMFY_SOURCE_TOOL = 'ComfyUI-Studio'

const COMFY_RESOLUTION_CHOICES = ['1K (832)', '1K (1024)', '1.5K', '2K']

function snap64(value: number): number {
  return Math.max(512, Math.round(value / 64) * 64)
}

function buildComfySizeRange(name: string, shortEdge: number): PixaiSizeRange {
  const ratios: [string, number, number][] = [
    ['1:1', 1, 1],
    ['2:3', 2, 3],
    ['3:2', 3, 2],
    ['3:4', 3, 4],
    ['4:3', 4, 3],
    ['3:5', 3, 5],
    ['5:3', 5, 3],
    ['9:16', 9, 16],
    ['16:9', 16, 9],
  ]
  const presets = ratios.map(([ratioLabel, rw, rh]) => {
    const isPortrait = rw < rh
    const width = isPortrait ? shortEdge : snap64((shortEdge * rw) / rh)
    const height = isPortrait ? snap64((shortEdge * rh) / rw) : shortEdge
    return {
      id: `${name}-${ratioLabel}`,
      width,
      height,
      ratioLabel,
      accessStatus: 'free',
    }
  })
  return {
    name,
    minWidth: 512,
    maxWidth: 4096,
    minHeight: 512,
    maxHeight: 4096,
    step: 64,
    accessStatus: 'free',
    presets,
  }
}

const COMFY_SIZE_RANGES: PixaiSizeRange[] = [
  buildComfySizeRange('1K (832)', 832),
  buildComfySizeRange('1K (1024)', 1024),
  buildComfySizeRange('1.5K', 1536),
  buildComfySizeRange('2K', 2048),
]

const { token } = useAuth()
const route = useRoute()

// Connection state
const baseUrl = ref(localStorage.getItem(STORAGE_URL_KEY) || DEFAULT_COMFYUI_URL)
const connectionMode = ref<ComfyUiConnectionMode>(
  localStorage.getItem(STORAGE_MODE_KEY) === 'proxy' ? 'proxy' : 'direct',
)
const pingState = ref<ComfyUiPing | null>(null)
const isPinging = ref(false)
const options = ref<ComfyUiOptions>({
  checkpoints: [],
  unets: [],
  clips: [],
  clipTypes: ['stable_diffusion', 'sdxl', 'flux', 'qwen_image', 'lumina2'],
  vaes: [],
  loras: [],
  samplers: ['euler', 'euler_ancestral', 'dpmpp_2m', 'dpmpp_2m_sde', 'dpmpp_sde'],
  schedulers: ['normal', 'karras', 'exponential', 'sgm_uniform', 'simple'],
})

// Studio mode & accordion sections
const mode = ref<StudioMode>(
  localStorage.getItem(STORAGE_STUDIO_MODE_KEY) === 'workflow' ? 'workflow' : 'standard',
)
const openSections = ref<Record<SettingsSection, boolean>>({
  model: true,
  size: true,
  sampling: false,
  lora: false,
})
const historyOpen = ref(false)

// Prompt & Dock resize
function readStoredPresets(key: string): PromptPresetItem[] {
  try {
    const raw = JSON.parse(localStorage.getItem(key) || '[]') as unknown
    if (!Array.isArray(raw)) return []
    return raw.filter(
      (item): item is PromptPresetItem =>
        Boolean(item && typeof item === 'object' && typeof (item as PromptPresetItem).id === 'string' && typeof (item as PromptPresetItem).name === 'string'),
    )
  } catch {
    return []
  }
}

const positivePrompt = ref('')
const positivePrefix = ref(localStorage.getItem(STORAGE_PREFIX_TEXT_KEY) ?? DEFAULT_POSITIVE_PREFIX)
const positivePrefixEnabled = ref(localStorage.getItem(STORAGE_PREFIX_ON_KEY) !== 'off')
const customPrefixPresets = ref<PromptPresetItem[]>(readStoredPresets(STORAGE_PREFIX_PRESETS_KEY))
const prefixManagerOpen = ref(false)
const prefixPresetNameDraft = ref('')

const negativePrompt = ref(localStorage.getItem(STORAGE_NEG_TEXT_KEY) ?? DEFAULT_NEGATIVE_PROMPT)
const customNegativePresets = ref<PromptPresetItem[]>(readStoredPresets(STORAGE_NEG_PRESETS_KEY))
const negativeManagerOpen = ref(false)
const negativePresetNameDraft = ref('')

const allPrefixPresets = computed(() => [...BUILTIN_PREFIX_PRESETS, ...customPrefixPresets.value])
const allNegativePresets = computed(() => [...BUILTIN_NEGATIVE_PRESETS, ...customNegativePresets.value])

const promptHeight = ref(readStoredPromptHeight())
const resizingPrompt = ref(false)
let resizeStartY = 0
let resizeStartH = 0

// Model / Loader fields
function readStoredDefaultLorasMap(): Record<string, StandardLoraItem[]> {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_DEFAULT_LORAS_MAP_KEY) || '{}') as unknown
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
    return raw as Record<string, StandardLoraItem[]>
  } catch {
    return {}
  }
}

const loaderType = ref<'checkpoint' | 'unet'>('checkpoint')
const checkpoint = ref('')
const unet = ref('')
const defaultCheckpoint = ref(localStorage.getItem(STORAGE_DEFAULT_CKPT_KEY) || '')
const defaultUnet = ref(localStorage.getItem(STORAGE_DEFAULT_UNET_KEY) || '')
const defaultLorasByModel = ref<Record<string, StandardLoraItem[]>>(readStoredDefaultLorasMap())
const checkpointCatalog = ref<ComfyUiModelCatalogItem[]>([])
const unetCatalog = ref<ComfyUiModelCatalogItem[]>([])
const externalClip = ref('')
const clipType = ref('stable_diffusion')
const externalVae = ref('')

// Multi-LoRA
const loraCatalog = ref<ComfyUiLoraCatalogItem[]>([])
const loadingLoraCatalog = ref(false)
const selectedLoras = ref<StandardLoraItem[]>([])

// Aspect Ratio Stage state
const aspectRatio = ref('2:3')
const sizeTier = ref('1K (832)')
const useCustomSize = ref(false)
const customWidth = ref(832)
const customHeight = ref(1216)

// Sampling & Seed
const batchSize = ref(1)
const steps = ref(28)
const cfg = ref(5.5)
const samplerName = ref('euler_ancestral')
const scheduler = ref('normal')
const seedText = ref('')
const lockSeed = ref(false)
const lastSeed = ref<number | null>(null)
const filenamePrefix = ref('GenArtStudio')

// Custom Workflow state
const rawWorkflowText = ref(localStorage.getItem(STORAGE_WORKFLOW_KEY) || '')
const workflowParseError = ref('')
const parsedWorkflow = ref<ComfyUiWorkflowGraph | null>(null)
const editableReceiverNode = ref<EditableReceiverNode | null>(null)
const editableTextNodes = ref<EditableTextNode[]>([])
const editableSamplerNodes = ref<EditableSamplerNode[]>([])
const editableLatentNodes = ref<EditableLatentNode[]>([])
const showRawJson = ref(false)

// Generation & History
const generating = ref(false)
const activePromptId = ref('')
const statusText = ref('')
const errorMessage = ref('')
const dockNotice = ref('')
const toastMessage = ref('')
const historyBatches = ref<ComfyHistoryBatch[]>([])
const selectedBatchId = ref('')
const loadingHistory = ref(false)

// Batch publish & Lightbox
const batchSelectMode = ref(false)
const batchSelectedIds = ref<number[]>([])
const downloadingAll = ref(false)
const openingLocation = ref(false)
const publishModalOpen = ref(false)
const publishTargetIds = ref<number[]>([])
const publishTitle = ref('')
const publishTags = ref<string[]>([])
const publishTagInput = ref('')
const publishPrivate = ref(false)
const publishSubmitting = ref(false)
const lightboxUrl = ref('')
const lightboxTitle = ref('')

let pollTimer: number | null = null
let toastTimer: number | null = null
const createdBlobUrls: string[] = []
const clientId = `genart-${Math.random().toString(36).slice(2, 10)}`

// Computed
const currentPixels = computed(() => {
  if (useCustomSize.value) {
    return { width: customWidth.value, height: customHeight.value }
  }
  return resolvePresetPixels(COMFY_SIZE_RANGES, aspectRatio.value, sizeTier.value) ?? { width: 832, height: 1216 }
})

const sizeSummary = computed(() => {
  const px = currentPixels.value
  return useCustomSize.value
    ? `自訂 · ${formatPixels(px.width, px.height)}`
    : `${aspectRatio.value} · ${formatPixels(px.width, px.height)}`
})

const modelSummary = computed(() => {
  if (mode.value === 'workflow') {
    if (editableReceiverNode.value) return `專用節點 #${editableReceiverNode.value.nodeId}`
    if (parsedWorkflow.value) return '自訂 Workflow 已載入'
    return '尚未匯入 JSON'
  }
  const activeName = loaderType.value === 'unet' ? unet.value : checkpoint.value
  if (!activeName) return '尚未選擇'
  const shortName = activeName.split(/[\\/]/).pop() || activeName
  return shortName.replace(/\.safetensors$/i, '')
})

const samplingSummary = computed(() => `${steps.value} 步 · CFG ${cfg.value} · ${samplerName.value}`)

const canGenerate = computed(() => {
  if (generating.value) return false
  if (connectionMode.value === 'proxy' && !token.value) return false
  if (mode.value === 'standard') {
    if (!positivePrompt.value.trim()) return false
    if (loaderType.value === 'unet') {
      return Boolean(unet.value.trim()) && Boolean(externalClip.value.trim()) && Boolean(externalVae.value.trim())
    }
    return Boolean(checkpoint.value.trim())
  }
  return Boolean(parsedWorkflow.value) && !workflowParseError.value
})

const displayedBatch = computed(
  () => historyBatches.value.find((item) => item.id === selectedBatchId.value) ?? historyBatches.value[0] ?? null,
)

const displayedIsLandscape = computed(() => {
  const b = displayedBatch.value
  return Boolean(b && b.width > b.height)
})

const displayedStripCols = computed(() => {
  const count = displayedBatch.value?.images.length ?? 1
  if (count <= 1) return 1
  if (count === 2) return 2
  return displayedIsLandscape.value ? 2 : Math.min(4, count)
})

const displayedUnpublishedIds = computed(() =>
  (displayedBatch.value?.images ?? [])
    .filter((img) => img.artworkId != null && !img.published)
    .map((img) => img.artworkId as number),
)

const displayedPublishedCount = computed(
  () => (displayedBatch.value?.images ?? []).filter((img) => img.published).length,
)

// Watchers
watch(mode, (next) => {
  localStorage.setItem(STORAGE_STUDIO_MODE_KEY, next)
})

watch(positivePrefix, (next) => {
  localStorage.setItem(STORAGE_PREFIX_TEXT_KEY, next)
})

watch(positivePrefixEnabled, (next) => {
  localStorage.setItem(STORAGE_PREFIX_ON_KEY, next ? 'on' : 'off')
})

watch(negativePrompt, (next) => {
  localStorage.setItem(STORAGE_NEG_TEXT_KEY, next)
})

function composeFullPositivePrompt(): string {
  const body = positivePrompt.value.trim()
  if (!positivePrefixEnabled.value) return body
  const prefix = positivePrefix.value.trim()
  if (!prefix) return body
  if (!body) return prefix.replace(/,\s*$/, '')
  const cleanPrefix = prefix.replace(/,\s*$/, '')
  if (body.toLowerCase().startsWith(cleanPrefix.toLowerCase())) {
    return body
  }
  return `${cleanPrefix}, ${body}`
}

function savePrefixPreset() {
  const text = positivePrefix.value.trim()
  const name = prefixPresetNameDraft.value.trim() || `前綴 #${customPrefixPresets.value.length + 1}`
  const next: PromptPresetItem = { id: `pfx-${Date.now()}`, name, text }
  customPrefixPresets.value = [next, ...customPrefixPresets.value]
  localStorage.setItem(STORAGE_PREFIX_PRESETS_KEY, JSON.stringify(customPrefixPresets.value))
  prefixPresetNameDraft.value = ''
  showToast(`已保存正向基礎前綴「${name}」`)
}

function applyPrefixPreset(item: PromptPresetItem) {
  positivePrefix.value = item.text
  positivePrefixEnabled.value = Boolean(item.text.trim())
  prefixManagerOpen.value = false
  showToast(`已套用前綴「${item.name}」`)
}

function deletePrefixPreset(id: string) {
  customPrefixPresets.value = customPrefixPresets.value.filter((item) => item.id !== id)
  localStorage.setItem(STORAGE_PREFIX_PRESETS_KEY, JSON.stringify(customPrefixPresets.value))
}

function saveNegativePreset() {
  const text = negativePrompt.value.trim()
  if (!text) return
  const name = negativePresetNameDraft.value.trim() || `負向 #${customNegativePresets.value.length + 1}`
  const next: PromptPresetItem = { id: `neg-${Date.now()}`, name, text }
  customNegativePresets.value = [next, ...customNegativePresets.value]
  localStorage.setItem(STORAGE_NEG_PRESETS_KEY, JSON.stringify(customNegativePresets.value))
  negativePresetNameDraft.value = ''
  showToast(`已保存負向預設「${name}」`)
}

function applyNegativePreset(item: PromptPresetItem) {
  negativePrompt.value = item.text
  negativeManagerOpen.value = false
  showToast(`已套用負向「${item.name}」`)
}

function deleteNegativePreset(id: string) {
  customNegativePresets.value = customNegativePresets.value.filter((item) => item.id !== id)
  localStorage.setItem(STORAGE_NEG_PRESETS_KEY, JSON.stringify(customNegativePresets.value))
}

const activeModelKey = computed(() => (loaderType.value === 'unet' ? unet.value : checkpoint.value))
const currentModelDefaultLoras = computed(() =>
  activeModelKey.value ? (defaultLorasByModel.value[activeModelKey.value] ?? []) : [],
)

function resolveDefaultModelName(candidates: string[], customDefault: string): string {
  if (!candidates.length) return ''
  if (customDefault && candidates.includes(customDefault)) {
    return customDefault
  }
  const builtin = candidates.find((name) => name.toLowerCase().includes(BUILTIN_DEFAULT_MODEL_KEYWORD))
  return builtin || candidates[0] || ''
}

function setDefaultCheckpoint(name: string) {
  defaultCheckpoint.value = name
  if (name) {
    localStorage.setItem(STORAGE_DEFAULT_CKPT_KEY, name)
    showToast(`已將「${name.split(/[\\/]/).pop()}」設為預設 Checkpoint`)
  } else {
    localStorage.removeItem(STORAGE_DEFAULT_CKPT_KEY)
    showToast('已還原內建預設（anima-base-v1.0）')
  }
}

function setDefaultUnet(name: string) {
  defaultUnet.value = name
  if (name) {
    localStorage.setItem(STORAGE_DEFAULT_UNET_KEY, name)
    showToast(`已將「${name.split(/[\\/]/).pop()}」設為預設 UNET`)
  } else {
    localStorage.removeItem(STORAGE_DEFAULT_UNET_KEY)
    showToast('已還原內建預設（anima-base-v1.0）')
  }
}

function applyDefaultLorasForModel(modelName: string, availableLoras: string[], silent = false) {
  if (!modelName) return
  const saved = defaultLorasByModel.value[modelName]
  if (!saved || !saved.length) return
  const validSet = new Set(availableLoras)
  const validLoras = saved
    .filter((item) => !availableLoras.length || validSet.has(item.name))
    .map((item) => ({ ...item }))
  selectedLoras.value = validLoras
  if (!silent && validLoras.length) {
    showToast(`已自動帶入 ${validLoras.length} 顆預設 LoRA`)
  }
}

function saveCurrentLorasAsModelDefault() {
  const key = activeModelKey.value
  if (!key) {
    showToast('請先選擇模型')
    return
  }
  const next = { ...defaultLorasByModel.value }
  if (selectedLoras.value.length === 0) {
    delete next[key]
    defaultLorasByModel.value = next
    localStorage.setItem(STORAGE_DEFAULT_LORAS_MAP_KEY, JSON.stringify(next))
    showToast('已清除此模型的預設 LoRA')
    return
  }
  next[key] = selectedLoras.value.map((item) => ({ ...item }))
  defaultLorasByModel.value = next
  localStorage.setItem(STORAGE_DEFAULT_LORAS_MAP_KEY, JSON.stringify(next))
  showToast(`已將 ${selectedLoras.value.length} 顆 LoRA 設為目前模型預設`)
}

watch(checkpoint, (next, prev) => {
  if (next) {
    autoFillSplitLoadersForModel(next)
    if (prev && next !== prev && loaderType.value === 'checkpoint') {
      applyDefaultLorasForModel(next, options.value.loras)
    }
  }
})

watch(unet, (next, prev) => {
  if (next) {
    autoFillSplitLoadersForModel(next)
    if (prev && next !== prev && loaderType.value === 'unet') {
      applyDefaultLorasForModel(next, options.value.loras)
    }
  }
})

watch(selectedBatchId, () => {
  batchSelectMode.value = false
  batchSelectedIds.value = []
})

// Helpers
function readStoredPromptHeight(): number {
  const raw = Number(localStorage.getItem(STORAGE_PROMPT_H_KEY))
  return Number.isFinite(raw) && raw >= 64 && raw <= 360 ? raw : 108
}

function showToast(msg: string) {
  toastMessage.value = msg
  if (toastTimer !== null) window.clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => {
    toastMessage.value = ''
  }, 2600)
}

function toggleSection(section: SettingsSection) {
  openSections.value[section] = !openSections.value[section]
}

function stopPolling() {
  if (pollTimer !== null) {
    window.clearTimeout(pollTimer)
    pollTimer = null
  }
}

function randomIntSeed(): number {
  return Math.floor(Math.random() * 900_000_000_000) + 1
}

function resolveRunSeed(): number {
  const trimmed = seedText.value.trim()
  if (lockSeed.value && trimmed && /^\d+$/.test(trimmed)) {
    return Number(trimmed)
  }
  const fresh = randomIntSeed()
  if (!lockSeed.value) {
    seedText.value = ''
  }
  return fresh
}

function toggleLockSeed() {
  if (!lockSeed.value && !seedText.value.trim() && lastSeed.value != null) {
    seedText.value = String(lastSeed.value)
  }
  lockSeed.value = !lockSeed.value
}

function clearSeed() {
  seedText.value = ''
  lockSeed.value = false
}

function setConnectionMode(next: ComfyUiConnectionMode) {
  if (connectionMode.value === next) return
  connectionMode.value = next
  localStorage.setItem(STORAGE_MODE_KEY, next)
  void checkConnection()
}

function autoFillSplitLoadersForModel(modelName: string) {
  const lower = modelName.toLowerCase()
  if (lower.includes('anima')) {
    if (!externalClip.value) {
      const qwenClip = options.value.clips.find((c) => c.toLowerCase().includes('qwen_3_06b'))
      if (qwenClip) {
        externalClip.value = qwenClip
        clipType.value = 'stable_diffusion'
      }
    }
    if (!externalVae.value) {
      const qwenVae = options.value.vaes.find((v) => v.toLowerCase().includes('qwen_image_vae'))
      if (qwenVae) {
        externalVae.value = qwenVae
      }
    }
  }
}

function appendTriggerWordsToPrompt(words: string) {
  const extra = words.trim()
  if (!extra) return
  const current = positivePrompt.value.trim()
  if (current.toLowerCase().includes(extra.toLowerCase())) {
    showToast('Prompt 中已包含此觸發詞')
    return
  }
  positivePrompt.value = current ? `${current}, ${extra}` : extra
  showToast('已插入 LoRA 觸發詞')
}

// Prompt dock drag resize
function startPromptResize(event: PointerEvent) {
  resizingPrompt.value = true
  resizeStartY = event.clientY
  resizeStartH = promptHeight.value
  window.addEventListener('pointermove', onPromptResizeMove)
  window.addEventListener('pointerup', stopPromptResize)
}

function onPromptResizeMove(event: PointerEvent) {
  if (!resizingPrompt.value) return
  const delta = resizeStartY - event.clientY
  promptHeight.value = Math.min(360, Math.max(64, Math.round(resizeStartH + delta)))
}

function stopPromptResize() {
  resizingPrompt.value = false
  localStorage.setItem(STORAGE_PROMPT_H_KEY, String(promptHeight.value))
  window.removeEventListener('pointermove', onPromptResizeMove)
  window.removeEventListener('pointerup', stopPromptResize)
}

function resetPromptHeight() {
  promptHeight.value = 108
  localStorage.setItem(STORAGE_PROMPT_H_KEY, '108')
}

// Connection
async function checkConnection() {
  if (connectionMode.value === 'proxy' && !token.value) return
  isPinging.value = true
  errorMessage.value = ''
  localStorage.setItem(STORAGE_URL_KEY, baseUrl.value.trim() || DEFAULT_COMFYUI_URL)
  localStorage.setItem(STORAGE_MODE_KEY, connectionMode.value)
  try {
    const res = await pingComfyUi(token.value || '', baseUrl.value, connectionMode.value)
    pingState.value = res
    if (res.connected) {
      const opts = await fetchComfyUiOptions(token.value || '', baseUrl.value, connectionMode.value)
      options.value = {
        checkpoints: opts.checkpoints,
        unets: opts.unets ?? [],
        clips: opts.clips ?? [],
        clipTypes: opts.clipTypes && opts.clipTypes.length > 0 ? opts.clipTypes : options.value.clipTypes,
        vaes: opts.vaes ?? [],
        loras: opts.loras,
        samplers: opts.samplers.length > 0 ? opts.samplers : options.value.samplers,
        schedulers: opts.schedulers.length > 0 ? opts.schedulers : options.value.schedulers,
      }
      if (!checkpoint.value || !opts.checkpoints.includes(checkpoint.value)) {
        checkpoint.value = resolveDefaultModelName(opts.checkpoints, defaultCheckpoint.value)
      }
      if (!unet.value || !(opts.unets ?? []).includes(unet.value)) {
        unet.value = resolveDefaultModelName(opts.unets ?? [], defaultUnet.value)
      }
      if (opts.checkpoints.length === 0 && (opts.unets?.length ?? 0) > 0) {
        loaderType.value = 'unet'
      }
      const activeModel = loaderType.value === 'unet' ? unet.value : checkpoint.value
      autoFillSplitLoadersForModel(activeModel)
      if (selectedLoras.value.length === 0) {
        applyDefaultLorasForModel(activeModel, opts.loras, true)
      }
      if (!options.value.samplers.includes(samplerName.value) && options.value.samplers[0]) {
        samplerName.value = options.value.samplers[0]
      }
      if (!options.value.schedulers.includes(scheduler.value) && options.value.schedulers[0]) {
        scheduler.value = options.value.schedulers[0]
      }
      loadingLoraCatalog.value = true
      try {
        const [loras, ckpts, unets] = await Promise.all([
          fetchComfyUiLoraCatalog(baseUrl.value, connectionMode.value, opts.loras),
          fetchComfyUiModelCatalog(baseUrl.value, connectionMode.value, 'checkpoints', opts.checkpoints),
          fetchComfyUiModelCatalog(baseUrl.value, connectionMode.value, 'diffusion_models', opts.unets ?? []),
        ])
        loraCatalog.value = loras
        checkpointCatalog.value = ckpts
        unetCatalog.value = unets
      } finally {
        loadingLoraCatalog.value = false
      }
    }
  } catch (err) {
    pingState.value = {
      connected: false,
      baseUrl: baseUrl.value,
      deviceName: null,
      vramTotalMb: null,
      vramFreeMb: null,
      queueRunning: 0,
      queuePending: 0,
      error: err instanceof Error ? err.message : '連線檢查失敗',
    }
  } finally {
    isPinging.value = false
  }
}

function importBasket() {
  const text = readBasketPrompt().trim()
  if (!text) {
    dockNotice.value = 'Prompt 籃是空的，請先到提示詞庫加入標籤。'
    return
  }
  positivePrompt.value = text
  if (editableReceiverNode.value) {
    editableReceiverNode.value.positive = text
  }
  dockNotice.value = '已從 Prompt 籃帶入完整提示詞。'
}

// Workflow JSON parsing
function parseRawWorkflow(text: string) {
  workflowParseError.value = ''
  const trimmed = text.trim()
  if (!trimmed) {
    parsedWorkflow.value = null
    editableReceiverNode.value = null
    editableTextNodes.value = []
    editableSamplerNodes.value = []
    editableLatentNodes.value = []
    return
  }
  try {
    const obj = JSON.parse(trimmed) as unknown
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
      throw new Error('根節點必須是 JSON 物件')
    }
    const record = obj as Record<string, unknown>
    if (Array.isArray(record.nodes) && Array.isArray(record.links)) {
      throw new Error('偵測到一般存檔格式（含 nodes/links）。請在 ComfyUI 使用「檔案 → 匯出 (API)」再匯入。')
    }
    const graph = record as ComfyUiWorkflowGraph
    const hasClassType = Object.values(graph).some(
      (node) => node && typeof node === 'object' && typeof node.class_type === 'string',
    )
    if (!hasClassType) {
      throw new Error('找不到有效的 ComfyUI API 節點（缺少 class_type）')
    }
    parsedWorkflow.value = graph
    const inspected = inspectWorkflowNodes(graph)
    editableReceiverNode.value = inspected.receiverNode
    editableTextNodes.value = inspected.textNodes
    editableSamplerNodes.value = inspected.samplerNodes
    editableLatentNodes.value = inspected.latentNodes
    if (inspected.receiverNode) {
      if (!positivePrompt.value.trim() && inspected.receiverNode.positive) {
        positivePrompt.value = inspected.receiverNode.positive
      }
      if (inspected.receiverNode.negative) {
        negativePrompt.value = inspected.receiverNode.negative
      }
      steps.value = inspected.receiverNode.steps
      cfg.value = inspected.receiverNode.cfg
      samplerName.value = inspected.receiverNode.samplerName
      scheduler.value = inspected.receiverNode.scheduler
      filenamePrefix.value = inspected.receiverNode.filenamePrefix || 'GenArtStudio'
    }
    localStorage.setItem(STORAGE_WORKFLOW_KEY, trimmed)
  } catch (err) {
    parsedWorkflow.value = null
    editableReceiverNode.value = null
    editableTextNodes.value = []
    editableSamplerNodes.value = []
    editableLatentNodes.value = []
    workflowParseError.value = err instanceof Error ? err.message : 'JSON 解析失敗'
  }
}

function syncWorkflowWithStudioParams(actualSeed: number): ComfyUiWorkflowGraph | null {
  if (!parsedWorkflow.value) return null
  const cloned = JSON.parse(JSON.stringify(parsedWorkflow.value)) as ComfyUiWorkflowGraph
  const px = currentPixels.value

  if (editableReceiverNode.value) {
    const receiver = editableReceiverNode.value
    const inputs = cloned[receiver.nodeId]?.inputs
    if (inputs) {
      inputs.positive = composeFullPositivePrompt()
      inputs.negative = negativePrompt.value.trim()
      inputs.width = px.width
      inputs.height = px.height
      inputs.batch_size = batchSize.value
      inputs.seed = actualSeed
      inputs.steps = steps.value
      inputs.cfg = cfg.value
      inputs.sampler_name = samplerName.value
      inputs.scheduler = scheduler.value
      inputs.filename_prefix = filenamePrefix.value.trim() || 'GenArtStudio'
    }
  } else {
    for (const item of editableTextNodes.value) {
      if (cloned[item.nodeId]?.inputs) {
        cloned[item.nodeId]!.inputs[item.field] = item.value
      }
    }
    for (const item of editableSamplerNodes.value) {
      const inputs = cloned[item.nodeId]?.inputs
      if (!inputs) continue
      if (item.seedField) inputs[item.seedField] = actualSeed
      if (item.steps !== null) inputs.steps = steps.value
      if (item.cfg !== null) inputs.cfg = cfg.value
    }
    for (const item of editableLatentNodes.value) {
      const inputs = cloned[item.nodeId]?.inputs
      if (!inputs) continue
      if (item.width !== null) inputs.width = px.width
      if (item.height !== null) inputs.height = px.height
      if (item.batchSize !== null) inputs.batch_size = batchSize.value
    }
  }

  parsedWorkflow.value = cloned
  rawWorkflowText.value = JSON.stringify(cloned, null, 2)
  localStorage.setItem(STORAGE_WORKFLOW_KEY, rawWorkflowText.value)
  return cloned
}

function onWorkflowFileChange(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  const reader = new FileReader()
  reader.onload = () => {
    const content = typeof reader.result === 'string' ? reader.result : ''
    rawWorkflowText.value = content
    parseRawWorkflow(content)
    if (!workflowParseError.value) {
      showToast(`已載入工作流：${file.name}`)
    }
  }
  reader.readAsText(file)
  input.value = ''
}

// Generate flow
type PendingRunMeta = {
  prompt: string
  negativePrompt: string
  modelLabel: string
  loaderType: 'checkpoint' | 'unet'
  checkpoint: string
  unet: string
  externalClip: string
  clipType: string
  externalVae: string
  width: number
  height: number
  batchSize: number
  steps: number
  cfg: number
  samplerName: string
  scheduler: string
  seed: number
  loras: StandardLoraItem[]
}

let pendingRunMeta: PendingRunMeta | null = null

async function startGenerate() {
  if (!canGenerate.value) return
  errorMessage.value = ''
  dockNotice.value = ''
  generating.value = true
  statusText.value = '正在送出工作流至 ComfyUI…'

  const actualSeed = resolveRunSeed()
  lastSeed.value = actualSeed
  const px = currentPixels.value

  const fullPositive = composeFullPositivePrompt()

  pendingRunMeta = {
    prompt: fullPositive,
    negativePrompt: negativePrompt.value.trim(),
    modelLabel: modelSummary.value,
    loaderType: loaderType.value,
    checkpoint: checkpoint.value,
    unet: unet.value,
    externalClip: externalClip.value,
    clipType: clipType.value,
    externalVae: externalVae.value,
    width: px.width,
    height: px.height,
    batchSize: batchSize.value,
    steps: steps.value,
    cfg: cfg.value,
    samplerName: samplerName.value,
    scheduler: scheduler.value,
    seed: actualSeed,
    loras: selectedLoras.value.map((item) => ({ ...item })),
  }

  const workflowToRun =
    mode.value === 'standard'
      ? buildStandardWorkflow({
          loaderType: loaderType.value,
          checkpoint: checkpoint.value,
          unet: unet.value || undefined,
          clip: externalClip.value || undefined,
          clipType: clipType.value || 'stable_diffusion',
          vae: externalVae.value || undefined,
          loras: selectedLoras.value,
          positivePrompt: fullPositive,
          negativePrompt: negativePrompt.value.trim(),
          width: px.width,
          height: px.height,
          batchSize: batchSize.value,
          steps: steps.value,
          cfg: cfg.value,
          samplerName: samplerName.value,
          scheduler: scheduler.value,
          seed: actualSeed,
          filenamePrefix: filenamePrefix.value.trim() || 'GenArtStudio',
        })
      : syncWorkflowWithStudioParams(actualSeed)

  if (!workflowToRun) {
    generating.value = false
    statusText.value = ''
    errorMessage.value = '無法建立有效的工作流'
    return
  }

  try {
    const queued = await queueComfyUiPrompt(
      token.value || '',
      baseUrl.value,
      workflowToRun,
      clientId,
      connectionMode.value,
    )
    if (!queued.promptId) {
      throw new Error('ComfyUI 未回傳 prompt_id')
    }
    activePromptId.value = queued.promptId
    statusText.value = `已排入佇列（#${queued.number ?? '-'}），等待生成中…`
    void pollPromptHistory(queued.promptId)
  } catch (err) {
    generating.value = false
    statusText.value = ''
    errorMessage.value = err instanceof Error ? err.message : '送出 ComfyUI 工作流失敗'
  }
}

async function pollPromptHistory(promptId: string) {
  stopPolling()
  if (connectionMode.value === 'proxy' && !token.value) return
  try {
    const history = await fetchComfyUiHistory(
      token.value || '',
      baseUrl.value,
      promptId,
      connectionMode.value,
    )
    if (history.status === 'running') {
      statusText.value = `ComfyUI 生成中（執行中 ${history.queueRunning} · 排隊 ${history.queuePending}）…`
      pollTimer = window.setTimeout(() => void pollPromptHistory(promptId), 1200)
      return
    }
    if (history.status === 'queued' || history.status === 'pending') {
      statusText.value = `佇列等待中（執行中 ${history.queueRunning} · 排隊 ${history.queuePending}）…`
      pollTimer = window.setTimeout(() => void pollPromptHistory(promptId), 1500)
      return
    }
    if (history.status === 'error') {
      generating.value = false
      activePromptId.value = ''
      statusText.value = ''
      errorMessage.value = history.error || 'ComfyUI 執行工作流時發生錯誤'
      return
    }

    statusText.value = `正在載入 ${history.images.length} 張原圖…`
    await handleCompletedImages(promptId, history.images)
    generating.value = false
    activePromptId.value = ''
    statusText.value = ''
  } catch (err) {
    generating.value = false
    activePromptId.value = ''
    statusText.value = ''
    errorMessage.value = err instanceof Error ? err.message : '查詢 ComfyUI 狀態失敗'
  }
}

async function handleCompletedImages(promptId: string, rawImages: ComfyUiOutputImage[]) {
  const meta = pendingRunMeta
  const images: ComfyBatchImage[] = []
  for (const img of rawImages) {
    const blob = await fetchComfyUiImageBlob(token.value || '', baseUrl.value, img, connectionMode.value)
    const blobUrl = URL.createObjectURL(blob)
    createdBlobUrls.push(blobUrl)
    images.push({
      key: `${promptId}:${img.nodeId}:${img.filename}`,
      previewUrl: blobUrl,
      blob,
      filename: img.filename || `comfyui-${Date.now()}.png`,
      subfolder: img.subfolder || '',
      type: img.type || 'output',
      artworkId: null,
      published: false,
    })
  }

  if (images.length === 0) {
    showToast('工作流已執行完成（未偵測到輸出圖片節點）')
    return
  }

  const batch: ComfyHistoryBatch = {
    id: promptId,
    createdAt: new Date().toISOString(),
    images,
    prompt: meta?.prompt ?? positivePrompt.value.trim(),
    negativePrompt: meta?.negativePrompt ?? negativePrompt.value.trim(),
    modelLabel: meta?.modelLabel ?? modelSummary.value,
    loaderType: meta?.loaderType ?? loaderType.value,
    checkpoint: meta?.checkpoint ?? checkpoint.value,
    unet: meta?.unet ?? unet.value,
    externalClip: meta?.externalClip ?? externalClip.value,
    clipType: meta?.clipType ?? clipType.value,
    externalVae: meta?.externalVae ?? externalVae.value,
    width: meta?.width ?? currentPixels.value.width,
    height: meta?.height ?? currentPixels.value.height,
    batchSize: images.length,
    steps: meta?.steps ?? steps.value,
    cfg: meta?.cfg ?? cfg.value,
    samplerName: meta?.samplerName ?? samplerName.value,
    scheduler: meta?.scheduler ?? scheduler.value,
    seed: meta?.seed ?? lastSeed.value,
    loras: meta?.loras ?? [],
    saving: Boolean(token.value),
  }

  historyBatches.value = [batch, ...historyBatches.value]
  selectedBatchId.value = batch.id
  showToast(`生成完成，共 ${images.length} 張圖片`)

  if (token.value) {
    void autoSaveBatchAsDrafts(batch)
  }
}

async function autoSaveBatchAsDrafts(batch: ComfyHistoryBatch) {
  const currentToken = token.value
  if (!currentToken) return
  const titleBase = batch.prompt
    ? batch.prompt.split(',').slice(0, 3).map((s) => s.trim()).filter(Boolean).join(', ').slice(0, 80)
    : 'ComfyUI 作品'
  for (const img of batch.images) {
    if (!img.blob) continue
    try {
      const pngFile = new File([img.blob], img.filename.endsWith('.png') ? img.filename : `${img.filename}.png`, {
        type: 'image/png',
      })
      const saved = await uploadArtwork(currentToken, pngFile, {
        title: titleBase,
        sourceTool: COMFY_SOURCE_TOOL,
        positivePrompt: batch.prompt || undefined,
        negativePrompt: batch.negativePrompt || undefined,
      })
      const first = saved[0]
      if (first) {
        img.artworkId = first.id
        img.published = first.isPublic
      }
    } catch {
      // Non-fatal: image remains downloadable in current session
    }
  }
  batch.saving = false
}

async function loadSavedDraftHistory() {
  const currentToken = token.value
  if (!currentToken) return
  loadingHistory.value = true
  try {
    const page = await listGallery(currentToken, {
      page: 1,
      size: 60,
      keyword: '',
      favoriteOnly: false,
      sort: 'createdAt,desc',
      sourceFilter: 'MY_AIGC',
    })
    const comfyItems = page.content.filter((item) => item.sourceTool === COMFY_SOURCE_TOOL)
    const grouped = groupGalleryDrafts(comfyItems)
    const existingIds = new Set(historyBatches.value.map((b) => b.id))
    const merged = [...historyBatches.value, ...grouped.filter((b) => !existingIds.has(b.id))]
    historyBatches.value = merged
    if (!selectedBatchId.value && merged[0]) {
      selectedBatchId.value = merged[0].id
    }
  } catch {
    // Non-fatal
  } finally {
    loadingHistory.value = false
  }
}

function groupGalleryDrafts(items: GalleryItem[]): ComfyHistoryBatch[] {
  const batches: ComfyHistoryBatch[] = []
  for (const item of items) {
    const minuteBucket = (item.createdAt || '').slice(0, 16)
    const groupKey = `saved-${minuteBucket}-${(item.positivePrompt || '').slice(0, 40)}`
    const existing = batches.find((b) => b.id === groupKey)
    const img: ComfyBatchImage = {
      key: `art-${item.id}`,
      previewUrl: resolveThumbnailUrl(item.thumbnailUrl || item.originalFileUrl),
      filename: item.fileName || `comfyui-${item.id}.png`,
      artworkId: item.id,
      published: item.isPublic,
    }
    if (existing && existing.images.length < 4) {
      existing.images.push(img)
      existing.batchSize = existing.images.length
    } else {
      batches.push({
        id: groupKey,
        createdAt: item.createdAt,
        images: [img],
        prompt: item.positivePrompt || '',
        negativePrompt: item.negativePrompt || '',
        modelLabel: 'ComfyUI 草稿',
        loaderType: 'checkpoint',
        checkpoint: '',
        unet: '',
        externalClip: '',
        clipType: 'stable_diffusion',
        externalVae: '',
        width: item.width || 832,
        height: item.height || 1216,
        batchSize: 1,
        steps: 28,
        cfg: 5.5,
        samplerName: 'euler_ancestral',
        scheduler: 'normal',
        seed: null,
        loras: [],
        saving: false,
      })
    }
  }
  return batches
}

async function onInterrupt() {
  if (connectionMode.value === 'proxy' && !token.value) return
  try {
    await interruptComfyUi(token.value || '', baseUrl.value, connectionMode.value)
    stopPolling()
    generating.value = false
    activePromptId.value = ''
    statusText.value = ''
    showToast('已送出中斷指令給 ComfyUI')
  } catch (err) {
    errorMessage.value = err instanceof Error ? err.message : '中斷失敗'
  }
}

// Batch actions
function selectHistory(id: string) {
  selectedBatchId.value = id
}

function reuseBatchParams(batch: ComfyHistoryBatch) {
  if (batch.prompt) positivePrompt.value = batch.prompt
  if (batch.negativePrompt) negativePrompt.value = batch.negativePrompt
  if (batch.width > 0 && batch.height > 0) {
    useCustomSize.value = true
    customWidth.value = batch.width
    customHeight.value = batch.height
  }
  if (batch.checkpoint) {
    loaderType.value = batch.loaderType
    checkpoint.value = batch.checkpoint
  }
  if (batch.unet) {
    unet.value = batch.unet
  }
  if (batch.externalClip) {
    externalClip.value = batch.externalClip
    clipType.value = batch.clipType || 'stable_diffusion'
  }
  if (batch.externalVae) {
    externalVae.value = batch.externalVae
  }
  if (batch.steps) steps.value = batch.steps
  if (batch.cfg) cfg.value = batch.cfg
  if (batch.samplerName) samplerName.value = batch.samplerName
  if (batch.scheduler) scheduler.value = batch.scheduler
  if (batch.seed != null) {
    seedText.value = String(batch.seed)
    lockSeed.value = true
  }
  if (batch.loras.length > 0) {
    selectedLoras.value = batch.loras.map((l) => ({ ...l }))
  }
  showToast('已還原該批次參數')
}

async function downloadSingleImage(img: ComfyBatchImage) {
  if (img.blob) {
    const url = URL.createObjectURL(img.blob)
    const a = document.createElement('a')
    a.href = url
    a.download = img.filename
    a.click()
    URL.revokeObjectURL(url)
    return
  }
  if (img.artworkId && token.value) {
    try {
      const url = await fetchArtworkOriginalBlobUrl(token.value, img.artworkId)
      const a = document.createElement('a')
      a.href = url
      a.download = img.filename
      a.click()
      URL.revokeObjectURL(url)
    } catch {
      showToast('下載失敗')
    }
  }
}

async function downloadAllBatch(batch: ComfyHistoryBatch) {
  if (downloadingAll.value) return
  downloadingAll.value = true
  try {
    for (const img of batch.images) {
      await downloadSingleImage(img)
    }
  } finally {
    downloadingAll.value = false
  }
}

async function openImageLocation(img: ComfyBatchImage | undefined) {
  if (!img || openingLocation.value) return
  if (!token.value) {
    showToast('請先登入管理員帳號')
    return
  }
  openingLocation.value = true
  try {
    const res = await openComfyUiOutputLocation(token.value, {
      baseUrl: baseUrl.value,
      filename: img.filename,
      subfolder: img.subfolder,
      type: img.type,
      artworkId: img.artworkId,
    })
    showToast(res.selected ? `已開啟檔案位置：${res.path}` : `已開啟輸出資料夾：${res.path}`)
  } catch (err) {
    showToast(err instanceof Error ? err.message : '無法開啟檔案位置')
  } finally {
    openingLocation.value = false
  }
}

function startBatchPublishMode() {
  const unpublished = displayedUnpublishedIds.value
  if (!unpublished.length) {
    showToast('這組圖片已全部發布到畫廊')
    return
  }
  if ((displayedBatch.value?.images.length ?? 0) === 1) {
    openPublishModal([unpublished[0]!])
    return
  }
  batchSelectMode.value = true
  batchSelectedIds.value = [unpublished[0]!]
}

function toggleBatchSelectId(artworkId: number) {
  if (batchSelectedIds.value.includes(artworkId)) {
    batchSelectedIds.value = batchSelectedIds.value.filter((id) => id !== artworkId)
  } else {
    batchSelectedIds.value = [...batchSelectedIds.value, artworkId]
  }
}

function openPublishModal(artworkIds: number[]) {
  if (!artworkIds.length) return
  publishTargetIds.value = [...artworkIds]
  const rawPrompt = displayedBatch.value?.prompt?.trim() ?? ''
  publishTitle.value = rawPrompt
    ? rawPrompt.split(',').slice(0, 3).map((s) => s.trim()).filter(Boolean).join(', ').slice(0, 80)
    : 'ComfyUI 作品'
  publishTags.value = []
  publishTagInput.value = ''
  publishPrivate.value = false
  publishModalOpen.value = true
}

function commitPublishTagInput() {
  const val = publishTagInput.value.trim()
  if (!val) return
  for (const part of val.split(/[,，]/)) {
    const cleaned = part.trim().replace(/^#+/, '').trim()
    if (cleaned && !publishTags.value.includes(cleaned)) {
      publishTags.value = [...publishTags.value, cleaned]
    }
  }
  publishTagInput.value = ''
}

async function submitPublishModal() {
  const currentToken = token.value
  if (!currentToken || publishSubmitting.value || !publishTargetIds.value.length) return
  commitPublishTagInput()
  publishSubmitting.value = true
  let okCount = 0
  try {
    for (const id of publishTargetIds.value) {
      await updateArtworkMetadata(currentToken, id, {
        title: publishTitle.value.trim() || undefined,
        tags: publishTags.value.length ? publishTags.value : undefined,
      })
      if (!publishPrivate.value) {
        await toggleArtworkVisibility(currentToken, id)
      }
      for (const batch of historyBatches.value) {
        for (const img of batch.images) {
          if (img.artworkId === id) {
            img.published = !publishPrivate.value
          }
        }
      }
      okCount++
    }
    publishModalOpen.value = false
    batchSelectMode.value = false
    batchSelectedIds.value = []
    showToast(publishPrivate.value ? `已更新 ${okCount} 件私密草稿` : `已發布 ${okCount} 件作品到畫廊`)
  } catch (err) {
    errorMessage.value = err instanceof Error ? err.message : '發布失敗'
  } finally {
    publishSubmitting.value = false
  }
}

function formatBatchDate(raw: string): string {
  const d = new Date(raw)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleString('zh-TW', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
}

const museEngine = ref<MuseEngineStatus | null>(null)
const museEngineBusy = ref(false)
const museEngineNote = ref('')

async function loadMuseEngine() {
  if (!token.value) return
  try {
    museEngine.value = await getMuseEngineStatus(token.value)
  } catch {
    // 忽略尚未部署新版後端時的暫時失敗
  }
}

async function switchMuseEngine(next: MuseGenerationEngine) {
  if (!token.value || museEngineBusy.value || museEngine.value?.engine === next) return
  museEngineBusy.value = true
  museEngineNote.value = ''
  try {
    museEngine.value = await updateMuseEngine(token.value, next)
    museEngineNote.value =
      next === 'COMFYUI'
        ? '已切換為 ComfyUI 本機領工模式（MuseAI 新送來的 Prompt 不會再扣 PixAI 點數）'
        : '已切換為 PixAI 雲端自動生成模式'
  } catch (error) {
    museEngineNote.value = error instanceof Error ? error.message : '切換引擎失敗'
  } finally {
    museEngineBusy.value = false
  }
}

onMounted(() => {
  if (route.query.from === 'basket') {
    const basket = readBasketPrompt().trim()
    if (basket) {
      positivePrompt.value = basket
      dockNotice.value = '已從 Prompt 籃帶入完整 Prompt。'
    }
  }
  if (rawWorkflowText.value.trim()) {
    parseRawWorkflow(rawWorkflowText.value)
  }
  void checkConnection()
  void loadSavedDraftHistory()
  void loadMuseEngine()
  document.documentElement.classList.add('pixai-no-scrollbar')
})

onUnmounted(() => {
  stopPolling()
  document.documentElement.classList.remove('pixai-no-scrollbar')
  if (toastTimer !== null) window.clearTimeout(toastTimer)
  window.removeEventListener('pointermove', onPromptResizeMove)
  window.removeEventListener('pointerup', stopPromptResize)
  for (const url of createdBlobUrls) {
    URL.revokeObjectURL(url)
  }
})
</script>

<template>
  <main class="studio-page">
    <!-- Slim Top Header (PixAI Style + ComfyUI Connection Controls) -->
    <header class="studio-topbar">
      <div class="topbar-left">
        <RouterLink class="topbar-back" to="/admin">← 後台</RouterLink>
        <span class="topbar-divider" aria-hidden="true" />
        <h1 class="topbar-heading">ComfyUI 工作台</h1>
        <button
          class="history-toggle-btn"
          :class="{ active: historyOpen }"
          type="button"
          :aria-expanded="historyOpen"
          @click="historyOpen = !historyOpen"
        >
          <span>歷史紀錄</span>
          <span v-if="historyBatches.length" class="count-pill">{{ historyBatches.length }}</span>
        </button>
        <span
          class="status-pill"
          :class="{ online: pingState?.connected, offline: pingState && !pingState.connected }"
        >
          <span class="status-dot" />
          <template v-if="isPinging">連線中…</template>
          <template v-else-if="pingState?.connected">
            已連線
            <template v-if="pingState.vramFreeMb && pingState.vramTotalMb">
              · VRAM {{ (pingState.vramFreeMb / 1024).toFixed(1) }}/{{ (pingState.vramTotalMb / 1024).toFixed(1) }}G
            </template>
          </template>
          <template v-else>未連線</template>
        </span>
      </div>

      <div class="topbar-right">
        <div class="conn-mode-switch" role="group" aria-label="連線模式">
          <button
            class="conn-mode-btn"
            :class="{ active: connectionMode === 'direct' }"
            type="button"
            title="瀏覽器直連本機 ComfyUI（需啟動參數 --enable-cors-header *）"
            @click="setConnectionMode('direct')"
          >
            瀏覽器直連
          </button>
          <button
            class="conn-mode-btn"
            :class="{ active: connectionMode === 'proxy' }"
            type="button"
            title="透過本機 Java 後端代理"
            @click="setConnectionMode('proxy')"
          >
            後端代理
          </button>
        </div>

        <form class="url-form" @submit.prevent="checkConnection">
          <input
            v-model="baseUrl"
            class="url-input"
            type="text"
            placeholder="http://127.0.0.1:8188"
            aria-label="ComfyUI 位址"
          >
          <button class="topbar-btn" type="submit" :disabled="isPinging">
            {{ isPinging ? '連線中…' : '連線' }}
          </button>
        </form>
        <RouterLink class="topbar-btn topbar-link" to="/analyze">圖片解析</RouterLink>
        <RouterLink class="topbar-btn topbar-link" to="/admin/pixai">PixAI 工作台</RouterLink>
      </div>
    </header>

    <div v-if="museEngine" class="muse-engine-bar">
      <div class="muse-engine-left">
        <span class="muse-engine-label">MuseAI 每日主題生圖引擎</span>
        <div class="conn-mode-switch" role="group" aria-label="MuseAI 生成引擎">
          <button
            class="conn-mode-btn"
            :class="{ active: museEngine.engine === 'PIXAI' }"
            type="button"
            :disabled="museEngineBusy"
            @click="switchMuseEngine('PIXAI')"
          >
            PixAI（雲端自動）
          </button>
          <button
            class="conn-mode-btn"
            :class="{ active: museEngine.engine === 'COMFYUI' }"
            type="button"
            :disabled="museEngineBusy"
            @click="switchMuseEngine('COMFYUI')"
          >
            ComfyUI（本機領工）
          </button>
        </div>
        <span v-if="museEngine.pendingComfyCount > 0" class="muse-queue-badge">
          待本機領工：{{ museEngine.pendingComfyCount }} 筆
        </span>
      </div>
      <span v-if="museEngineNote" class="muse-engine-note">{{ museEngineNote }}</span>
    </div>

    <p v-if="pingState && !pingState.connected && pingState.error" class="top-error" role="alert">
      {{ pingState.error }}
    </p>

    <!-- PixAI-style Three-Column Shell -->
    <form class="studio-shell" @submit.prevent="startGenerate">
      <!-- Left Collapsible History Drawer -->
      <div
        v-if="historyOpen"
        class="history-backdrop"
        aria-hidden="true"
        @click="historyOpen = false"
      />
      <aside v-show="historyOpen" class="studio-history" aria-label="歷史紀錄">
        <div class="history-head">
          <h2>歷史紀錄</h2>
          <button class="history-close" type="button" aria-label="關閉" @click="historyOpen = false">✕</button>
        </div>
        <p class="hint">點擊縮圖檢視並可一鍵還原當時參數</p>
        <p v-if="loadingHistory && !historyBatches.length" class="history-empty">載入草稿中…</p>
        <p v-else-if="!historyBatches.length" class="history-empty">尚無生成紀錄</p>
        <ul v-else class="history-list">
          <li v-for="item in historyBatches" :key="item.id">
            <button
              class="history-item"
              type="button"
              :class="{ on: displayedBatch?.id === item.id }"
              @click="selectHistory(item.id)"
            >
              <img :src="item.images[0]?.previewUrl" alt="生成縮圖">
              <span class="history-item-meta">
                <strong>{{ item.images.length }} 張</strong>
                <small>{{ item.modelLabel }}</small>
                <small>{{ formatBatchDate(item.createdAt) }}</small>
              </span>
            </button>
          </li>
        </ul>
      </aside>

      <!-- Center: Result Canvas + Bottom Resizable Prompt Dock -->
      <section class="studio-center">
        <section class="studio-canvas" aria-label="生成結果">
          <div v-if="generating" class="canvas-empty">
            <span class="canvas-spinner" aria-hidden="true" />
            <p class="canvas-status">{{ statusText || 'ComfyUI 生成中…' }}</p>
            <button class="danger-pill-btn" type="button" @click="onInterrupt">中斷生成</button>
          </div>

          <article
            v-else-if="displayedBatch"
            class="batch-card"
            :class="{ single: displayedBatch.images.length === 1 }"
          >
            <header class="batch-card-head">
              <div class="batch-head-left">
                <span class="batch-date">{{ formatBatchDate(displayedBatch.createdAt) }}</span>
                <span class="batch-dim">{{ displayedBatch.width }}×{{ displayedBatch.height }}</span>
                <span class="batch-model-pill">{{ displayedBatch.modelLabel }}</span>
              </div>
              <div class="batch-head-right">
                <span v-if="displayedBatch.seed != null" class="seed-pill">Seed {{ displayedBatch.seed }}</span>
              </div>
            </header>

            <div
              class="batch-strip"
              :class="{
                single: displayedBatch.images.length === 1,
                landscape: displayedIsLandscape,
              }"
              :style="{ '--strip-cols': displayedStripCols }"
            >
              <figure
                v-for="img in displayedBatch.images"
                :key="img.key"
                class="batch-tile"
                :class="{
                  'select-mode': batchSelectMode && img.artworkId != null && !img.published,
                  'is-selected': img.artworkId != null && batchSelectedIds.includes(img.artworkId),
                }"
              >
                <button
                  class="tile-media-btn"
                  type="button"
                  @click="
                    batchSelectMode && img.artworkId != null && !img.published
                      ? toggleBatchSelectId(img.artworkId)
                      : ((lightboxUrl = img.previewUrl), (lightboxTitle = img.filename))
                  "
                >
                  <img :src="img.previewUrl" :alt="img.filename" loading="lazy">
                </button>

                <span
                  v-if="batchSelectMode && img.artworkId != null && !img.published"
                  class="tile-check-badge"
                  :class="{ checked: batchSelectedIds.includes(img.artworkId) }"
                >
                  {{ batchSelectedIds.includes(img.artworkId) ? '✓' : '' }}
                </span>

                <div v-if="!batchSelectMode" class="tile-top-actions">
                  <button
                    class="tile-icon-btn"
                    type="button"
                    title="開啟檔案位置"
                    :disabled="openingLocation"
                    @click.stop="openImageLocation(img)"
                  >
                    📂
                  </button>
                  <button
                    class="tile-icon-btn"
                    type="button"
                    title="下載 PNG"
                    @click.stop="downloadSingleImage(img)"
                  >
                    ↓
                  </button>
                </div>

                <div
                  v-if="!batchSelectMode"
                  class="tile-bottom-bar"
                  :class="{ pinned: img.published || displayedBatch.saving }"
                >
                  <button
                    v-if="img.artworkId != null"
                    class="tile-pill-btn"
                    :class="{ published: img.published }"
                    type="button"
                    :disabled="img.published"
                    @click.stop="openPublishModal([img.artworkId])"
                  >
                    {{ img.published ? '✓ 已發布' : '發布到畫廊' }}
                  </button>
                  <span v-else-if="displayedBatch.saving" class="tile-pill-status">保存草稿中…</span>
                </div>
              </figure>
            </div>

            <footer class="batch-card-foot">
              <div v-if="batchSelectMode" class="batch-foot-actions">
                <button class="reuse-btn" type="button" @click="batchSelectMode = false; batchSelectedIds = []">取消</button>
                <span class="batch-status-text">已選 {{ batchSelectedIds.length }} 張</span>
                <button
                  class="batch-publish-confirm"
                  type="button"
                  :disabled="!batchSelectedIds.length"
                  @click="openPublishModal(batchSelectedIds)"
                >
                  發布（{{ batchSelectedIds.length }}）
                </button>
              </div>
              <div v-else class="batch-foot-actions">
                <button
                  v-if="displayedUnpublishedIds.length"
                  class="reuse-btn"
                  type="button"
                  @click="startBatchPublishMode"
                >
                  發布
                </button>
                <button class="reuse-btn" type="button" @click="reuseBatchParams(displayedBatch)">
                  重用參數
                </button>
                <button
                  class="reuse-btn"
                  type="button"
                  :disabled="downloadingAll"
                  @click="downloadAllBatch(displayedBatch)"
                >
                  {{ downloadingAll ? '下載中…' : '全部下載' }}
                </button>
                <button
                  class="reuse-btn"
                  type="button"
                  :disabled="openingLocation || !displayedBatch.images.length"
                  @click="openImageLocation(displayedBatch.images[0])"
                >
                  {{ openingLocation ? '開啟中…' : '開啟檔案位置' }}
                </button>
              </div>
              <span class="batch-status-text">
                <template v-if="displayedBatch.saving">正在保存至私密草稿…</template>
                <template v-else-if="displayedBatch.images.some((i) => i.artworkId != null)">
                  {{
                    displayedPublishedCount > 0
                      ? `已發布 ${displayedPublishedCount} / ${displayedBatch.images.length} 張`
                      : '草稿已保存 · 不會公開'
                  }}
                </template>
              </span>
            </footer>
          </article>

          <div v-else class="canvas-empty">
            <p class="canvas-placeholder-title">畫布已就緒</p>
            <p class="hint">在下方輸入 Prompt 並點擊「生成圖片」，成果會顯示在這裡並自動存為私密草稿。</p>
          </div>
        </section>

        <!-- Bottom Resizable Prompt Dock -->
        <div class="prompt-dock" aria-label="Prompt 輸入區">
          <p v-if="errorMessage" class="dock-notice error" role="alert">{{ errorMessage }}</p>
          <p v-else-if="dockNotice" class="dock-notice">{{ dockNotice }}</p>
          <div class="prompt-dock-card" :class="{ resizing: resizingPrompt }">
            <div
              class="prompt-resize-handle"
              role="separator"
              aria-orientation="horizontal"
              title="按住上下拖曳調整高度（雙擊重設）"
              @pointerdown="startPromptResize"
              @dblclick="resetPromptHeight"
            >
              <span class="prompt-resize-grip" aria-hidden="true" />
            </div>

            <div class="prompt-head">
              <div class="prompt-head-left">
                <label for="comfy-prompt-input">Prompt</label>
                <span class="prompt-counter">{{ positivePrompt.length }} 字</span>
              </div>
              <div class="prompt-head-right">
                <button class="basket-mini-btn" type="button" @click="importBasket">從 Prompt 籃帶入</button>
                <RouterLink class="basket-mini-link" to="/prompts">提示詞庫</RouterLink>
              </div>
            </div>

            <!-- Positive Base Prefix Bar -->
            <div class="prefix-row">
              <button
                class="prefix-toggle"
                :class="{ on: positivePrefixEnabled }"
                type="button"
                :title="positivePrefixEnabled ? '已啟用基礎前綴（生成時自動加在最前面）' : '已停用基礎前綴'"
                @click="positivePrefixEnabled = !positivePrefixEnabled"
              >
                {{ positivePrefixEnabled ? '✓ 基礎前綴' : '○ 基礎前綴' }}
              </button>
              <input
                v-model="positivePrefix"
                class="prefix-input"
                :class="{ muted: !positivePrefixEnabled }"
                type="text"
                placeholder="固定前綴，例如：newest, score_9, score_8, masterpiece, best quality,"
                aria-label="正向基礎前綴"
              >
              <button
                class="preset-trigger-btn"
                :class="{ active: prefixManagerOpen }"
                type="button"
                @click="prefixManagerOpen = !prefixManagerOpen; negativeManagerOpen = false"
              >
                前綴紀錄 ▾
              </button>
            </div>

            <div v-if="prefixManagerOpen" class="preset-popover">
              <div class="preset-save-row">
                <input
                  v-model="prefixPresetNameDraft"
                  class="preset-name-input"
                  type="text"
                  placeholder="替目前前綴命名（如：Anima 品質）…"
                  @keydown.enter.prevent="savePrefixPreset"
                >
                <button class="mini-outline-btn" type="button" @click="savePrefixPreset">＋ 保存目前前綴</button>
              </div>
              <div class="preset-list">
                <div v-for="item in allPrefixPresets" :key="item.id" class="preset-item">
                  <button class="preset-apply-btn" type="button" @click="applyPrefixPreset(item)">
                    <strong>{{ item.name }}</strong>
                    <small>{{ item.text || '（空白）' }}</small>
                  </button>
                  <button
                    v-if="!item.builtin"
                    class="preset-del-btn"
                    type="button"
                    aria-label="刪除前綴"
                    @click="deletePrefixPreset(item.id)"
                  >
                    ✕
                  </button>
                </div>
              </div>
            </div>

            <textarea
              id="comfy-prompt-input"
              v-model="positivePrompt"
              class="composer-textarea"
              :style="{ height: `${promptHeight}px` }"
              placeholder="描述想生成的畫面…（Ctrl + Enter 快速生成）"
              @keydown.ctrl.enter.prevent="startGenerate"
            />

            <div v-if="negativeManagerOpen" class="preset-popover">
              <div class="preset-save-row">
                <input
                  v-model="negativePresetNameDraft"
                  class="preset-name-input"
                  type="text"
                  placeholder="替目前負向命名（如：Anima 預設）…"
                  @keydown.enter.prevent="saveNegativePreset"
                >
                <button class="mini-outline-btn" type="button" @click="saveNegativePreset">＋ 保存目前負向</button>
              </div>
              <div class="preset-list">
                <div v-for="item in allNegativePresets" :key="item.id" class="preset-item">
                  <button class="preset-apply-btn" type="button" @click="applyNegativePreset(item)">
                    <strong>{{ item.name }}</strong>
                    <small>{{ item.text }}</small>
                  </button>
                  <button
                    v-if="!item.builtin"
                    class="preset-del-btn"
                    type="button"
                    aria-label="刪除負向預設"
                    @click="deleteNegativePreset(item.id)"
                  >
                    ✕
                  </button>
                </div>
              </div>
            </div>

            <div class="composer-footer">
              <div class="composer-footer-left neg-wrap">
                <input
                  v-model="negativePrompt"
                  class="negative-input"
                  type="text"
                  placeholder="負向提示詞（Negative Prompt）"
                  aria-label="負向提示詞"
                >
                <button
                  class="preset-trigger-btn"
                  :class="{ active: negativeManagerOpen }"
                  type="button"
                  @click="negativeManagerOpen = !negativeManagerOpen; prefixManagerOpen = false"
                >
                  負向紀錄 ▾
                </button>
              </div>
              <button v-if="generating" class="danger-cta-btn" type="button" @click="onInterrupt">
                中斷生成
              </button>
              <button v-else class="generate-cta-btn" type="submit" :disabled="!canGenerate">
                生成圖片
              </button>
            </div>
          </div>
        </div>
      </section>

      <!-- Right Settings Sidebar (PixAI Style Collapsible Accordions) -->
      <aside class="studio-settings" aria-label="模型與參數">
        <!-- Top Mode Switcher & Batch Size -->
        <div class="model-top-bar">
          <div class="control-group">
            <span class="control-label">工作模式</span>
            <div class="segmented" role="tablist">
              <button
                class="segmented-btn"
                :class="{ active: mode === 'standard' }"
                type="button"
                role="tab"
                @click="mode = 'standard'"
              >
                標準文生圖
              </button>
              <button
                class="segmented-btn"
                :class="{ active: mode === 'workflow' }"
                type="button"
                role="tab"
                @click="mode = 'workflow'"
              >
                自訂 Workflow
              </button>
            </div>
          </div>

          <div class="control-group">
            <span class="control-label">一次生成張數</span>
            <div class="segmented" role="group">
              <button
                v-for="n in [1, 2, 4]"
                :key="n"
                class="segmented-btn"
                :class="{ active: batchSize === n }"
                type="button"
                @click="batchSize = n"
              >
                {{ n }} 張
              </button>
            </div>
          </div>
        </div>

        <!-- Section 1: Model & CLIP/VAE (or Workflow JSON) -->
        <section class="settings-section">
          <button
            class="section-toggle"
            type="button"
            :aria-expanded="openSections.model"
            @click="toggleSection('model')"
          >
            <span>{{ mode === 'standard' ? '模型與 CLIP / VAE' : 'Workflow JSON' }}</span>
            <small>{{ modelSummary }}</small>
            <span class="caret" :class="{ open: openSections.model }" aria-hidden="true">▾</span>
          </button>

          <div v-show="openSections.model" class="section-body">
            <template v-if="mode === 'standard'">
              <div class="field-group">
                <label class="field-label">載入方式</label>
                <select v-model="loaderType" class="field-select">
                  <option value="checkpoint">Checkpoint（checkpoints）</option>
                  <option value="unet">獨立底模 UNET（diffusion_models）</option>
                </select>
              </div>

              <div v-if="loaderType === 'checkpoint'" class="field-group">
                <label class="field-label">Checkpoint 模型</label>
                <ComfyuiModelPicker
                  v-model="checkpoint"
                  :default-model="defaultCheckpoint"
                  :catalog="checkpointCatalog"
                  label="Checkpoint 模型"
                  :placeholder="options.checkpoints.length ? '請選擇 Checkpoint' : '請先連線 ComfyUI'"
                  @set-default="setDefaultCheckpoint"
                />
              </div>
              <div v-else class="field-group">
                <label class="field-label">UNET / Diffusion 模型</label>
                <ComfyuiModelPicker
                  v-model="unet"
                  :default-model="defaultUnet"
                  :catalog="unetCatalog"
                  label="UNET / Diffusion 模型"
                  :placeholder="options.unets.length ? '請選擇 UNET 模型' : '未偵測到 diffusion_models'"
                  @set-default="setDefaultUnet"
                />
              </div>

              <div class="field-group">
                <label class="field-label">外接 CLIP（Anima / Flux 必選）</label>
                <select v-model="externalClip" class="field-select">
                  <option value="">
                    {{ loaderType === 'unet' ? '請選擇 CLIP（必選）' : '使用 Checkpoint 內建 CLIP' }}
                  </option>
                  <option v-for="c in options.clips" :key="c" :value="c">{{ c }}</option>
                </select>
              </div>

              <div v-if="externalClip" class="field-group">
                <label class="field-label">CLIP 類型</label>
                <select v-model="clipType" class="field-select">
                  <option v-for="t in options.clipTypes" :key="t" :value="t">{{ t }}</option>
                </select>
              </div>

              <div class="field-group">
                <label class="field-label">外接 VAE（Anima / Flux 必選）</label>
                <select v-model="externalVae" class="field-select">
                  <option value="">
                    {{ loaderType === 'unet' ? '請選擇 VAE（必選）' : '使用 Checkpoint 內建 VAE' }}
                  </option>
                  <option v-for="v in options.vaes" :key="v" :value="v">{{ v }}</option>
                </select>
              </div>
            </template>

            <template v-else>
              <div class="workflow-bar">
                <label class="mini-outline-btn file-btn">
                  匯入 API JSON
                  <input type="file" accept=".json,application/json" @change="onWorkflowFileChange">
                </label>
                <button class="mini-outline-btn" type="button" @click="showRawJson = !showRawJson">
                  {{ showRawJson ? '隱藏 JSON' : '檢視 / 貼上 JSON' }}
                </button>
              </div>
              <p v-if="editableReceiverNode" class="receiver-pill">
                ✓ 已鎖定 GenArt 專用接收節點（#{{ editableReceiverNode.nodeId }}），下方所有面板參數會自動注入
              </p>
              <p v-else class="hint">
                在 ComfyUI 使用「檔案 → 匯出 (API)」匯入；搭配 GenArt 專用接收節點可 100% 精準帶入參數。
              </p>
              <textarea
                v-if="showRawJson || !parsedWorkflow"
                v-model="rawWorkflowText"
                class="field-textarea mono"
                rows="5"
                placeholder='貼上 ComfyUI API JSON…'
                @input="parseRawWorkflow(rawWorkflowText)"
              />
              <p v-if="workflowParseError" class="inline-error">{{ workflowParseError }}</p>
            </template>
          </div>
        </section>

        <!-- Section 2: Aspect Ratio & Size (Reuses PixaiAspectRatioStage) -->
        <section class="settings-section">
          <button
            class="section-toggle"
            type="button"
            :aria-expanded="openSections.size"
            @click="toggleSection('size')"
          >
            <span>尺寸與比例</span>
            <small>{{ sizeSummary }}</small>
            <span class="caret" :class="{ open: openSections.size }" aria-hidden="true">▾</span>
          </button>
          <div v-show="openSections.size" class="section-body">
            <div class="aspect-stage-dark">
              <PixaiAspectRatioStage
                v-model:aspect-ratio="aspectRatio"
                v-model:size="sizeTier"
                v-model:use-custom-size="useCustomSize"
                v-model:custom-width="customWidth"
                v-model:custom-height="customHeight"
                :size-ranges="COMFY_SIZE_RANGES"
                :resolution-choices="COMFY_RESOLUTION_CHOICES"
                size-config-error=""
                membership-hint=""
                compact
              />
            </div>
          </div>
        </section>

        <!-- Section 3: Sampling & Seed -->
        <section class="settings-section">
          <button
            class="section-toggle"
            type="button"
            :aria-expanded="openSections.sampling"
            @click="toggleSection('sampling')"
          >
            <span>採樣與 Seed</span>
            <small>{{ samplingSummary }}</small>
            <span class="caret" :class="{ open: openSections.sampling }" aria-hidden="true">▾</span>
          </button>
          <div v-show="openSections.sampling" class="section-body">
            <div class="field-row two-col">
              <div class="field-group">
                <label class="field-label">Steps</label>
                <input v-model.number="steps" class="field-input" type="number" min="1" max="150">
              </div>
              <div class="field-group">
                <label class="field-label">CFG Scale</label>
                <input v-model.number="cfg" class="field-input" type="number" min="0" max="30" step="0.5">
              </div>
            </div>

            <div class="field-row two-col">
              <div class="field-group">
                <label class="field-label">Sampler</label>
                <select v-model="samplerName" class="field-select">
                  <option v-for="s in options.samplers" :key="s" :value="s">{{ s }}</option>
                </select>
              </div>
              <div class="field-group">
                <label class="field-label">Scheduler</label>
                <select v-model="scheduler" class="field-select">
                  <option v-for="s in options.schedulers" :key="s" :value="s">{{ s }}</option>
                </select>
              </div>
            </div>

            <div class="field-group">
              <div class="label-row">
                <label class="field-label">Seed（留空每次隨機）</label>
                <div class="seed-btns">
                  <button
                    class="mini-chip"
                    :class="{ active: lockSeed }"
                    type="button"
                    @click="toggleLockSeed"
                  >
                    {{ lockSeed ? '🔒 已鎖定' : '鎖定' }}
                  </button>
                  <button v-if="seedText" class="mini-chip" type="button" @click="clearSeed">清除</button>
                </div>
              </div>
              <input
                v-model="seedText"
                class="field-input"
                type="text"
                inputmode="numeric"
                placeholder="隨機"
              >
            </div>

            <div class="field-group">
              <label class="field-label">存檔前綴</label>
              <input v-model="filenamePrefix" class="field-input" type="text">
            </div>
          </div>
        </section>

        <!-- Section 4: Multi-LoRA (Standard Mode) -->
        <section v-if="mode === 'standard'" class="settings-section">
          <button
            class="section-toggle"
            type="button"
            :aria-expanded="openSections.lora"
            @click="toggleSection('lora')"
          >
            <span>LoRA</span>
            <small>{{ selectedLoras.length ? `已選 ${selectedLoras.length} 個` : '尚未選擇' }}</small>
            <span class="caret" :class="{ open: openSections.lora }" aria-hidden="true">▾</span>
          </button>
          <div v-show="openSections.lora" class="section-body">
            <div v-if="activeModelKey" class="lora-default-bar">
              <button
                class="mini-chip"
                type="button"
                @click="saveCurrentLorasAsModelDefault"
              >
                {{ selectedLoras.length ? '★ 設為目前模型預設 LoRA' : '清除此模型預設 LoRA' }}
              </button>
              <button
                v-if="currentModelDefaultLoras.length"
                class="mini-chip"
                type="button"
                @click="applyDefaultLorasForModel(activeModelKey, options.loras)"
              >
                ↺ 載入預設（{{ currentModelDefaultLoras.length }}）
              </button>
            </div>
            <ComfyuiLoraPicker
              v-model:selected="selectedLoras"
              :catalog="loraCatalog"
              :loading="loadingLoraCatalog"
              @append-triggers="appendTriggerWordsToPrompt"
            />
          </div>
        </section>
      </aside>
    </form>

    <!-- Publish Modal -->
    <Teleport to="body">
      <div v-if="publishModalOpen" class="modal-backdrop">
        <form class="publish-modal" @submit.prevent="submitPublishModal">
          <div class="modal-head">
            <h2>發布至個人畫廊（{{ publishTargetIds.length }} 件）</h2>
            <button type="button" class="close-x" @click="publishModalOpen = false">✕</button>
          </div>
          <label class="field-group">
            <span class="field-label">作品標題</span>
            <input v-model="publishTitle" class="field-input" type="text" maxlength="160">
          </label>
          <div class="field-group">
            <span class="field-label">標籤（按 Enter 或逗號新增）</span>
            <div class="tag-input-row">
              <input
                v-model="publishTagInput"
                class="field-input"
                type="text"
                placeholder="例如：anima, portrait"
                @keydown.enter.prevent="commitPublishTagInput"
              >
              <button class="mini-outline-btn" type="button" @click="commitPublishTagInput">加入</button>
            </div>
            <div v-if="publishTags.length" class="tag-list">
              <span v-for="tag in publishTags" :key="tag" class="tag-pill">
                #{{ tag }}
                <button type="button" @click="publishTags = publishTags.filter((t) => t !== tag)">✕</button>
              </span>
            </div>
          </div>
          <label class="check-row">
            <input v-model="publishPrivate" type="checkbox">
            <span>保持私密（僅更新標題與標籤，不公開展示）</span>
          </label>
          <div class="modal-foot">
            <button class="mini-outline-btn" type="button" @click="publishModalOpen = false">取消</button>
            <button class="generate-cta-btn small" type="submit" :disabled="publishSubmitting">
              {{ publishSubmitting ? '處理中…' : '確認發布' }}
            </button>
          </div>
        </form>
      </div>
    </Teleport>

    <!-- Lightbox -->
    <Teleport to="body">
      <div v-if="lightboxUrl" class="lightbox-backdrop" @click.self="lightboxUrl = ''">
        <div class="lightbox-inner">
          <img :src="lightboxUrl" :alt="lightboxTitle">
          <button class="lightbox-close" type="button" @click="lightboxUrl = ''">✕</button>
        </div>
      </div>
    </Teleport>

    <Transition name="toast-fade">
      <div v-if="toastMessage" class="toast" role="status">{{ toastMessage }}</div>
    </Transition>
  </main>
</template>

<style scoped>
.studio-page {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100dvh;
  background: #0a0a0c;
  color: var(--color-text);
  overflow: hidden;
}

.studio-topbar {
  flex: 0 0 50px;
  min-height: 50px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0 1rem;
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
  background: #101014;
}

.topbar-left,
.topbar-right {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.65rem;
  min-width: 0;
}

.topbar-back {
  color: var(--color-text-muted);
  font-size: 0.8rem;
  text-decoration: none;
  padding: 0.3rem 0.55rem;
  border-radius: 6px;
  transition: background-color 130ms ease, color 130ms ease;
}

.topbar-back:hover {
  background: #1c1c21;
  color: var(--color-heading);
}

.topbar-divider {
  width: 1px;
  height: 16px;
  background: rgba(255, 255, 255, 0.1);
}

.topbar-heading {
  margin: 0;
  color: var(--color-heading);
  font-size: 0.92rem;
  font-weight: 600;
  letter-spacing: 0.02em;
  white-space: nowrap;
}

.history-toggle-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.32rem 0.7rem;
  border: 0;
  border-radius: 6px;
  background: #1c1c21;
  color: var(--color-text-muted);
  font: inherit;
  font-size: 0.78rem;
  font-weight: 500;
  cursor: pointer;
  transition: background-color 130ms ease, color 130ms ease;
}

.history-toggle-btn:hover {
  background: #25252c;
  color: var(--color-heading);
}

.history-toggle-btn.active {
  background: rgba(212, 175, 55, 0.16);
  color: var(--color-accent);
  font-weight: 600;
}

.count-pill {
  padding: 0.04rem 0.38rem;
  border-radius: 999px;
  background: rgba(212, 175, 55, 0.22);
  color: var(--color-accent);
  font-size: 0.7rem;
  font-variant-numeric: tabular-nums;
}

.status-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.22rem 0.65rem;
  border-radius: 999px;
  background: #1c1c21;
  font-size: 0.74rem;
  font-weight: 500;
  color: var(--color-text-muted);
  white-space: nowrap;
}

.status-pill.online {
  background: rgba(22, 101, 52, 0.28);
  color: #86efac;
}

.status-pill.offline {
  background: rgba(185, 72, 72, 0.22);
  color: #fca5a5;
}

.status-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: currentColor;
}

.conn-mode-switch {
  display: inline-flex;
  padding: 2px;
  border-radius: 8px;
  background: #1c1c21;
  gap: 2px;
}

.conn-mode-btn {
  padding: 0.24rem 0.6rem;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--color-text-muted);
  font: inherit;
  font-size: 0.75rem;
  font-weight: 500;
  cursor: pointer;
  transition: background-color 120ms ease, color 120ms ease;
}

.conn-mode-btn:hover {
  color: var(--color-heading);
}

.conn-mode-btn.active {
  background: rgba(212, 175, 55, 0.2);
  color: var(--color-accent);
  font-weight: 600;
}

.url-form {
  display: flex;
  align-items: center;
  gap: 0.35rem;
}

.url-input {
  width: 170px;
  padding: 0.3rem 0.65rem;
  border: 0;
  border-radius: 6px;
  background: #1c1c21;
  color: var(--color-text);
  font: inherit;
  font-size: 0.78rem;
}

.url-input:focus {
  outline: none;
  box-shadow: inset 0 0 0 1px rgba(212, 175, 55, 0.55);
}

.topbar-btn {
  display: inline-flex;
  align-items: center;
  padding: 0.3rem 0.68rem;
  border: 0;
  border-radius: 6px;
  background: #1c1c21;
  color: var(--color-text);
  font: inherit;
  font-size: 0.78rem;
  font-weight: 500;
  text-decoration: none;
  white-space: nowrap;
  cursor: pointer;
  transition: background-color 130ms ease, color 130ms ease;
}

.topbar-btn:hover:not(:disabled) {
  background: #272730;
  color: var(--color-heading);
}

.topbar-btn:disabled {
  opacity: 0.5;
  cursor: wait;
}

.top-error {
  margin: 0;
  padding: 0.45rem 1rem;
  background: rgba(185, 72, 72, 0.16);
  color: #ff9b8e;
  font-size: 0.8rem;
  border-bottom: 1px solid rgba(255, 155, 142, 0.22);
}

.muse-engine-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.42rem 1.1rem;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  background: rgba(255, 255, 255, 0.03);
  font-size: 0.8rem;
}

.muse-engine-left {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.65rem;
}

.muse-engine-label {
  color: rgba(244, 241, 234, 0.78);
  font-weight: 600;
}

.muse-queue-badge {
  padding: 0.14rem 0.55rem;
  border-radius: 999px;
  background: rgba(229, 185, 107, 0.18);
  color: #f3cf86;
  font-weight: 600;
  font-size: 0.76rem;
}

.muse-engine-note {
  color: #9be0ba;
  font-size: 0.78rem;
}

/* Three-Column Studio Shell */
.studio-shell {
  position: relative;
  display: flex;
  flex: 1 1 auto;
  min-height: 0;
  overflow: hidden;
}

/* Left History Drawer (#0F0F12) */
.history-backdrop {
  display: none;
}

.studio-history {
  flex: 0 0 216px;
  width: 216px;
  height: 100%;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  padding: 0.75rem 0.75rem 2rem;
  border-right: 1px solid rgba(255, 255, 255, 0.05);
  background: #0f0f12;
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: none;
  -ms-overflow-style: none;
}

.studio-history::-webkit-scrollbar {
  display: none;
}

.history-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.history-head h2 {
  margin: 0;
  color: var(--color-heading);
  font-size: 0.85rem;
  font-weight: 600;
}

.history-close {
  border: 0;
  background: transparent;
  cursor: pointer;
  font-size: 0.85rem;
  padding: 0.2rem 0.35rem;
  border-radius: 4px;
  color: var(--color-text-muted);
}

.history-close:hover {
  background: #1c1c21;
  color: var(--color-heading);
}

.history-empty {
  color: var(--color-text-muted);
  font-size: 0.78rem;
  text-align: center;
  margin-top: 1.5rem;
}

.history-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 0.5rem;
}

.history-item {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 0.55rem;
  padding: 0.38rem;
  border: 0;
  border-radius: 8px;
  background: #1c1c21;
  color: var(--color-text-muted);
  text-align: left;
  cursor: pointer;
  transition: background-color 130ms ease, box-shadow 130ms ease;
}

.history-item:hover {
  background: #24242b;
}

.history-item.on {
  box-shadow: inset 0 0 0 1.5px var(--color-accent);
  color: var(--color-heading);
}

.history-item img {
  width: 48px;
  height: 48px;
  border-radius: 5px;
  object-fit: cover;
  background: #0a0a0c;
  flex-shrink: 0;
}

.history-item-meta {
  display: flex;
  flex-direction: column;
  min-width: 0;
  font-size: 0.72rem;
  color: var(--color-text-muted);
}

.history-item-meta strong {
  color: var(--color-heading);
  font-size: 0.78rem;
  font-weight: 600;
}

.history-item-meta small {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* Center Canvas + Prompt Dock (#0A0A0C) */
.studio-center {
  flex: 1 1 auto;
  min-width: 0;
  height: 100%;
  display: flex;
  flex-direction: column;
  background: #0a0a0c;
  overflow: hidden;
}

.studio-canvas {
  flex: 1 1 auto;
  min-height: 0;
  padding: 1rem 1.35rem 0.75rem;
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: none;
  -ms-overflow-style: none;
  display: flex;
  flex-direction: column;
  align-items: center;
}

.studio-canvas::-webkit-scrollbar {
  display: none;
}

.canvas-empty {
  display: grid;
  justify-items: center;
  gap: 0.45rem;
  max-width: 26rem;
  margin: auto 0;
  padding: 2rem 1.5rem;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.02);
  color: var(--color-text-muted);
  text-align: center;
}

.canvas-placeholder-title {
  margin: 0;
  font-size: 0.98rem;
  font-weight: 600;
  color: var(--color-heading);
}

.canvas-spinner {
  width: 1.8rem;
  height: 1.8rem;
  border: 2px solid rgba(255, 255, 255, 0.25);
  border-top-color: var(--color-accent);
  border-radius: 999px;
  animation: spin 0.8s linear infinite;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

.canvas-status {
  margin: 0;
  font-size: 0.88rem;
  font-weight: 500;
  color: var(--color-accent);
}

.batch-card {
  width: 100%;
  max-width: 68rem;
  margin: auto 0;
  border-radius: 14px;
  background: #131316;
  padding: 0.75rem 0.85rem 0.7rem;
  display: grid;
  gap: 0.65rem;
}

.batch-card.single {
  max-width: 34rem;
}

.batch-card-head,
.batch-card-foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.45rem;
  font-size: 0.76rem;
  color: var(--color-text-muted);
}

.batch-head-left,
.batch-head-right,
.batch-foot-actions {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem;
}

.batch-dim,
.batch-model-pill,
.seed-pill {
  padding: 0.14rem 0.5rem;
  border-radius: 999px;
  background: #1c1c21;
  color: var(--color-text-muted);
  font-size: 0.71rem;
  font-variant-numeric: tabular-nums;
}

.batch-model-pill {
  color: var(--color-accent);
}

.batch-strip {
  display: grid;
  grid-template-columns: repeat(var(--strip-cols, 2), minmax(0, 1fr));
  gap: 0.55rem;
  width: 100%;
  align-items: start;
}

.batch-tile {
  position: relative;
  margin: 0;
  border-radius: 10px;
  overflow: hidden;
  background: #1c1c21;
}

.batch-tile.select-mode {
  cursor: pointer;
}

.batch-tile.is-selected {
  box-shadow: 0 0 0 2px var(--color-accent);
}

.tile-media-btn {
  display: block;
  width: 100%;
  padding: 0;
  border: 0;
  background: transparent;
  line-height: 0;
  cursor: zoom-in;
}

.tile-media-btn img {
  display: block;
  width: 100%;
  max-height: 54vh;
  object-fit: contain;
  background: #0a0a0c;
  transition: transform 180ms ease;
}

.batch-tile:hover .tile-media-btn img {
  transform: scale(1.015);
}

.tile-check-badge {
  position: absolute;
  top: 0.5rem;
  left: 0.5rem;
  width: 1.45rem;
  height: 1.45rem;
  border-radius: 6px;
  border: 1.5px solid rgba(255, 255, 255, 0.75);
  background: rgba(15, 15, 18, 0.65);
  color: #141210;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 0.82rem;
  font-weight: 800;
  pointer-events: none;
}

.tile-check-badge.checked {
  border-color: var(--color-accent);
  background: var(--color-accent);
}

.tile-top-actions {
  position: absolute;
  top: 0.45rem;
  right: 0.45rem;
  display: inline-flex;
  gap: 0.3rem;
  opacity: 0;
  transition: opacity 150ms ease;
}

.batch-tile:hover .tile-top-actions,
.batch-tile:focus-within .tile-top-actions {
  opacity: 1;
}

.tile-icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 1.8rem;
  height: 1.8rem;
  border: 0;
  border-radius: 999px;
  background: rgba(15, 15, 18, 0.68);
  backdrop-filter: blur(6px);
  color: #f4f1ea;
  cursor: pointer;
  font-weight: 700;
  transition: background-color 130ms ease, transform 130ms ease;
}

.tile-icon-btn:hover {
  background: rgba(28, 28, 36, 0.9);
  transform: translateY(-1px);
}

.tile-bottom-bar {
  position: absolute;
  inset: auto 0 0;
  display: flex;
  justify-content: center;
  padding: 1.1rem 0.45rem 0.48rem;
  background: linear-gradient(180deg, rgba(10, 10, 12, 0) 0%, rgba(10, 10, 12, 0.72) 100%);
  opacity: 0;
  transition: opacity 150ms ease;
  pointer-events: none;
}

.batch-tile:hover .tile-bottom-bar,
.batch-tile:focus-within .tile-bottom-bar,
.tile-bottom-bar.pinned {
  opacity: 1;
  pointer-events: auto;
}

.tile-pill-btn,
.tile-pill-status {
  padding: 0.28rem 0.72rem;
  border: 0;
  border-radius: 999px;
  background: rgba(22, 22, 28, 0.82);
  backdrop-filter: blur(8px);
  color: #f4f1ea;
  font: inherit;
  font-size: 0.74rem;
  font-weight: 500;
  white-space: nowrap;
}

.tile-pill-btn {
  cursor: pointer;
  transition: background-color 130ms ease, color 130ms ease;
}

.tile-pill-btn:hover:not(:disabled) {
  background: var(--color-accent);
  color: #14110c;
}

.tile-pill-btn.published {
  background: rgba(22, 101, 52, 0.82);
  color: #bbf7d0;
  cursor: default;
}

.tile-pill-status {
  color: var(--color-text-muted);
}

.reuse-btn,
.batch-publish-confirm {
  padding: 0.32rem 0.72rem;
  border: 0;
  border-radius: 8px;
  font: inherit;
  font-size: 0.76rem;
  font-weight: 500;
  cursor: pointer;
  transition: background-color 130ms ease, color 130ms ease;
}

.reuse-btn {
  background: #1c1c21;
  color: var(--color-text);
}

.reuse-btn:hover:not(:disabled) {
  background: #272730;
  color: var(--color-heading);
}

.reuse-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.batch-publish-confirm {
  background: var(--color-accent);
  color: #141210;
  font-weight: 700;
}

.batch-publish-confirm:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.batch-status-text {
  color: var(--color-text-muted);
  font-size: 0.73rem;
}

/* Bottom Resizable Prompt Dock */
.prompt-dock {
  flex: 0 0 auto;
  padding: 0 1.2rem 1rem;
  background: linear-gradient(180deg, rgba(10, 10, 12, 0) 0%, #0a0a0c 24%);
}

.dock-notice {
  margin: 0 0 0.4rem;
  padding: 0.35rem 0.65rem;
  border-radius: 8px;
  background: #1c1c21;
  color: var(--color-accent);
  font-size: 0.78rem;
}

.dock-notice.error {
  color: #ff9b8e;
}

.prompt-dock-card {
  position: relative;
  display: grid;
  gap: 0.45rem;
  border-radius: 14px;
  background: #15151a;
  padding: 0.3rem 0.85rem 0.75rem;
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.45);
}

.prompt-dock-card.resizing {
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.55), inset 0 1.5px 0 rgba(212, 175, 55, 0.6);
}

.prompt-resize-handle {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 12px;
  margin: -2px -0.35rem 0;
  cursor: ns-resize;
  touch-action: none;
}

.prompt-resize-grip {
  width: 44px;
  height: 4px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.16);
  transition: background-color 140ms ease, width 140ms ease;
}

.prompt-resize-handle:hover .prompt-resize-grip,
.prompt-dock-card.resizing .prompt-resize-grip {
  width: 64px;
  background: rgba(212, 175, 55, 0.75);
}

.prompt-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.prompt-head-left,
.prompt-head-right {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
}

.prompt-head-left label {
  color: var(--color-heading);
  font-size: 0.82rem;
  font-weight: 600;
}

.prompt-counter {
  font-size: 0.72rem;
  color: var(--color-text-muted);
  font-variant-numeric: tabular-nums;
}

.basket-mini-btn {
  padding: 0.22rem 0.58rem;
  border: 0;
  border-radius: 6px;
  background: #1c1c21;
  color: var(--color-text);
  font: inherit;
  font-size: 0.74rem;
  cursor: pointer;
  transition: background-color 120ms ease, color 120ms ease;
}

.basket-mini-btn:hover {
  background: #26262e;
  color: var(--color-heading);
}

.basket-mini-link {
  color: var(--color-text-muted);
  font-size: 0.74rem;
  text-decoration: none;
}

.basket-mini-link:hover {
  color: var(--color-accent);
}

.composer-textarea {
  width: 100%;
  min-height: 68px;
  box-sizing: border-box;
  border: 0;
  border-radius: 10px;
  background: #1c1c21;
  padding: 0.65rem 0.75rem;
  color: var(--color-text);
  font: inherit;
  font-size: 0.88rem;
  line-height: 1.5;
  resize: none;
  scrollbar-width: none;
  -ms-overflow-style: none;
}

.composer-textarea::-webkit-scrollbar {
  display: none;
}

.composer-textarea:focus {
  outline: none;
  box-shadow: inset 0 0 0 1.5px rgba(212, 175, 55, 0.55);
}

.composer-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
}

.composer-footer-left {
  flex: 1 1 auto;
  min-width: 0;
}

.neg-wrap {
  display: flex;
  align-items: center;
  gap: 0.4rem;
}

.prefix-row {
  display: flex;
  align-items: center;
  gap: 0.4rem;
}

.prefix-toggle {
  flex-shrink: 0;
  padding: 0.28rem 0.62rem;
  border: 0;
  border-radius: 7px;
  background: #1c1c21;
  color: var(--color-text-muted);
  font: inherit;
  font-size: 0.73rem;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 120ms ease, color 120ms ease;
}

.prefix-toggle.on {
  background: rgba(212, 175, 55, 0.18);
  color: var(--color-accent);
}

.prefix-input {
  flex: 1;
  min-width: 0;
  padding: 0.36rem 0.65rem;
  border: 0;
  border-radius: 8px;
  background: #1c1c21;
  color: var(--color-text);
  font: inherit;
  font-size: 0.78rem;
}

.prefix-input:focus {
  outline: none;
  box-shadow: inset 0 0 0 1px rgba(212, 175, 55, 0.5);
}

.prefix-input.muted {
  opacity: 0.45;
}

.preset-trigger-btn {
  flex-shrink: 0;
  padding: 0.34rem 0.62rem;
  border: 0;
  border-radius: 7px;
  background: #1c1c21;
  color: var(--color-text-muted);
  font: inherit;
  font-size: 0.74rem;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
  transition: background-color 120ms ease, color 120ms ease;
}

.preset-trigger-btn:hover {
  background: #26262e;
  color: var(--color-heading);
}

.preset-trigger-btn.active {
  background: rgba(212, 175, 55, 0.2);
  color: var(--color-accent);
  font-weight: 600;
}

.preset-popover {
  padding: 0.6rem;
  border-radius: 10px;
  background: #1c1c22;
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.5), 0 0 0 1px rgba(255, 255, 255, 0.07);
  display: grid;
  gap: 0.45rem;
}

.preset-save-row {
  display: flex;
  gap: 0.4rem;
}

.preset-name-input {
  flex: 1;
  min-width: 0;
  padding: 0.36rem 0.65rem;
  border: 0;
  border-radius: 7px;
  background: #25252e;
  color: var(--color-text);
  font: inherit;
  font-size: 0.78rem;
}

.preset-name-input:focus {
  outline: none;
  box-shadow: inset 0 0 0 1px rgba(212, 175, 55, 0.5);
}

.preset-list {
  display: grid;
  gap: 0.3rem;
  max-height: 150px;
  overflow-y: auto;
  scrollbar-width: none;
}

.preset-list::-webkit-scrollbar {
  display: none;
}

.preset-item {
  display: flex;
  align-items: center;
  gap: 0.35rem;
}

.preset-apply-btn {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: baseline;
  gap: 0.5rem;
  padding: 0.38rem 0.6rem;
  border: 0;
  border-radius: 7px;
  background: #25252e;
  text-align: left;
  cursor: pointer;
  font: inherit;
  transition: background-color 120ms ease;
}

.preset-apply-btn:hover {
  background: rgba(212, 175, 55, 0.16);
}

.preset-apply-btn strong {
  font-size: 0.78rem;
  color: var(--color-heading);
  flex-shrink: 0;
}

.preset-apply-btn small {
  font-size: 0.72rem;
  color: var(--color-text-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.preset-del-btn {
  border: 0;
  background: transparent;
  color: var(--color-text-muted);
  cursor: pointer;
  padding: 0.2rem 0.35rem;
}

.preset-del-btn:hover {
  color: #ff9b8e;
}

.negative-input {
  width: 100%;
  box-sizing: border-box;
  padding: 0.44rem 0.65rem;
  border: 0;
  border-radius: 8px;
  background: #1c1c21;
  color: var(--color-text);
  font: inherit;
  font-size: 0.78rem;
}

.negative-input:focus {
  outline: none;
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.22);
}

.generate-cta-btn,
.danger-cta-btn,
.danger-pill-btn {
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.45rem;
  min-width: 8.5rem;
  height: 2.55rem;
  padding: 0 1.35rem;
  border: 0;
  border-radius: 9px;
  font: inherit;
  font-size: 0.9rem;
  font-weight: 700;
  letter-spacing: 0.03em;
  cursor: pointer;
  white-space: nowrap;
  transition: transform 120ms ease, filter 120ms ease, opacity 120ms ease;
}

.generate-cta-btn {
  background: linear-gradient(135deg, #e5be70 0%, #c89543 100%);
  color: #141210;
  box-shadow: 0 4px 16px rgba(212, 175, 55, 0.28);
}

.generate-cta-btn:hover:not(:disabled) {
  filter: brightness(1.07);
  transform: translateY(-1px);
}

.generate-cta-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
  box-shadow: none;
}

.generate-cta-btn.small {
  min-width: auto;
  height: 2.2rem;
  padding: 0 1rem;
  font-size: 0.82rem;
}

.danger-cta-btn,
.danger-pill-btn {
  background: #b43c3c;
  color: #fffdf8;
}

/* Right Settings Sidebar (#131316) */
.studio-settings {
  flex: 0 0 344px;
  width: 344px;
  height: 100%;
  min-height: 0;
  border-left: 1px solid rgba(255, 255, 255, 0.05);
  background: #131316;
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: none;
  -ms-overflow-style: none;
  padding: 0.75rem 0.8rem 2rem;
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
}

.studio-settings::-webkit-scrollbar {
  display: none;
}

.model-top-bar {
  flex-shrink: 0;
  display: grid;
  gap: 0.55rem;
  padding: 0;
  background: transparent;
}

.control-group {
  display: grid;
  gap: 0.25rem;
  min-width: 0;
}

.control-label {
  font-size: 0.72rem;
  font-weight: 500;
  letter-spacing: 0.03em;
  color: var(--color-text-muted);
}

.segmented {
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: 1fr;
  padding: 3px;
  border-radius: 8px;
  background: #1c1c21;
  gap: 3px;
}

.segmented-btn {
  padding: 0.36rem 0.55rem;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--color-text-muted);
  font: inherit;
  font-size: 0.78rem;
  font-weight: 500;
  cursor: pointer;
  transition: background-color 120ms ease, color 120ms ease;
}

.segmented-btn:hover {
  color: var(--color-text);
}

.segmented-btn.active {
  background: rgba(212, 175, 55, 0.2);
  color: var(--color-heading);
  font-weight: 600;
}

.settings-section {
  flex-shrink: 0;
  padding-top: 0.5rem;
  border-top: 1px solid rgba(255, 255, 255, 0.06);
}

.section-toggle {
  width: 100%;
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 0.45rem;
  padding: 0.25rem 0 0.45rem;
  border: 0;
  background: transparent;
  color: var(--color-heading);
  font: inherit;
  font-size: 0.84rem;
  font-weight: 600;
  cursor: pointer;
  text-align: left;
}

.section-toggle small {
  font-size: 0.73rem;
  font-weight: 400;
  color: var(--color-text-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  text-align: right;
}

.caret {
  color: var(--color-text-muted);
  transition: transform 150ms ease;
}

.caret.open {
  transform: rotate(180deg);
}

.section-body {
  padding: 0.1rem 0 0.2rem;
  display: grid;
  gap: 0.55rem;
}

.aspect-stage-dark {
  padding: 0;
  background: transparent;
}

.field-group {
  display: grid;
  gap: 0.25rem;
}

.field-row.two-col {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.5rem;
}

.field-label {
  font-size: 0.74rem;
  font-weight: 500;
  color: var(--color-text-muted);
}

.field-select,
.field-input,
.field-textarea {
  width: 100%;
  box-sizing: border-box;
  padding: 0.44rem 0.6rem;
  border: 0;
  border-radius: 8px;
  background: #1c1c21;
  color: var(--color-text);
  font: inherit;
  font-size: 0.82rem;
}

.field-select option {
  background: #1c1c22;
  color: #f4f1ea;
}

.field-select:focus,
.field-input:focus,
.field-textarea:focus {
  outline: none;
  box-shadow: inset 0 0 0 1px rgba(212, 175, 55, 0.55);
}

.field-textarea.mono {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 0.76rem;
}

.label-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.4rem;
}

.seed-btns {
  display: flex;
  gap: 0.3rem;
}

.mini-chip,
.mini-outline-btn {
  flex-shrink: 0;
  white-space: nowrap;
  padding: 0.28rem 0.6rem;
  border: 0;
  border-radius: 7px;
  background: #1c1c21;
  color: var(--color-text-muted);
  font: inherit;
  font-size: 0.74rem;
  font-weight: 500;
  cursor: pointer;
  transition: background-color 120ms ease, color 120ms ease;
}

.mini-chip:hover,
.mini-outline-btn:hover {
  background: #26262e;
  color: var(--color-heading);
}

.mini-chip.active {
  background: rgba(212, 175, 55, 0.2);
  color: var(--color-accent);
  font-weight: 600;
}

.file-btn input {
  display: none;
}

.workflow-bar,
.lora-add-row,
.tag-input-row {
  display: flex;
  gap: 0.4rem;
  align-items: center;
}

.receiver-pill {
  margin: 0;
  padding: 0.45rem 0.65rem;
  border-radius: 8px;
  background: rgba(22, 101, 52, 0.28);
  color: #86efac;
  font-size: 0.76rem;
  font-weight: 500;
}

.inline-error {
  margin: 0;
  color: #ff9b8e;
  font-size: 0.78rem;
}

.hint {
  margin: 0;
  color: var(--color-text-muted);
  font-size: 0.76rem;
  line-height: 1.45;
}

.lora-stack {
  display: grid;
  gap: 0.5rem;
}

.lora-default-bar {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
}

/* Modal & Lightbox (PixAI Dark Theme) */
.modal-backdrop,
.lightbox-backdrop {
  position: fixed;
  inset: 0;
  z-index: 160;
  display: grid;
  place-items: center;
  padding: 1rem;
  background: rgba(8, 8, 11, 0.78);
  backdrop-filter: blur(8px);
}

.publish-modal {
  width: min(480px, 100%);
  border-radius: 16px;
  background: #16161b;
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.72), 0 0 0 1px rgba(255, 255, 255, 0.08);
  color: var(--color-text);
  padding: 1.15rem;
  display: grid;
  gap: 0.85rem;
}

.publish-modal .field-input {
  background: #202028;
}

.modal-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-bottom: 0.65rem;
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
}

.modal-head h2 {
  margin: 0;
  font-size: 0.96rem;
  font-weight: 600;
  color: var(--color-heading);
}

.close-x {
  width: 1.9rem;
  height: 1.9rem;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--color-text-muted);
  cursor: pointer;
  font-size: 0.95rem;
}

.close-x:hover {
  background: rgba(255, 255, 255, 0.08);
  color: var(--color-heading);
}

.tag-list {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
  margin-top: 0.35rem;
}

.tag-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  padding: 0.16rem 0.5rem;
  border-radius: 999px;
  background: rgba(212, 175, 55, 0.18);
  color: var(--color-accent);
  font-size: 0.74rem;
}

.tag-pill button {
  border: 0;
  background: transparent;
  color: inherit;
  cursor: pointer;
  padding: 0;
}

.check-row {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.55rem 0.7rem;
  border-radius: 9px;
  background: #1c1c23;
  font-size: 0.8rem;
  color: var(--color-text);
  cursor: pointer;
}

.check-row input {
  accent-color: #d4af37;
}

.modal-foot {
  display: flex;
  justify-content: flex-end;
  gap: 0.5rem;
  padding-top: 0.65rem;
  border-top: 1px solid rgba(255, 255, 255, 0.06);
}

.lightbox-inner {
  position: relative;
  max-width: 92vw;
  max-height: 90vh;
}

.lightbox-inner img {
  max-width: 92vw;
  max-height: 90vh;
  border-radius: 12px;
  display: block;
}

.lightbox-close {
  position: absolute;
  top: -12px;
  right: -12px;
  width: 34px;
  height: 34px;
  border: 0;
  border-radius: 50%;
  background: #1c1c21;
  color: #f4f1ea;
  cursor: pointer;
}

.toast {
  position: fixed;
  right: 1.4rem;
  bottom: 1.4rem;
  z-index: 170;
  padding: 0.6rem 1rem;
  border-radius: 10px;
  background: #1c1c22;
  color: var(--color-accent);
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.55), 0 0 0 1px rgba(212, 175, 55, 0.25);
  font-size: 0.82rem;
}

.toast-fade-enter-active,
.toast-fade-leave-active {
  transition: opacity 180ms ease, transform 180ms ease;
}

.toast-fade-enter-from,
.toast-fade-leave-to {
  opacity: 0;
  transform: translateY(8px);
}

:global(html.pixai-no-scrollbar),
:global(html.pixai-no-scrollbar body) {
  scrollbar-width: none;
  -ms-overflow-style: none;
  overflow: hidden;
}

:global(html.pixai-no-scrollbar::-webkit-scrollbar),
:global(html.pixai-no-scrollbar body::-webkit-scrollbar) {
  display: none;
}

@media (max-width: 1024px) {
  .studio-page {
    height: auto;
    min-height: 100dvh;
    overflow: visible;
  }

  .studio-shell {
    flex-direction: column;
    overflow: visible;
  }

  .studio-settings {
    width: 100%;
    border-left: 0;
    border-top: 1px solid rgba(255, 255, 255, 0.06);
  }

  .history-backdrop {
    display: block;
    position: fixed;
    inset: 0;
    z-index: 90;
    background: rgba(8, 8, 11, 0.65);
  }

  .studio-history {
    position: fixed;
    top: 0;
    bottom: 0;
    left: 0;
    z-index: 95;
    width: min(260px, 85vw);
  }
}
</style>
