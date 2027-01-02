<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import {
  fetchSavedArtworkPng,
  getPixaiModelVersion,
  getPixaiSizeConfig,
  listPixaiHistory,
  listPixaiModels,
  publishPixaiHistoryArtwork,
  saveBlob,
  savePixaiTaskToHistory,
  type PixaiHistoryBatch,
  type PixaiHistoryImage,
  type PixaiHistoryLora,
  type PixaiModelOption,
  type PixaiPromptHelperMode,
  type PixaiSizeRange,
  type PixaiStyleOption,
} from '@/api/pixaiApi'
import PixaiAspectRatioStage from '@/components/pixai/PixaiAspectRatioStage.vue'
import PixaiLoraPicker, { type PickedLora } from '@/components/pixai/PixaiLoraPicker.vue'
import { useAuth } from '@/composables/useAuth'
import { usePixaiGenerate } from '@/composables/usePixaiGenerate'
import {
  readBasketPrompt,
  readStudioMemory,
  writeStudioMemory,
  type RememberedLora,
} from '@/lib/pixaiStudioMemory'
import {
  findRange,
  fitsCustomSize,
  fitsRange,
  legacySizeForRange,
  openRanges,
  preferredRangeName,
  ratioChoices,
  resolvePresetPixels,
} from '@/lib/pixaiSizes'

const FALLBACK_RATIOS = ['1:1', '2:3', '3:2', '3:4', '4:3', '3:5', '5:3', '9:16', '16:9', '1:3', '3:1']
const FALLBACK_SIZES = ['1k', '1.5k']
const MAX_LORAS = 15
const PROMPT_HELPER_OPTIONS: { value: PixaiPromptHelperMode; label: string; hint: string }[] = [
  { value: 'disable', label: '關閉', hint: '不改寫，直接使用原始 Prompt' },
  { value: 'low', label: '低', hint: '輕度潤飾（Tsubaki 推薦預設）' },
  { value: 'medium', label: '中', hint: '中度擴寫與細節補充' },
  { value: 'enable', label: '標準', hint: 'PixAI 預設自動改寫' },
]

type SelectedLora = PickedLora

const { token } = useAuth()
const route = useRoute()
const router = useRouter()
const {
  generating,
  statusText,
  error,
  mediaUrls,
  lastSeed,
  lastTaskId,
  paidQuota,
  downloadingIndex,
  generate,
  downloadPng,
} = usePixaiGenerate()

type SessionHistoryItem = {
  id: string
  taskId: string
  urls: string[]
  images: PixaiHistoryImage[]
  prompt: string | null
  negativePrompt: string | null
  modelVersionId: string | null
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
  seed: string | null
  paidQuota: number | null
  saving?: boolean
}

type GenerationSnapshot = {
  prompt: string
  negativePrompt: string
  modelVersionId: string
  aspectRatio: string
  size: string
  useCustomSize: boolean
  customWidth: number
  customHeight: number
  mode: string
  batchSize: number
  styleKey: string
  promptHelper: PixaiPromptHelperMode
  loras: PixaiHistoryLora[]
}

type SettingsSection = 'size' | 'lora'

const models = ref<PixaiModelOption[]>([])
const aspectRatios = ref<string[]>(FALLBACK_RATIOS)
const sizes = ref<string[]>(FALLBACK_SIZES)
const styles = ref<PixaiStyleOption[]>([])
const loadingModels = ref(true)
const loadError = ref('')
const hydrating = ref(true)
const basketNotice = ref('')

const modelVersionId = ref('')
const prompt = ref('')
const negativePrompt = ref('')
const aspectRatio = ref('3:5')
const size = ref('XL')
const useCustomSize = ref(false)
const customWidth = ref(768)
const customHeight = ref(1280)
const sizeRanges = ref<PixaiSizeRange[]>([])
const sizeConfigError = ref('')
const mode = ref('')
const batchSize = ref(1)
const styleKey = ref('')
const promptHelper = ref<PixaiPromptHelperMode>('low')
const seedText = ref('')
const lockSeed = ref(false)

const selectedLoras = ref<SelectedLora[]>([])
const pendingGenSnapshot = ref<GenerationSnapshot | null>(null)
const triggerNotice = ref('')
const modelCoverUrl = ref('')
const modelCoverBroken = ref(false)
const modelCoverCache = new Map<string, string>()
const sessionHistory = ref<SessionHistoryItem[]>([])
const selectedHistoryId = ref('')
const publishingIds = ref<Record<number, boolean>>({})
const savingDownloadIndex = ref<number | null>(null)
const originalBlobUrls = ref<Record<number, string>>({})
const loadingOriginalIds = new Set<number>()
const historyOpen = ref(false)
const batchSelectMode = ref(false)
const batchSelectedIds = ref<number[]>([])
const downloadingAll = ref(false)
const publishModalOpen = ref(false)
const publishTargetIds = ref<number[]>([])
const publishTitle = ref('')
const publishDescription = ref('')
const publishTags = ref<string[]>([])
const publishTagInput = ref('')
const publishPrivate = ref(false)
const publishSubmitting = ref(false)
const promptHeight = ref(118)
const resizingPrompt = ref(false)
let resizeStartY = 0
let resizeStartHeight = 118
const lightboxIndex = ref<number | null>(null)
const copiedField = ref('')
const openMenu = ref<'model' | 'style' | null>(null)
const modelBarRef = ref<HTMLElement | null>(null)
const promptInputRef = ref<HTMLTextAreaElement | null>(null)
const lastPromptCursor = ref<{ start: number; end: number } | null>(null)
const openSections = ref<Record<SettingsSection, boolean>>({
  size: true,
  lora: true,
})

const selectedModel = computed(() => models.value.find((item) => item.modelVersionId === modelVersionId.value) ?? null)
const selectedStyleLabel = computed(() => styles.value.find((item) => item.key === styleKey.value)?.label ?? '不使用')
const supportsNegative = computed(() => selectedModel.value?.supportsNegativePrompt ?? true)
const supportsStyle = computed(() => selectedModel.value?.supportsStyle ?? false)
const availableModes = computed(() => selectedModel.value?.modes ?? [])
const promptMax = computed(() => selectedModel.value?.promptMaxLength ?? 10000)
const modelBaseType = computed(() => selectedModel.value?.loraBaseModelType ?? '')
const availableRanges = computed(() => openRanges(sizeRanges.value))
const usingSizeConfig = computed(() => availableRanges.value.length > 0)
const resolutionChoices = computed(() => {
  if (usingSizeConfig.value) {
    return availableRanges.value
      .map((range) => range.name)
      .filter((name): name is string => name === 'XL' || name === 'L' || name === 'M')
  }
  return sizes.value
})
const ratioOptions = computed(() => ratioChoices(sizeRanges.value, size.value, aspectRatios.value))
const presetPixels = computed(() => resolvePresetPixels(sizeRanges.value, aspectRatio.value, size.value))
const currentPixels = computed(() => {
  if (useCustomSize.value) {
    return { width: Number(customWidth.value) || 0, height: Number(customHeight.value) || 0 }
  }
  return presetPixels.value
})
const customSizeValid = computed(() => {
  if (!useCustomSize.value) {
    return true
  }
  const width = Number(customWidth.value)
  const height = Number(customHeight.value)
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
    return false
  }
  if (!usingSizeConfig.value) {
    return width % 16 === 0 && height % 16 === 0
  }
  return fitsCustomSize(sizeRanges.value, width, height)
})
const membershipHint = computed(() => {
  const locked = sizeRanges.value.filter((range) => (range.requiredMembershipTier ?? 0) > 0)
  if (!locked.length) {
    return ''
  }
  return `${locked.map((range) => range.name).filter(Boolean).join('、')} 可能需要 PixAI 會員方案。`
})
const canGenerate = computed(() => (
  Boolean(prompt.value.trim())
  && !generating.value
  && Boolean(modelVersionId.value)
  && customSizeValid.value
  && Boolean(currentPixels.value && currentPixels.value.width > 0 && currentPixels.value.height > 0)
))
const displayedResult = computed<SessionHistoryItem | null>(() => {
  const selected = sessionHistory.value.find((item) => item.id === selectedHistoryId.value)
  if (selected) {
    return selected
  }
  if (mediaUrls.value.length && lastTaskId.value) {
    const snap = pendingGenSnapshot.value
    return {
      id: lastTaskId.value,
      taskId: lastTaskId.value,
      urls: mediaUrls.value,
      images: [],
      prompt: snap?.prompt || prompt.value || null,
      negativePrompt: snap?.negativePrompt ?? (supportsNegative.value ? (negativePrompt.value || null) : null),
      modelVersionId: snap?.modelVersionId || modelVersionId.value || null,
      aspectRatio: snap?.aspectRatio || aspectRatio.value || null,
      size: snap?.size || size.value || null,
      useCustomSize: snap?.useCustomSize ?? useCustomSize.value,
      customWidth: snap?.customWidth ?? customWidth.value,
      customHeight: snap?.customHeight ?? customHeight.value,
      mode: snap?.mode ?? (mode.value || null),
      batchSize: snap?.batchSize ?? batchSize.value,
      styleKey: snap?.styleKey ?? (styleKey.value || null),
      promptHelper: snap?.promptHelper ?? promptHelper.value,
      rewrittenPrompt: null,
      loras: snap?.loras ?? [],
      createdAt: null,
      seed: lastSeed.value,
      paidQuota: paidQuota.value,
    }
  }
  return null
})
const displayedDimensions = computed(() => {
  const first = displayedResult.value?.images[0]
  if (first?.width && first?.height) {
    return { width: first.width, height: first.height }
  }
  return currentPixels.value
})
const displayedIsLandscape = computed(() => {
  const dims = displayedDimensions.value
  return Boolean(dims && dims.width > dims.height)
})
const displayedStripCols = computed(() => {
  const count = displayedResult.value?.urls.length ?? 0
  if (count <= 1) {
    return 1
  }
  if (displayedIsLandscape.value) {
    return 2
  }
  return Math.min(count, 4)
})
const displayedPublishedCount = computed(() => (
  displayedResult.value?.images.filter((img) => img.published).length ?? 0
))
const displayedUnpublishedIds = computed(() => (
  displayedResult.value?.images.filter((img) => !img.published).map((img) => img.artworkId) ?? []
))
const publishRecommendedTags = computed(() => {
  const raw = displayedResult.value?.prompt ?? ''
  if (!raw) {
    return []
  }
  const seen = new Set(publishTags.value.map((t) => t.toLowerCase()))
  const result: string[] = []
  for (const piece of raw.split(',')) {
    const cleaned = piece
      .trim()
      .replace(/^artist:/i, '')
      .replace(/\\([()])/g, '$1')
      .replace(/^\((.+):[0-9.]+\)$/, '$1')
      .trim()
    if (!cleaned || cleaned.length > 36) {
      continue
    }
    const lower = cleaned.toLowerCase()
    if (seen.has(lower)) {
      continue
    }
    seen.add(lower)
    result.push(cleaned)
    if (result.length >= 12) {
      break
    }
  }
  return result
})
const publishPreviewItems = computed(() => {
  const entry = displayedResult.value
  if (!entry) {
    return []
  }
  const targetSet = new Set(publishTargetIds.value)
  return entry.images
    .map((img, idx) => ({
      artworkId: img.artworkId,
      thumb: entry.urls[idx] || img.thumbnailUrl || img.originalFileUrl,
    }))
    .filter((item) => targetSet.has(item.artworkId))
})
const lightboxItem = computed(() => {
  const entry = displayedResult.value
  const index = lightboxIndex.value
  if (!entry || index === null || index < 0 || index >= entry.urls.length) {
    return null
  }
  const image = entry.images[index] ?? null
  const previewUrl = entry.urls[index] ?? ''
  const originalUrl = image?.originalFileUrl || previewUrl
  const isRemoteOriginal = Boolean(image?.originalFileUrl && image.originalFileUrl.startsWith('http'))
  const cachedOriginal = image?.artworkId ? originalBlobUrls.value[image.artworkId] : ''
  return {
    entry,
    index,
    total: entry.urls.length,
    image,
    previewUrl,
    originalUrl,
    displayUrl: isRemoteOriginal ? image!.originalFileUrl : (cachedOriginal || previewUrl),
    width: image?.width ?? displayedDimensions.value?.width ?? null,
    height: image?.height ?? displayedDimensions.value?.height ?? null,
  }
})
const sizeSummary = computed(() => {
  const pixels = currentPixels.value
  const pixelText = pixels && pixels.width > 0 && pixels.height > 0
    ? `${pixels.width}×${pixels.height}`
    : '—'
  if (useCustomSize.value) {
    return `自訂 · ${pixelText}`
  }
  return `${aspectRatio.value} · ${size.value} · ${pixelText}`
})

function onDocumentClick(event: MouseEvent) {
  if (!openMenu.value) {
    return
  }
  const target = event.target as Node | null
  if (modelBarRef.value && target && !modelBarRef.value.contains(target)) {
    openMenu.value = null
  }
}

function onDocumentKeydown(event: KeyboardEvent) {
  if (publishModalOpen.value) {
    if (event.key === 'Escape' && !publishSubmitting.value) {
      closePublishModal()
    }
    return
  }
  if (lightboxIndex.value !== null) {
    if (event.key === 'Escape') {
      closeLightbox()
      return
    }
    if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') {
      event.preventDefault()
      stepLightbox(-1)
      return
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowRight') {
      event.preventDefault()
      stepLightbox(1)
      return
    }
  }
  if (event.key === 'Escape' && openMenu.value) {
    openMenu.value = null
  }
}

function openLightbox(index: number) {
  lightboxIndex.value = index
}

function closeLightbox() {
  lightboxIndex.value = null
}

function stepLightbox(delta: number) {
  const total = displayedResult.value?.urls.length ?? 0
  if (total <= 1 || lightboxIndex.value === null) {
    return
  }
  lightboxIndex.value = (lightboxIndex.value + delta + total) % total
}

async function copyField(text: string, fieldKey: string) {
  if (!text) {
    return
  }
  try {
    await navigator.clipboard.writeText(text)
    copiedField.value = fieldKey
    window.setTimeout(() => {
      if (copiedField.value === fieldKey) {
        copiedField.value = ''
      }
    }, 1500)
  } catch {
    basketNotice.value = '無法複製到剪貼簿'
  }
}

async function ensureOriginalBlobUrl(artworkId: number) {
  if (!token.value || originalBlobUrls.value[artworkId] || loadingOriginalIds.has(artworkId)) {
    return
  }
  loadingOriginalIds.add(artworkId)
  try {
    const blob = await fetchSavedArtworkPng(token.value, artworkId)
    const blobUrl = URL.createObjectURL(blob)
    originalBlobUrls.value = { ...originalBlobUrls.value, [artworkId]: blobUrl }
  } catch {
    // 若原圖讀取失敗則維持顯示縮圖，不中斷燈箱檢視
  } finally {
    loadingOriginalIds.delete(artworkId)
  }
}

watch(
  lightboxItem,
  (item) => {
    const img = item?.image
    if (img?.artworkId && !img.originalFileUrl.startsWith('http')) {
      void ensureOriginalBlobUrl(img.artworkId)
    }
  },
  { immediate: true },
)

async function downloadResultPng(entry: SessionHistoryItem, index: number) {
  const saved = entry.images[index]
  if (saved?.artworkId && token.value) {
    savingDownloadIndex.value = index
    error.value = ''
    try {
      const png = await fetchSavedArtworkPng(token.value, saved.artworkId)
      saveBlob(png, `pixai-${entry.taskId}-${index + 1}.png`)
      return
    } catch (caught) {
      error.value = caught instanceof Error ? caught.message : '無法下載 PNG'
      return
    } finally {
      savingDownloadIndex.value = null
    }
  }
  await downloadPng(index, entry.taskId)
}

async function openOriginalImage(entry: SessionHistoryItem, index: number) {
  const saved = entry.images[index]
  const rawUrl = saved?.originalFileUrl || entry.urls[index] || ''
  if (!rawUrl) {
    return
  }
  if (rawUrl.startsWith('http://') || rawUrl.startsWith('https://')) {
    window.open(rawUrl, '_blank', 'noopener,noreferrer')
    return
  }
  if (saved?.artworkId && token.value) {
    try {
      const blob = await fetchSavedArtworkPng(token.value, saved.artworkId)
      const blobUrl = URL.createObjectURL(blob)
      window.open(blobUrl, '_blank', 'noopener,noreferrer')
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000)
    } catch (caught) {
      error.value = caught instanceof Error ? caught.message : '無法開啟原圖'
    }
  }
}

function toggleMenu(menu: 'model' | 'style') {
  openMenu.value = openMenu.value === menu ? null : menu
}

function pickModel(id: string) {
  modelVersionId.value = id
  openMenu.value = null
}

function pickStyle(key: string) {
  styleKey.value = key
  openMenu.value = null
}

function toHistoryEntry(batch: PixaiHistoryBatch): SessionHistoryItem {
  const urls = batch.images.map((img) => img.thumbnailUrl || img.originalFileUrl)
  return {
    id: batch.taskId,
    taskId: batch.taskId,
    urls,
    images: batch.images,
    prompt: batch.prompt,
    negativePrompt: batch.negativePrompt,
    modelVersionId: batch.modelVersionId ?? null,
    aspectRatio: batch.aspectRatio ?? null,
    size: batch.size ?? null,
    useCustomSize: batch.useCustomSize ?? null,
    customWidth: batch.customWidth ?? null,
    customHeight: batch.customHeight ?? null,
    mode: batch.mode ?? null,
    batchSize: batch.batchSize ?? null,
    styleKey: batch.styleKey ?? null,
    promptHelper: batch.promptHelper ?? null,
    rewrittenPrompt: batch.rewrittenPrompt ?? null,
    loras: Array.isArray(batch.loras) ? batch.loras : [],
    createdAt: batch.createdAt,
    seed: batch.seed,
    paidQuota: batch.paidQuota,
    saving: false,
  }
}

function modelNameFor(versionId: string | null): string {
  if (!versionId) {
    return ''
  }
  return models.value.find((m) => m.modelVersionId === versionId)?.name ?? ''
}

function formatBatchDate(iso: string | null): string {
  if (!iso) {
    return '本次生成'
  }
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) {
    return '歷史紀錄'
  }
  const y = date.getFullYear()
  const m = date.getMonth() + 1
  const d = date.getDate()
  const hh = String(date.getHours()).padStart(2, '0')
  const mm = String(date.getMinutes()).padStart(2, '0')
  return `${y}年${m}月${d}日 ${hh}:${mm}`
}

async function reuseBatchParams(entry: SessionHistoryItem) {
  hydrating.value = true
  try {
    if (entry.modelVersionId && models.value.some((m) => m.modelVersionId === entry.modelVersionId)) {
      modelVersionId.value = entry.modelVersionId
    }
    if (entry.prompt !== null) {
      prompt.value = entry.prompt
    }
    if (entry.negativePrompt !== null) {
      negativePrompt.value = entry.negativePrompt
    }
    if (entry.aspectRatio) {
      aspectRatio.value = entry.aspectRatio
    }
    if (entry.size) {
      size.value = entry.size
    }
    if (entry.useCustomSize !== null) {
      useCustomSize.value = entry.useCustomSize
    }
    if (entry.customWidth && entry.customWidth > 0) {
      customWidth.value = entry.customWidth
    }
    if (entry.customHeight && entry.customHeight > 0) {
      customHeight.value = entry.customHeight
    }
    if (entry.mode !== null) {
      mode.value = entry.mode
    }
    if (entry.batchSize === 1 || entry.batchSize === 4) {
      batchSize.value = entry.batchSize
    }
    if (entry.styleKey !== null) {
      styleKey.value = entry.styleKey
    }
    if (
      entry.promptHelper === 'disable'
      || entry.promptHelper === 'low'
      || entry.promptHelper === 'medium'
      || entry.promptHelper === 'enable'
    ) {
      promptHelper.value = entry.promptHelper
    }
    if (entry.seed) {
      seedText.value = entry.seed
    }
    if (Array.isArray(entry.loras)) {
      selectedLoras.value = entry.loras
        .filter((item) => Boolean(item.versionId))
        .map((item) => ({
          modelId: item.modelId || item.versionId,
          versionId: item.versionId,
          title: item.title || item.versionId,
          triggerWords: item.triggerWords ?? null,
          thumbnailUrl: item.thumbnailUrl ?? null,
          previewUrl: item.previewUrl ?? null,
          loraBaseModelType: item.loraBaseModelType ?? null,
          loraBaseModelTypes: Array.isArray(item.loraBaseModelTypes) ? item.loraBaseModelTypes : [],
          weight: typeof item.weight === 'number' && Number.isFinite(item.weight) ? item.weight : 0.7,
        }))
    }
    await nextTick()
  } finally {
    hydrating.value = false
  }
  persistStudio()
  basketNotice.value = '已還原該筆生成的提示詞、模型與參數'
}

async function loadHistory() {
  const currentToken = token.value
  if (!currentToken) {
    return
  }
  try {
    const batches = await listPixaiHistory(currentToken, 25)
    sessionHistory.value = batches.map(toHistoryEntry)
    if (!selectedHistoryId.value && sessionHistory.value.length) {
      selectedHistoryId.value = sessionHistory.value[0]?.id ?? ''
    }
  } catch {
    // 歷史紀錄載入失敗不阻擋生圖工作台
  }
}

async function autoSaveTask(taskId: string) {
  const currentToken = token.value
  if (!currentToken) {
    return
  }
  const snap = pendingGenSnapshot.value
  try {
    const saved = await savePixaiTaskToHistory(currentToken, taskId, {
      prompt: snap?.prompt ?? prompt.value,
      negativePrompt: snap?.negativePrompt ?? (supportsNegative.value ? negativePrompt.value : undefined),
      modelVersionId: snap?.modelVersionId ?? modelVersionId.value,
      seed: lastSeed.value,
      paidQuota: paidQuota.value,
      aspectRatio: snap?.aspectRatio ?? aspectRatio.value,
      size: snap?.size ?? size.value,
      useCustomSize: snap?.useCustomSize ?? useCustomSize.value,
      customWidth: snap?.customWidth ?? customWidth.value,
      customHeight: snap?.customHeight ?? customHeight.value,
      mode: snap?.mode ?? mode.value,
      batchSize: snap?.batchSize ?? batchSize.value,
      styleKey: snap?.styleKey ?? styleKey.value,
      promptHelper: snap?.promptHelper ?? promptHelper.value,
      loras: snap?.loras ?? currentLorasSnapshot(),
    })
    const entry = toHistoryEntry(saved)
    sessionHistory.value = [
      entry,
      ...sessionHistory.value.filter((item) => item.taskId !== taskId),
    ]
    if (selectedHistoryId.value === taskId || !selectedHistoryId.value) {
      selectedHistoryId.value = entry.id
    }
  } catch (caught) {
    sessionHistory.value = sessionHistory.value.map((item) => (
      item.taskId === taskId ? { ...item, saving: false } : item
    ))
    basketNotice.value = caught instanceof Error ? `自動保存失敗：${caught.message}` : '自動保存失敗'
  }
}

async function publishImage(artworkId: number) {
  const currentToken = token.value
  if (!currentToken || publishingIds.value[artworkId]) {
    return
  }
  publishingIds.value = { ...publishingIds.value, [artworkId]: true }
  try {
    const updated = await publishPixaiHistoryArtwork(currentToken, artworkId)
    sessionHistory.value = sessionHistory.value.map((entry) => ({
      ...entry,
      images: entry.images.map((img) => (img.artworkId === artworkId ? updated : img)),
    }))
    basketNotice.value = '已存入正式畫廊！'
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : '存入畫廊失敗'
  } finally {
    publishingIds.value = { ...publishingIds.value, [artworkId]: false }
  }
}

onMounted(() => {
  void loadModels()
  void loadHistory()
  document.addEventListener('click', onDocumentClick)
  document.addEventListener('keydown', onDocumentKeydown)
  document.documentElement.classList.add('pixai-no-scrollbar')
})

onUnmounted(() => {
  stopPromptResize()
  document.removeEventListener('click', onDocumentClick)
  document.removeEventListener('keydown', onDocumentKeydown)
  document.documentElement.classList.remove('pixai-no-scrollbar')
  for (const url of Object.values(originalBlobUrls.value)) {
    URL.revokeObjectURL(url)
  }
})

function onPromptResizeMove(event: PointerEvent) {
  const delta = resizeStartY - event.clientY
  const maxHeight = typeof window !== 'undefined'
    ? Math.max(240, Math.round(window.innerHeight * 0.56))
    : 460
  promptHeight.value = Math.min(maxHeight, Math.max(68, Math.round(resizeStartHeight + delta)))
}

function stopPromptResize() {
  if (!resizingPrompt.value) {
    return
  }
  resizingPrompt.value = false
  window.removeEventListener('pointermove', onPromptResizeMove)
  window.removeEventListener('pointerup', stopPromptResize)
  window.removeEventListener('pointercancel', stopPromptResize)
  document.body.style.userSelect = ''
  document.body.style.cursor = ''
}

function startPromptResize(event: PointerEvent) {
  if (event.button !== 0) {
    return
  }
  event.preventDefault()
  resizingPrompt.value = true
  resizeStartY = event.clientY
  resizeStartHeight = promptHeight.value
  document.body.style.userSelect = 'none'
  document.body.style.cursor = 'ns-resize'
  window.addEventListener('pointermove', onPromptResizeMove)
  window.addEventListener('pointerup', stopPromptResize)
  window.addEventListener('pointercancel', stopPromptResize)
}

function resetPromptHeight() {
  promptHeight.value = 118
}

watch(selectedModel, (model) => {
  if (!model || hydrating.value) {
    return
  }
  if (!model.supportsNegativePrompt) {
    negativePrompt.value = ''
  }
  if (!model.supportsStyle) {
    styleKey.value = ''
  }
  if (!model.modes.length) {
    mode.value = ''
  } else if (!model.modes.includes(mode.value)) {
    const fallback = model.defaultMode && model.modes.includes(model.defaultMode)
      ? model.defaultMode
      : (model.modes[0] ?? '')
    mode.value = fallback
  }
  selectedLoras.value = []
  triggerNotice.value = ''
})

watch(
  () => ({
    modelVersionId: modelVersionId.value,
    prompt: prompt.value,
    negativePrompt: negativePrompt.value,
    aspectRatio: aspectRatio.value,
    size: size.value,
    useCustomSize: useCustomSize.value,
    customWidth: customWidth.value,
    customHeight: customHeight.value,
    mode: mode.value,
    batchSize: batchSize.value === 4 ? 4 as const : 1 as const,
    styleKey: styleKey.value,
    promptHelper: promptHelper.value,
    seedText: seedText.value,
    lockSeed: lockSeed.value,
    loras: selectedLoras.value.map((item) => ({
      modelId: item.modelId,
      versionId: item.versionId,
      title: item.title,
      triggerWords: item.triggerWords,
      thumbnailUrl: item.thumbnailUrl,
      previewUrl: item.previewUrl,
      loraBaseModelType: item.loraBaseModelType,
      loraBaseModelTypes: item.loraBaseModelTypes,
      weight: item.weight,
    })),
  }),
  () => {
    persistStudio()
  },
  { deep: true },
)

watch(lastSeed, (seed) => {
  if (lockSeed.value && seed) {
    seedText.value = seed
  }
})

watch(modelVersionId, (id) => {
  void loadModelCover(id)
  void loadSizeConfig(id)
})

watch(
  () => [generating.value, lastTaskId.value, mediaUrls.value.join('|')] as const,
  ([busy, taskId, urlsKey]) => {
    if (busy || !taskId || !urlsKey) {
      return
    }
    if (sessionHistory.value.some((item) => item.taskId === taskId)) {
      return
    }
    const snap = pendingGenSnapshot.value
    sessionHistory.value = [
      {
        id: taskId,
        taskId,
        urls: [...mediaUrls.value],
        images: [],
        prompt: snap?.prompt || prompt.value || null,
        negativePrompt: snap?.negativePrompt ?? (supportsNegative.value ? (negativePrompt.value || null) : null),
        modelVersionId: snap?.modelVersionId || modelVersionId.value || null,
        aspectRatio: snap?.aspectRatio || aspectRatio.value || null,
        size: snap?.size || size.value || null,
        useCustomSize: snap?.useCustomSize ?? useCustomSize.value,
        customWidth: snap?.customWidth ?? customWidth.value,
        customHeight: snap?.customHeight ?? customHeight.value,
        mode: snap?.mode ?? (mode.value || null),
        batchSize: snap?.batchSize ?? batchSize.value,
        styleKey: snap?.styleKey ?? (styleKey.value || null),
        promptHelper: snap?.promptHelper ?? promptHelper.value,
        rewrittenPrompt: null,
        loras: snap?.loras ?? currentLorasSnapshot(),
        createdAt: new Date().toISOString(),
        seed: lastSeed.value,
        paidQuota: paidQuota.value,
        saving: true,
      },
      ...sessionHistory.value,
    ]
    selectedHistoryId.value = taskId
    void autoSaveTask(taskId)
  },
)

watch(resolutionChoices, (choices) => {
  if (!choices.length || choices.includes(size.value)) {
    return
  }
  size.value = preferredRangeName(sizeRanges.value, size.value)
})

watch(ratioOptions, (choices) => {
  if (!choices.length || choices.includes(aspectRatio.value)) {
    return
  }
  aspectRatio.value = choices.includes('3:5') ? '3:5' : (choices[0] ?? '3:5')
})

async function loadModels() {
  loadingModels.value = true
  loadError.value = ''
  const currentToken = token.value
  if (!currentToken) {
    loadError.value = '請先登入管理員帳號'
    loadingModels.value = false
    return
  }
  try {
    const catalog = await listPixaiModels(currentToken)
    models.value = catalog.models
    aspectRatios.value = catalog.aspectRatios.length ? catalog.aspectRatios : FALLBACK_RATIOS
    sizes.value = catalog.sizes.length ? catalog.sizes : FALLBACK_SIZES
    styles.value = catalog.styles
    const preferred = catalog.models.some((item) => item.modelVersionId === catalog.defaultModelVersionId)
      ? catalog.defaultModelVersionId
      : catalog.models[0]?.modelVersionId ?? ''
    hydrating.value = true
    modelVersionId.value = preferred
    restoreStudio(preferred)
    if (route.query.from === 'basket') {
      const basketText = readBasketPrompt()
      if (basketText) {
        prompt.value = basketText.slice(0, promptMax.value)
        basketNotice.value = '已從 Prompt 籃帶入完整 Prompt。'
      }
      void router.replace({ path: route.path })
    }
    await nextTick()
    hydrating.value = false
  } catch (caught) {
    loadError.value = caught instanceof Error ? caught.message : '無法載入模型清單'
  } finally {
    loadingModels.value = false
    persistStudio()
    void loadModelCover(modelVersionId.value)
    void loadSizeConfig(modelVersionId.value)
  }
}

async function loadSizeConfig(versionId: string) {
  sizeConfigError.value = ''
  if (!versionId) {
    sizeRanges.value = []
    return
  }
  const currentToken = token.value
  if (!currentToken) {
    sizeRanges.value = []
    return
  }
  try {
    const config = await getPixaiSizeConfig(currentToken, versionId)
    if (modelVersionId.value !== versionId) {
      return
    }
    sizeRanges.value = config.ranges
    size.value = preferredRangeName(config.ranges, size.value)
  } catch (caught) {
    if (modelVersionId.value !== versionId) {
      return
    }
    sizeRanges.value = []
    size.value = sizes.value.includes(size.value) ? size.value : '1k'
    sizeConfigError.value = caught instanceof Error
      ? `${caught.message}。先改用 1k / 1.5k 的官方像素。`
      : '無法載入模型尺寸，先改用 1k / 1.5k 的官方像素。'
  }
}

async function loadModelCover(versionId: string) {
  modelCoverBroken.value = false
  if (!versionId) {
    modelCoverUrl.value = ''
    return
  }
  const cached = modelCoverCache.get(versionId)
  if (cached !== undefined) {
    modelCoverUrl.value = cached
    return
  }
  const currentToken = token.value
  if (!currentToken) {
    modelCoverUrl.value = ''
    return
  }
  try {
    const version = await getPixaiModelVersion(currentToken, versionId)
    if (modelVersionId.value !== versionId) {
      return
    }
    const url = version.thumbnailUrl || version.previewUrl || ''
    modelCoverCache.set(versionId, url)
    modelCoverUrl.value = url
  } catch {
    if (modelVersionId.value === versionId) {
      modelCoverUrl.value = ''
    }
  }
}

function markModelCoverBroken() {
  modelCoverBroken.value = true
}

function persistStudio() {
  if (hydrating.value || loadingModels.value || loadError.value || !models.value.length) {
    return
  }
  writeStudioMemory({
    modelVersionId: modelVersionId.value,
    prompt: prompt.value,
    negativePrompt: negativePrompt.value,
    aspectRatio: aspectRatio.value,
    size: size.value,
    useCustomSize: useCustomSize.value,
    customWidth: Number(customWidth.value) || 768,
    customHeight: Number(customHeight.value) || 1280,
    mode: mode.value,
    batchSize: batchSize.value === 4 ? 4 : 1,
    styleKey: styleKey.value,
    promptHelper: promptHelper.value,
    seedText: seedText.value,
    lockSeed: lockSeed.value,
    loras: selectedLoras.value.map((item) => ({
      modelId: item.modelId,
      versionId: item.versionId,
      title: item.title,
      triggerWords: item.triggerWords,
      thumbnailUrl: item.thumbnailUrl,
      previewUrl: item.previewUrl,
      loraBaseModelType: item.loraBaseModelType,
      loraBaseModelTypes: item.loraBaseModelTypes,
      weight: item.weight,
    })),
  })
}

function restoreStudio(fallbackModelId: string) {
  const saved = readStudioMemory()
  if (!saved) {
    return
  }
  const savedModel = models.value.find((item) => item.modelVersionId === saved.modelVersionId)
  modelVersionId.value = savedModel?.modelVersionId ?? fallbackModelId
  prompt.value = saved.prompt
  negativePrompt.value = savedModel?.supportsNegativePrompt === false ? '' : saved.negativePrompt
  aspectRatio.value = saved.aspectRatio || '3:5'
  size.value = saved.size || 'XL'
  useCustomSize.value = saved.useCustomSize
  customWidth.value = saved.customWidth
  customHeight.value = saved.customHeight
  batchSize.value = saved.batchSize === 4 ? 4 : 1
  styleKey.value = savedModel?.supportsStyle && styles.value.some((item) => item.key === saved.styleKey)
    ? saved.styleKey
    : ''
  promptHelper.value = saved.promptHelper
  seedText.value = saved.seedText
  lockSeed.value = saved.lockSeed
  const modes = savedModel?.modes ?? []
  if (!modes.length) {
    mode.value = ''
  } else if (modes.includes(saved.mode)) {
    mode.value = saved.mode
  } else {
    mode.value = savedModel?.defaultMode && modes.includes(savedModel.defaultMode)
      ? savedModel.defaultMode
      : (modes[0] ?? '')
  }
  selectedLoras.value = saved.loras.map((item) => toSelectedLora(item))
}

function toSelectedLora(item: RememberedLora): SelectedLora {
  const weight = Number(item.weight)
  return {
    modelId: item.modelId || item.versionId,
    versionId: item.versionId,
    title: item.title,
    triggerWords: item.triggerWords ?? null,
    thumbnailUrl: item.thumbnailUrl ?? null,
    previewUrl: item.previewUrl ?? item.thumbnailUrl ?? null,
    loraBaseModelType: item.loraBaseModelType ?? null,
    loraBaseModelTypes: Array.isArray(item.loraBaseModelTypes) ? item.loraBaseModelTypes : [],
    weight: Number.isFinite(weight) ? Math.min(1, Math.max(0, weight)) : 0.7,
  }
}

function syncPromptCursor() {
  const el = promptInputRef.value
  if (!el) {
    return
  }
  lastPromptCursor.value = {
    start: el.selectionStart ?? prompt.value.length,
    end: el.selectionEnd ?? prompt.value.length,
  }
}

async function appendTriggerWords(words: string) {
  const extra = words.trim()
  if (!extra) {
    return
  }
  const raw = prompt.value
  const current = raw.trim()
  const lowerCurrent = current.toLowerCase()
  const lowerExtra = extra.toLowerCase()
  const parts = extra
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean)
  const alreadyPresent = lowerCurrent.includes(lowerExtra)
    || (parts.length > 0 && parts.every((p) => lowerCurrent.includes(p.toLowerCase())))

  if (alreadyPresent) {
    let updated = raw
    const escapedFull = extra.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const fullRegex = new RegExp(`(?:,\\s*)?${escapedFull}(?:\\s*,)?`, 'gi')
    if (fullRegex.test(updated)) {
      updated = updated.replace(fullRegex, (match) => (
        match.trim().startsWith(',') && match.trim().endsWith(',') ? ', ' : ''
      ))
    } else {
      for (const part of parts) {
        const escapedPart = part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        const partRegex = new RegExp(`(?:,\\s*)?${escapedPart}(?:\\s*,)?`, 'gi')
        updated = updated.replace(partRegex, (match) => (
          match.trim().startsWith(',') && match.trim().endsWith(',') ? ', ' : ''
        ))
      }
    }
    prompt.value = updated
      .replace(/,\s*,+/g, ', ')
      .replace(/^\s*,\s*|\s*,\s*$/g, '')
      .trim()
    triggerNotice.value = '已從 Prompt 移除 Trigger Words。'
    return
  }

  const cursor = lastPromptCursor.value
  const start = cursor ? Math.min(raw.length, Math.max(0, cursor.start)) : raw.length
  const end = cursor ? Math.min(raw.length, Math.max(start, cursor.end)) : raw.length
  const before = raw.slice(0, start)
  const after = raw.slice(end)

  let prefix = ''
  if (before.trim().length > 0 && !/[\n,]\s*$/.test(before)) {
    prefix = ', '
  } else if (/,$/.test(before)) {
    prefix = ' '
  }

  let suffix = ''
  if (after.trim().length > 0 && !/^\s*[\n,]/.test(after)) {
    suffix = ', '
  }

  const inserted = `${prefix}${extra}${suffix}`
  const next = `${before}${inserted}${after}`.slice(0, promptMax.value)
  const nextPos = Math.min(next.length, before.length + inserted.length)
  prompt.value = next
  lastPromptCursor.value = { start: nextPos, end: nextPos }
  triggerNotice.value = '已於游標位置插入 Trigger Words。'
  await nextTick()
  const el = promptInputRef.value
  if (el) {
    el.focus()
    el.setSelectionRange(nextPos, nextPos)
  }
}

function importBasket() {
  const text = readBasketPrompt()
  if (!text) {
    basketNotice.value = 'Prompt 籃是空的。請先在提示詞庫加入內容。'
    return
  }
  prompt.value = text.slice(0, promptMax.value)
  basketNotice.value = '已從 Prompt 籃帶入。'
}

function parsedSeed(): number | undefined {
  const raw = seedText.value.trim()
  if (!raw) {
    return undefined
  }
  if (!/^\d+$/.test(raw)) {
    throw new Error('seed 必須是 0 以上的整數')
  }
  const value = Number(raw)
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error('seed 超出範圍')
  }
  return value
}

function currentLorasSnapshot(): PixaiHistoryLora[] {
  return selectedLoras.value.map((item) => ({
    modelId: item.modelId,
    versionId: item.versionId,
    title: item.title,
    weight: item.weight,
    triggerWords: item.triggerWords,
    thumbnailUrl: item.thumbnailUrl,
    previewUrl: item.previewUrl,
    loraBaseModelType: item.loraBaseModelType,
    loraBaseModelTypes: item.loraBaseModelTypes,
  }))
}

function startGenerate() {
  if (!canGenerate.value) {
    return
  }
  const base = modelBaseType.value
  const blocked = selectedLoras.value.find((item) => item.loraBaseModelType && base && item.loraBaseModelType !== base)
  if (blocked) {
    error.value = `「${blocked.title}」與目前模型不相容，請先移除。`
    return
  }
  try {
    const seed = parsedSeed()
    const pixels = currentPixels.value
    const selectedRange = findRange(sizeRanges.value, size.value)
    const sendExactPixels = Boolean(
      pixels
      && pixels.width > 0
      && pixels.height > 0
      && (
        useCustomSize.value
        || (selectedRange && fitsRange(selectedRange, pixels.width, pixels.height))
      ),
    )
    if (useCustomSize.value && !customSizeValid.value) {
      throw new Error('自訂尺寸不符合這個模型的範圍或倍數')
    }
    pendingGenSnapshot.value = {
      prompt: prompt.value,
      negativePrompt: supportsNegative.value ? negativePrompt.value : '',
      modelVersionId: modelVersionId.value,
      aspectRatio: aspectRatio.value,
      size: size.value,
      useCustomSize: useCustomSize.value,
      customWidth: customWidth.value,
      customHeight: customHeight.value,
      mode: availableModes.value.length ? mode.value : '',
      batchSize: batchSize.value,
      styleKey: supportsStyle.value ? styleKey.value : '',
      promptHelper: promptHelper.value,
      loras: currentLorasSnapshot(),
    }
    void generate({
      prompt: prompt.value,
      negativePrompt: supportsNegative.value ? negativePrompt.value : undefined,
      aspectRatio: sendExactPixels ? undefined : aspectRatio.value,
      modelVersionId: modelVersionId.value,
      size: sendExactPixels ? undefined : legacySizeForRange(size.value),
      width: sendExactPixels ? pixels?.width : undefined,
      height: sendExactPixels ? pixels?.height : undefined,
      mode: availableModes.value.length ? mode.value : undefined,
      seed,
      batchSize: batchSize.value,
      styleKey: supportsStyle.value && styleKey.value ? styleKey.value : undefined,
      promptHelper: promptHelper.value,
      loras: selectedLoras.value.map((item) => ({ modelId: item.versionId, weight: item.weight })),
    })
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : '參數不正確'
  }
}

function toggleLockSeed() {
  if (!lockSeed.value && !seedText.value.trim() && lastSeed.value) {
    seedText.value = lastSeed.value
  }
  lockSeed.value = !lockSeed.value
}

function clearSeed() {
  seedText.value = ''
  lockSeed.value = false
}

function toggleSection(section: SettingsSection) {
  openSections.value[section] = !openSections.value[section]
}

function startBatchPublishMode() {
  const entry = displayedResult.value
  if (!entry || !entry.images.length) {
    return
  }
  const unpublished = displayedUnpublishedIds.value
  if (!unpublished.length) {
    basketNotice.value = '這組圖片已全部發布到畫廊。'
    return
  }
  if (entry.images.length === 1) {
    openPublishModal([unpublished[0]!])
    return
  }
  batchSelectMode.value = true
  batchSelectedIds.value = [unpublished[0]!]
}

function cancelBatchSelectMode() {
  batchSelectMode.value = false
  batchSelectedIds.value = []
}

function toggleBatchSelectId(artworkId: number) {
  if (batchSelectedIds.value.includes(artworkId)) {
    batchSelectedIds.value = batchSelectedIds.value.filter((id) => id !== artworkId)
  } else {
    batchSelectedIds.value = [...batchSelectedIds.value, artworkId]
  }
}

function openPublishModal(artworkIds: number[]) {
  if (!artworkIds.length) {
    return
  }
  publishTargetIds.value = [...artworkIds]
  const rawPrompt = displayedResult.value?.prompt?.trim() ?? ''
  publishTitle.value = rawPrompt
    ? rawPrompt.split(',').slice(0, 3).map((s) => s.trim()).filter(Boolean).join(', ').slice(0, 80)
    : 'PixAI 作品'
  publishDescription.value = ''
  publishTags.value = []
  publishTagInput.value = ''
  publishPrivate.value = false
  publishModalOpen.value = true
}

function closePublishModal() {
  if (publishSubmitting.value) {
    return
  }
  publishModalOpen.value = false
  publishTargetIds.value = []
}

function addPublishTag(raw: string) {
  const cleaned = raw.trim().replace(/^#+/, '').trim()
  if (!cleaned) {
    return
  }
  if (!publishTags.value.some((t) => t.toLowerCase() === cleaned.toLowerCase())) {
    publishTags.value = [...publishTags.value, cleaned]
  }
}

function commitPublishTagInput() {
  const value = publishTagInput.value.trim()
  if (!value) {
    return
  }
  for (const part of value.split(/[,，]/)) {
    addPublishTag(part)
  }
  publishTagInput.value = ''
}

function removePublishTag(tag: string) {
  publishTags.value = publishTags.value.filter((item) => item !== tag)
}

async function submitPublishModal() {
  const currentToken = token.value
  if (!currentToken || publishSubmitting.value || !publishTargetIds.value.length) {
    return
  }
  commitPublishTagInput()
  publishSubmitting.value = true
  error.value = ''
  const ids = [...publishTargetIds.value]
  let successCount = 0
  try {
    for (const artworkId of ids) {
      publishingIds.value = { ...publishingIds.value, [artworkId]: true }
      try {
        const updated = await publishPixaiHistoryArtwork(currentToken, artworkId, {
          title: publishTitle.value.trim() || undefined,
          description: publishDescription.value.trim() || undefined,
          tags: publishTags.value.length ? publishTags.value : undefined,
          isPublic: !publishPrivate.value,
        })
        sessionHistory.value = sessionHistory.value.map((entry) => ({
          ...entry,
          images: entry.images.map((img) => (img.artworkId === artworkId ? updated : img)),
        }))
        successCount += 1
      } finally {
        publishingIds.value = { ...publishingIds.value, [artworkId]: false }
      }
    }
    publishModalOpen.value = false
    publishTargetIds.value = []
    cancelBatchSelectMode()
    basketNotice.value = successCount > 1
      ? `發布成功！已將 ${successCount} 張作品存入畫廊。`
      : '發布成功！已存入畫廊。'
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : '發布失敗'
  } finally {
    publishSubmitting.value = false
  }
}

async function downloadAllBatchPng(entry: SessionHistoryItem) {
  if (downloadingAll.value || !entry.urls.length) {
    return
  }
  downloadingAll.value = true
  try {
    for (let i = 0; i < entry.urls.length; i += 1) {
      await downloadResultPng(entry, i)
    }
  } finally {
    downloadingAll.value = false
  }
}

function selectHistory(id: string) {
  cancelBatchSelectMode()
  selectedHistoryId.value = id
  const entry = sessionHistory.value.find((item) => item.id === id)
  if (entry) {
    void reuseBatchParams(entry)
  }
  if (typeof window !== 'undefined' && window.innerWidth <= 1100) {
    historyOpen.value = false
  }
}

function toggleHistory() {
  historyOpen.value = !historyOpen.value
}

</script>

<template>
  <article class="studio-app">
    <header class="studio-topbar">
      <div class="topbar-left">
        <RouterLink class="topbar-back" to="/admin">← 後台</RouterLink>
        <span class="topbar-divider" aria-hidden="true" />
        <h1 class="topbar-title">生圖工作台</h1>
        <button
          class="history-toggle-btn"
          :class="{ active: historyOpen }"
          type="button"
          :aria-expanded="historyOpen"
          aria-controls="pixai-history-drawer"
          @click="toggleHistory"
        >
          <span>歷史紀錄</span>
          <span v-if="sessionHistory.length" class="history-count">{{ sessionHistory.length }}</span>
        </button>
      </div>
      <div class="topbar-right">
        <span v-if="selectedModel" class="topbar-chip">
          {{ selectedModel.name }} · {{ sizeSummary }}
        </span>
        <nav class="topbar-nav" aria-label="快速前往">
          <RouterLink class="topbar-btn" to="/admin/comfyui">ComfyUI 工作台</RouterLink>
          <RouterLink class="topbar-btn" to="/analyze">圖片解析</RouterLink>
          <RouterLink class="topbar-btn" to="/profile">我的畫廊</RouterLink>
          <RouterLink class="topbar-btn" to="/prompts">提示詞庫</RouterLink>
        </nav>
      </div>
    </header>

    <div v-if="loadingModels" class="studio-state">
      <p class="notice">載入模型中…</p>
    </div>
    <div v-else-if="loadError" class="studio-state">
      <p class="notice error" role="alert">{{ loadError }}</p>
    </div>

    <form
      v-else
      class="studio-workspace"
      :class="{ 'history-open': historyOpen }"
      @submit.prevent="startGenerate"
    >
      <div
        v-if="historyOpen"
        class="history-backdrop"
        aria-hidden="true"
        @click="historyOpen = false"
      />

      <aside
        v-show="historyOpen"
        id="pixai-history-drawer"
        class="studio-history"
        :class="{ open: historyOpen }"
        aria-label="歷史紀錄"
      >
        <div class="history-head">
          <h2>歷史紀錄</h2>
          <button class="history-close" type="button" aria-label="關閉歷史紀錄" @click="historyOpen = false">✕</button>
        </div>
        <p class="hint">點擊縮圖可檢視並還原當時參數</p>
        <p v-if="!sessionHistory.length" class="history-empty">尚無生成紀錄</p>
        <ul v-else class="history-list">
          <li v-for="item in sessionHistory" :key="item.id">
            <button
              class="history-item"
              type="button"
              :class="{ on: selectedHistoryId === item.id }"
              :aria-pressed="selectedHistoryId === item.id"
              @click="selectHistory(item.id)"
            >
              <img :src="item.urls[0]" alt="本次生成縮圖">
              <span class="history-item-meta">
                <strong>{{ item.urls.length }} 張</strong>
                <small v-if="modelNameFor(item.modelVersionId)">{{ modelNameFor(item.modelVersionId) }}</small>
              </span>
            </button>
          </li>
        </ul>
      </aside>

      <section class="studio-center">
        <section class="studio-canvas" aria-label="生成結果">
          <div v-if="generating" class="canvas-empty">
            <span class="canvas-spinner" aria-hidden="true" />
            <p class="canvas-status">{{ statusText || '生成中…' }}</p>
          </div>
          <article v-else-if="displayedResult" class="batch-card" :class="{ single: displayedResult.urls.length === 1 }">
            <header class="batch-card-head">
              <div class="batch-head-left">
                <span class="batch-date">{{ formatBatchDate(displayedResult.createdAt) }}</span>
                <span
                  v-if="displayedDimensions && displayedDimensions.width > 0 && displayedDimensions.height > 0"
                  class="batch-dim"
                >
                  {{ displayedDimensions.width }}×{{ displayedDimensions.height }}
                </span>
              </div>
              <div class="batch-head-right">
                <span v-if="displayedResult.paidQuota != null" class="quota-pill">花用 {{ displayedResult.paidQuota }} 點</span>
                <span v-if="displayedResult.seed" class="seed-pill">Seed {{ displayedResult.seed }}</span>
              </div>
            </header>

            <div
              class="batch-strip"
              :class="{
                single: displayedResult.urls.length === 1,
                landscape: displayedIsLandscape,
              }"
              :style="{ '--strip-cols': displayedStripCols }"
            >
              <figure
                v-for="(url, index) in displayedResult.urls"
                :key="`${displayedResult.taskId}-${url}`"
                class="batch-tile"
                :class="{
                  'select-mode': batchSelectMode && displayedResult.images[index] && !displayedResult.images[index]?.published,
                  'is-selected': Boolean(displayedResult.images[index] && batchSelectedIds.includes(displayedResult.images[index]!.artworkId)),
                }"
              >
                <button
                  class="tile-media-btn"
                  type="button"
                  :title="batchSelectMode ? '點擊勾選／取消發布' : '點擊檢視大圖'"
                  @click="
                    batchSelectMode && displayedResult.images[index] && !displayedResult.images[index]?.published
                      ? toggleBatchSelectId(displayedResult.images[index]!.artworkId)
                      : openLightbox(index)
                  "
                >
                  <img :src="url" alt="PixAI 生成結果" loading="lazy">
                </button>

                <span
                  v-if="batchSelectMode && displayedResult.images[index] && !displayedResult.images[index]?.published"
                  class="tile-check-badge"
                  :class="{ checked: batchSelectedIds.includes(displayedResult.images[index]!.artworkId) }"
                  aria-hidden="true"
                >
                  {{ batchSelectedIds.includes(displayedResult.images[index]!.artworkId) ? '✓' : '' }}
                </span>

                <div v-if="!batchSelectMode" class="tile-top-actions">
                  <button
                    class="tile-icon-btn"
                    type="button"
                    :disabled="downloadingIndex === index || savingDownloadIndex === index"
                    :title="(downloadingIndex === index || savingDownloadIndex === index) ? '下載中…' : '下載 PNG'"
                    aria-label="下載 PNG"
                    @click.stop="downloadResultPng(displayedResult, index)"
                  >
                    <svg viewBox="0 0 16 16" aria-hidden="true">
                      <path d="M8 2.5v7.5m0 0-3-3m3 3 3-3M3 12.5h10" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
                    </svg>
                  </button>
                  <button
                    class="tile-icon-btn"
                    type="button"
                    title="開啟原圖"
                    aria-label="開啟原圖"
                    @click.stop="openOriginalImage(displayedResult, index)"
                  >
                    <svg viewBox="0 0 16 16" aria-hidden="true">
                      <path d="M6.5 3.5H4a1 1 0 0 0-1 1V12a1 1 0 0 0 1 1h7.5a1 1 0 0 0 1-1V9.5M9.5 3h3.5v3.5M13 3 7.5 8.5" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round" />
                    </svg>
                  </button>
                </div>

                <div
                  v-if="!batchSelectMode"
                  class="tile-bottom-bar"
                  :class="{ pinned: displayedResult.images[index]?.published || displayedResult.saving }"
                >
                  <button
                    v-if="displayedResult.images[index]"
                    class="tile-pill-btn"
                    :class="{ published: displayedResult.images[index]?.published }"
                    type="button"
                    :disabled="displayedResult.images[index]?.published || publishingIds[displayedResult.images[index]!.artworkId]"
                    @click.stop="openPublishModal([displayedResult.images[index]!.artworkId])"
                  >
                    {{
                      displayedResult.images[index]?.published
                        ? '✓ 已發布'
                        : (publishingIds[displayedResult.images[index]!.artworkId] ? '發布中…' : '發布到畫廊')
                    }}
                  </button>
                  <span v-else-if="displayedResult.saving" class="tile-pill-status">保存中…</span>
                </div>
              </figure>
            </div>

            <footer class="batch-card-foot">
              <div v-if="batchSelectMode" class="batch-foot-actions">
                <button class="reuse-btn" type="button" @click="cancelBatchSelectMode">取消</button>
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
                  v-if="displayedResult.images.length"
                  class="reuse-btn"
                  type="button"
                  :disabled="!displayedUnpublishedIds.length"
                  @click="startBatchPublishMode"
                >
                  <svg viewBox="0 0 16 16" aria-hidden="true">
                    <path d="M8 10.5V2.5m0 0-3 3m3-3 3 3M2.5 10.5v2a1 1 0 0 0 1 1h9a1 1 0 0 0 1-1v-2" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round" />
                  </svg>
                  <span>發布</span>
                </button>
                <button
                  class="reuse-btn"
                  type="button"
                  :disabled="!displayedResult.prompt && !displayedResult.seed"
                  @click="reuseBatchParams(displayedResult)"
                >
                  <svg viewBox="0 0 16 16" aria-hidden="true">
                    <path d="M5.5 3.5h-1A1.5 1.5 0 0 0 3 5v7.5A1.5 1.5 0 0 0 4.5 14h7a1.5 1.5 0 0 0 1.5-1.5V5a1.5 1.5 0 0 0-1.5-1.5h-1M6 2h4a.8.8 0 0 1 .8.8v1.4a.8.8 0 0 1-.8.8H6a.8.8 0 0 1-.8-.8V2.8A.8.8 0 0 1 6 2Z" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round" />
                  </svg>
                  <span>重用參數</span>
                </button>
                <button
                  class="reuse-btn"
                  type="button"
                  :disabled="downloadingAll"
                  @click="downloadAllBatchPng(displayedResult)"
                >
                  <svg viewBox="0 0 16 16" aria-hidden="true">
                    <path d="M8 2.5v7.5m0 0-3-3m3 3 3-3M3 12.5h10" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round" />
                  </svg>
                  <span>{{ downloadingAll ? '下載中…' : '全部下載' }}</span>
                </button>
              </div>
              <span class="batch-status-text">
                <template v-if="displayedResult.saving">正在保存至草稿…</template>
                <template v-else-if="displayedResult.images.length">
                  {{ displayedPublishedCount > 0 ? `已發布 ${displayedPublishedCount} / ${displayedResult.images.length} 張` : '草稿已保存 · 不會公開' }}
                </template>
              </span>
            </footer>
          </article>
          <div v-else class="canvas-empty">
            <p class="canvas-placeholder-title">畫布已就緒</p>
            <p class="hint">在下方輸入 Prompt 並點擊「生成圖片」，成果會顯示在這裡。</p>
          </div>
        </section>

        <div class="prompt-dock" aria-label="Prompt 輸入區">
          <p v-if="error" class="dock-notice error" role="alert">{{ error }}</p>
          <p v-else-if="basketNotice" class="dock-notice">{{ basketNotice }}</p>
          <div class="prompt-dock-card" :class="{ resizing: resizingPrompt }">
            <div
              class="prompt-resize-handle"
              role="separator"
              aria-orientation="horizontal"
              aria-label="上下拖曳調整提示詞輸入框高度（雙擊重設）"
              title="左鍵按住上下拖曳調整高度（雙擊重設）"
              @pointerdown="startPromptResize"
              @dblclick="resetPromptHeight"
            >
              <span class="prompt-resize-grip" aria-hidden="true" />
            </div>
            <div class="prompt-head">
              <div class="prompt-head-left">
                <label for="pixai-prompt-input">Prompt</label>
                <span class="prompt-counter">{{ prompt.length }} / {{ promptMax }}</span>
              </div>
              <div class="prompt-head-right">
                <div class="helper-switch" role="group" aria-label="PixAI 提示詞助手">
                  <span class="helper-label">提示詞助手</span>
                  <button
                    v-for="opt in PROMPT_HELPER_OPTIONS"
                    :key="opt.value"
                    class="helper-pill"
                    :class="{ active: promptHelper === opt.value }"
                    type="button"
                    :title="opt.hint"
                    :aria-pressed="promptHelper === opt.value"
                    @click="promptHelper = opt.value"
                  >
                    {{ opt.label }}
                  </button>
                </div>
                <div class="basket-row">
                  <button class="basket-mini-btn" type="button" @click="importBasket">從 Prompt 籃帶入</button>
                  <RouterLink class="basket-mini-link" to="/prompts">提示詞庫</RouterLink>
                </div>
              </div>
            </div>

            <textarea
              id="pixai-prompt-input"
              ref="promptInputRef"
              v-model="prompt"
              class="composer-textarea"
              :style="{ height: `${promptHeight}px` }"
              :maxlength="promptMax"
              placeholder="描述想生成的畫面…（Ctrl + Enter 快速生成）"
              @click="syncPromptCursor"
              @keyup="syncPromptCursor"
              @select="syncPromptCursor"
              @input="syncPromptCursor"
              @blur="syncPromptCursor"
              @keydown.ctrl.enter.prevent="startGenerate"
            />

            <div class="composer-footer">
              <div class="composer-footer-left">
                <input
                  v-if="supportsNegative"
                  v-model="negativePrompt"
                  class="negative-input"
                  type="text"
                  maxlength="4096"
                  placeholder="負向提示詞（可留空）"
                  aria-label="負向提示詞"
                >
                <span v-else class="composer-tip">此 Flash 模型無需負向提示詞 · Ctrl + Enter 送出</span>
              </div>
              <button
                class="generate-cta-btn"
                type="submit"
                :disabled="!canGenerate"
              >
                <span v-if="generating" class="send-spinner" aria-hidden="true" />
                <span>{{ generating ? (statusText || '生成中…') : '生成圖片' }}</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      <aside class="studio-settings" aria-label="模型與參數">
        <div ref="modelBarRef" class="model-top-bar" aria-label="模型設定">
          <div class="model-select-wrap">
            <span class="control-label">模型</span>
            <button
              class="studio-select-trigger model-trigger"
              :class="{ open: openMenu === 'model' }"
              type="button"
              :aria-expanded="openMenu === 'model'"
              @click="toggleMenu('model')"
            >
              <span class="model-cover-mini">
                <img
                  v-if="modelCoverUrl && !modelCoverBroken"
                  :src="modelCoverUrl"
                  :alt="selectedModel?.name || '模型封面'"
                  loading="lazy"
                  referrerpolicy="no-referrer"
                  @error="markModelCoverBroken"
                >
                <span v-else>AI</span>
              </span>
              <span class="trigger-main">
                <strong>{{ selectedModel?.name || '選擇模型' }}</strong>
                <span v-if="selectedModel?.family" class="family-badge">{{ selectedModel.family }}</span>
              </span>
              <svg class="select-chevron" viewBox="0 0 16 16" aria-hidden="true">
                <path d="M4.2 6.2 8 10l3.8-3.8" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
            </button>
            <div v-if="openMenu === 'model'" class="studio-popover" role="listbox" aria-label="選擇模型">
              <button
                v-for="item in models"
                :key="item.modelVersionId"
                class="popover-option"
                :class="{ active: item.modelVersionId === modelVersionId }"
                type="button"
                role="option"
                :aria-selected="item.modelVersionId === modelVersionId"
                @click="pickModel(item.modelVersionId)"
              >
                <span class="option-title">
                  <strong>{{ item.name }}</strong>
                  <span class="family-badge">{{ item.family }}</span>
                </span>
                <span v-if="item.modelVersionId === modelVersionId" class="option-check" aria-hidden="true">✓</span>
              </button>
            </div>
          </div>

          <div class="model-top-options">
            <div class="control-group">
              <span class="control-label">一次生成</span>
              <div class="segmented" role="group" aria-label="一次生成張數">
                <button
                  class="segmented-btn"
                  :class="{ active: batchSize === 1 }"
                  type="button"
                  :aria-pressed="batchSize === 1"
                  @click="batchSize = 1"
                >
                  1 張
                </button>
                <button
                  class="segmented-btn"
                  :class="{ active: batchSize === 4 }"
                  type="button"
                  :aria-pressed="batchSize === 4"
                  @click="batchSize = 4"
                >
                  4 張
                </button>
              </div>
            </div>

            <div v-if="supportsStyle" class="control-group style-select-wrap">
              <span class="control-label">風格預設</span>
              <button
                class="studio-select-trigger"
                :class="{ open: openMenu === 'style', filled: Boolean(styleKey) }"
                type="button"
                :aria-expanded="openMenu === 'style'"
                @click="toggleMenu('style')"
              >
                <span class="trigger-text">{{ selectedStyleLabel }}</span>
                <svg class="select-chevron" viewBox="0 0 16 16" aria-hidden="true">
                  <path d="M4.2 6.2 8 10l3.8-3.8" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
                </svg>
              </button>
              <div v-if="openMenu === 'style'" class="studio-popover style-popover" role="listbox" aria-label="選擇風格預設">
                <button
                  class="popover-option style-clear"
                  :class="{ active: !styleKey }"
                  type="button"
                  role="option"
                  :aria-selected="!styleKey"
                  @click="pickStyle('')"
                >
                  <span>不使用風格預設</span>
                  <span v-if="!styleKey" class="option-check" aria-hidden="true">✓</span>
                </button>
                <div class="style-grid">
                  <button
                    v-for="item in styles"
                    :key="item.key"
                    class="style-chip"
                    :class="{ active: item.key === styleKey }"
                    type="button"
                    role="option"
                    :aria-selected="item.key === styleKey"
                    @click="pickStyle(item.key)"
                  >
                    <span class="style-chip-label">{{ item.label }}</span>
                    <span v-if="item.key === styleKey" class="option-check" aria-hidden="true">✓</span>
                  </button>
                </div>
              </div>
            </div>

            <div v-if="availableModes.length" class="control-group">
              <span class="control-label">品質模式</span>
              <div class="segmented" role="group" aria-label="品質模式">
                <button
                  v-for="item in availableModes"
                  :key="item"
                  class="segmented-btn"
                  :class="{ active: mode === item }"
                  type="button"
                  :aria-pressed="mode === item"
                  @click="mode = item"
                >
                  {{ item }}
                </button>
              </div>
            </div>
          </div>
        </div>

        <section class="settings-section">
          <button
            class="section-toggle"
            type="button"
            :aria-expanded="openSections.size"
            @click="toggleSection('size')"
          >
            <span>尺寸</span>
            <small>{{ sizeSummary }}</small>
            <span class="caret" :class="{ open: openSections.size }" aria-hidden="true">▾</span>
          </button>
          <div v-show="openSections.size" class="section-body">
            <PixaiAspectRatioStage
              v-model:aspect-ratio="aspectRatio"
              v-model:size="size"
              v-model:use-custom-size="useCustomSize"
              v-model:custom-width="customWidth"
              v-model:custom-height="customHeight"
              :size-ranges="sizeRanges"
              :resolution-choices="resolutionChoices"
              :size-config-error="sizeConfigError"
              :membership-hint="membershipHint"
              compact
            />
            <p v-if="useCustomSize && !customSizeValid" class="notice error" role="alert">
              這個寬高目前不能用，請改成範圍內且符合倍數的整數。
            </p>
          </div>
        </section>

        <section class="settings-section">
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
            <PixaiLoraPicker
              v-model:selected="selectedLoras"
              :token="token"
              :model-version-id="modelVersionId"
              :model-base-type="modelBaseType"
              :current-prompt="prompt"
              :max-loras="MAX_LORAS"
              compact
              hide-heading
              @append-triggers="appendTriggerWords"
            />
            <p v-if="triggerNotice" class="hint">{{ triggerNotice }}</p>
          </div>
        </section>

        <div class="seed-compact" aria-label="Seed 設定">
          <span class="seed-compact-label">Seed</span>
          <input
            v-model="seedText"
            class="seed-compact-input"
            type="text"
            inputmode="numeric"
            placeholder="留空隨機"
            aria-label="Seed"
          >
          <button
            class="seed-mini-btn"
            :class="{ active: lockSeed }"
            type="button"
            :aria-pressed="lockSeed"
            :title="lockSeed ? '已鎖定 Seed（點擊解除）' : '鎖定 Seed'"
            @click="toggleLockSeed"
          >
            {{ lockSeed ? '已鎖定' : '鎖定' }}
          </button>
          <button
            class="seed-mini-btn"
            type="button"
            title="清除 Seed 恢復隨機"
            @click="clearSeed"
          >
            隨機
          </button>
        </div>
      </aside>
    </form>

    <Teleport to="body">
      <div
        v-if="lightboxItem"
        class="lightbox-overlay"
        role="dialog"
        aria-modal="true"
        aria-label="圖片檢視"
        @click.self="closeLightbox"
      >
        <div v-if="lightboxItem.total > 1" class="lightbox-rail" aria-label="同批縮圖">
          <button
            v-for="(thumbUrl, idx) in lightboxItem.entry.urls"
            :key="`${lightboxItem.entry.taskId}-rail-${idx}`"
            class="rail-thumb"
            :class="{ active: idx === lightboxItem.index }"
            type="button"
            :aria-label="`檢視第 ${idx + 1} 張`"
            @click="openLightbox(idx)"
          >
            <img :src="thumbUrl" :alt="`第 ${idx + 1} 張縮圖`">
          </button>
        </div>

        <div class="lightbox-stage" @click.self="closeLightbox">
          <div class="lightbox-toolbar">
            <button
              class="lb-icon-btn"
              type="button"
              :disabled="downloadingIndex === lightboxItem.index || savingDownloadIndex === lightboxItem.index"
              :title="(downloadingIndex === lightboxItem.index || savingDownloadIndex === lightboxItem.index) ? '下載中…' : '下載 PNG'"
              aria-label="下載 PNG"
              @click="downloadResultPng(lightboxItem.entry, lightboxItem.index)"
            >
              <svg viewBox="0 0 16 16" aria-hidden="true">
                <path d="M8 2.5v7.5m0 0-3-3m3 3 3-3M3 12.5h10" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
            </button>
            <button
              class="lb-icon-btn"
              type="button"
              title="新分頁開啟原圖"
              aria-label="新分頁開啟原圖"
              @click="openOriginalImage(lightboxItem.entry, lightboxItem.index)"
            >
              <svg viewBox="0 0 16 16" aria-hidden="true">
                <path d="M6.5 3.5H4a1 1 0 0 0-1 1V12a1 1 0 0 0 1 1h7.5a1 1 0 0 0 1-1V9.5M9.5 3h3.5v3.5M13 3 7.5 8.5" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
            </button>
            <button
              class="lb-icon-btn"
              type="button"
              title="關閉（Esc）"
              aria-label="關閉圖片檢視"
              @click="closeLightbox"
            >
              <svg viewBox="0 0 16 16" aria-hidden="true">
                <path d="M4 4l8 8M12 4l-8 8" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
              </svg>
            </button>
          </div>

          <img
            class="lightbox-image"
            :src="lightboxItem.displayUrl"
            alt="PixAI 大圖檢視"
          >

          <div v-if="lightboxItem.total > 1" class="lightbox-nav">
            <button
              class="lb-nav-btn"
              type="button"
              title="上一張（↑）"
              aria-label="上一張"
              @click="stepLightbox(-1)"
            >
              <svg viewBox="0 0 16 16" aria-hidden="true">
                <path d="M4.2 9.8 8 6l3.8 3.8" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
            </button>
            <button
              class="lb-nav-btn"
              type="button"
              title="下一張（↓）"
              aria-label="下一張"
              @click="stepLightbox(1)"
            >
              <svg viewBox="0 0 16 16" aria-hidden="true">
                <path d="M4.2 6.2 8 10l3.8-3.8" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
            </button>
          </div>
        </div>

        <aside class="lightbox-panel" aria-label="作品資訊">
          <div class="lb-panel-actions">
            <button
              v-if="lightboxItem.image"
              class="lb-primary-btn"
              :class="{ published: lightboxItem.image.published }"
              type="button"
              :disabled="lightboxItem.image.published || publishingIds[lightboxItem.image.artworkId]"
              @click="openPublishModal([lightboxItem.image.artworkId])"
            >
              {{
                lightboxItem.image.published
                  ? '✓ 已發布到畫廊'
                  : (publishingIds[lightboxItem.image.artworkId] ? '發布中…' : '發布到畫廊')
              }}
            </button>
            <button
              class="lb-secondary-btn"
              type="button"
              :disabled="!lightboxItem.entry.prompt && !lightboxItem.entry.seed"
              @click="reuseBatchParams(lightboxItem.entry); closeLightbox()"
            >
              重用參數
            </button>
          </div>

          <div v-if="lightboxItem.entry.prompt" class="lb-section">
            <div class="lb-section-head">
              <span>提示詞</span>
              <button
                class="lb-copy-btn"
                type="button"
                @click="copyField(lightboxItem.entry.prompt!, 'prompt')"
              >
                {{ copiedField === 'prompt' ? '已複製' : '複製' }}
              </button>
            </div>
            <p class="lb-prompt-text">{{ lightboxItem.entry.prompt }}</p>
          </div>

          <div v-if="lightboxItem.entry.rewrittenPrompt" class="lb-section">
            <div class="lb-section-head">
              <span>提示詞助手改寫後的提示詞</span>
              <button
                class="lb-copy-btn"
                type="button"
                @click="copyField(lightboxItem.entry.rewrittenPrompt!, 'rewritten')"
              >
                {{ copiedField === 'rewritten' ? '已複製' : '複製' }}
              </button>
            </div>
            <p class="lb-prompt-text">{{ lightboxItem.entry.rewrittenPrompt }}</p>
          </div>

          <div v-if="lightboxItem.entry.negativePrompt" class="lb-section">
            <div class="lb-section-head">
              <span>負向提示詞</span>
              <button
                class="lb-copy-btn"
                type="button"
                @click="copyField(lightboxItem.entry.negativePrompt!, 'negative')"
              >
                {{ copiedField === 'negative' ? '已複製' : '複製' }}
              </button>
            </div>
            <p class="lb-prompt-text muted">{{ lightboxItem.entry.negativePrompt }}</p>
          </div>

          <dl class="lb-meta-grid">
            <div v-if="lightboxItem.width && lightboxItem.height" class="lb-meta-item">
              <dt>尺寸</dt>
              <dd>{{ lightboxItem.width }} × {{ lightboxItem.height }}</dd>
            </div>
            <div v-if="lightboxItem.entry.paidQuota != null" class="lb-meta-item">
              <dt>花費點數</dt>
              <dd>{{ lightboxItem.entry.paidQuota }}</dd>
            </div>
            <div v-if="lightboxItem.entry.seed" class="lb-meta-item full">
              <dt>Seed</dt>
              <dd class="lb-meta-copy">
                <span>{{ lightboxItem.entry.seed }}</span>
                <button
                  class="lb-copy-btn"
                  type="button"
                  @click="copyField(lightboxItem.entry.seed!, 'seed')"
                >
                  {{ copiedField === 'seed' ? '已複製' : '複製' }}
                </button>
              </dd>
            </div>
            <div class="lb-meta-item full">
              <dt>任務 ID</dt>
              <dd class="lb-meta-copy">
                <span class="mono">{{ lightboxItem.entry.taskId }}</span>
                <button
                  class="lb-copy-btn"
                  type="button"
                  @click="copyField(lightboxItem.entry.taskId, 'taskId')"
                >
                  {{ copiedField === 'taskId' ? '已複製' : '複製' }}
                </button>
              </dd>
            </div>
            <div class="lb-meta-item full">
              <dt>生成時間</dt>
              <dd>{{ formatBatchDate(lightboxItem.entry.createdAt) }}</dd>
            </div>
          </dl>
        </aside>
      </div>
    </Teleport>

    <Teleport to="body">
      <div
        v-if="publishModalOpen"
        class="publish-overlay"
        role="dialog"
        aria-modal="true"
        aria-label="發布設定"
        @click.self="closePublishModal"
      >
        <form class="publish-dialog" @submit.prevent="submitPublishModal">
          <header class="publish-head">
            <h3>發布設定（{{ publishTargetIds.length }} 張）</h3>
            <button
              class="publish-close-btn"
              type="button"
              :disabled="publishSubmitting"
              aria-label="關閉發布設定"
              @click="closePublishModal"
            >
              ✕
            </button>
          </header>

          <div class="publish-body">
            <div v-if="publishPreviewItems.length" class="publish-thumbs">
              <img
                v-for="item in publishPreviewItems"
                :key="item.artworkId"
                :src="item.thumb"
                alt="待發布縮圖"
              >
            </div>

            <label class="publish-field">
              <span>標題</span>
              <input
                v-model="publishTitle"
                type="text"
                maxlength="160"
                placeholder="輸入作品標題…"
              >
            </label>

            <label class="publish-field">
              <span>描述</span>
              <textarea
                v-model="publishDescription"
                rows="3"
                maxlength="2000"
                placeholder="為你的作品補充描述或創作筆記（可留空）"
              />
            </label>

            <div class="publish-field">
              <span>標籤</span>
              <div class="publish-tag-box">
                <span v-for="tag in publishTags" :key="tag" class="publish-tag-chip">
                  {{ tag }}
                  <button type="button" aria-label="移除標籤" @click="removePublishTag(tag)">×</button>
                </span>
                <input
                  v-model="publishTagInput"
                  type="text"
                  placeholder="輸入標籤後按 Enter…"
                  @keydown.enter.prevent="commitPublishTagInput"
                >
              </div>
              <div v-if="publishRecommendedTags.length" class="publish-rec-wrap">
                <small>從 Prompt 推薦</small>
                <div class="publish-rec-chips">
                  <button
                    v-for="tag in publishRecommendedTags"
                    :key="tag"
                    class="publish-rec-chip"
                    type="button"
                    @click="addPublishTag(tag)"
                  >
                    + {{ tag }}
                  </button>
                </div>
              </div>
            </div>

            <label class="publish-check-row">
              <input v-model="publishPrivate" type="checkbox">
              <span>
                <strong>非公開</strong>
                <small>勾選後僅自己可在「我的畫廊」看到，不會顯示在公開探索畫廊。</small>
              </span>
            </label>
          </div>

          <footer class="publish-foot">
            <button
              class="publish-submit-btn"
              type="submit"
              :disabled="publishSubmitting"
            >
              {{ publishSubmitting ? '發布中…' : '發布' }}
            </button>
          </footer>
        </form>
      </div>
    </Teleport>
  </article>
</template>

<style scoped>
.studio-app {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100dvh;
  overflow: hidden;
  background: #0a0a0c;
  color: var(--color-text);
}

/* 1. 精簡單行頂部導覽列 (50px) */
.studio-topbar {
  flex: 0 0 50px;
  height: 50px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0 1rem;
  background: #101014;
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
}

.topbar-left,
.topbar-right {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  min-width: 0;
}

.topbar-back,
.topbar-link {
  color: var(--color-text-muted);
  font-size: 0.8rem;
  text-decoration: none;
  padding: 0.3rem 0.55rem;
  border-radius: 6px;
  transition: background-color 130ms ease, color 130ms ease;
}

.topbar-back:hover,
.topbar-link:hover {
  background: #1c1c21;
  color: var(--color-heading);
}

.topbar-divider {
  width: 1px;
  height: 16px;
  background: rgba(255, 255, 255, 0.1);
}

.topbar-title {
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

.history-count {
  padding: 0.04rem 0.38rem;
  border-radius: 999px;
  background: rgba(212, 175, 55, 0.22);
  color: var(--color-accent);
  font-size: 0.7rem;
  font-variant-numeric: tabular-nums;
}

.topbar-chip {
  padding: 0.24rem 0.65rem;
  border-radius: 999px;
  background: #1c1c21;
  color: var(--color-text-muted);
  font-size: 0.75rem;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 24rem;
}

.topbar-nav {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
}

.topbar-btn {
  display: inline-flex;
  align-items: center;
  padding: 0.3rem 0.68rem;
  border-radius: 6px;
  background: #1c1c21;
  color: var(--color-text);
  font-size: 0.78rem;
  font-weight: 500;
  text-decoration: none;
  white-space: nowrap;
  transition: background-color 130ms ease, color 130ms ease;
}

.topbar-btn:hover {
  background: #272730;
  color: var(--color-heading);
}

.studio-state {
  flex: 1;
  display: grid;
  place-items: center;
  background: #0a0a0c;
}

/* 2. 主工作區：去框線、以背景明度分層 */
.studio-workspace {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  overflow: hidden;
  position: relative;
}

.history-backdrop {
  display: none;
}

/* 左側歷史紀錄側欄 (#0F0F12) */
.studio-history {
  flex: 0 0 196px;
  width: 196px;
  height: 100%;
  overflow-y: auto;
  padding: 0.75rem;
  background: #0f0f12;
  border-right: 1px solid rgba(255, 255, 255, 0.05);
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
  margin-bottom: 0.35rem;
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
  color: var(--color-text-muted);
  font-size: 0.85rem;
  padding: 0.2rem 0.35rem;
  border-radius: 4px;
  cursor: pointer;
}

.history-close:hover {
  background: #1c1c21;
  color: var(--color-heading);
}

.history-empty {
  margin: 0.5rem 0 0;
  color: var(--color-text-muted);
  font-size: 0.78rem;
}

.history-list {
  display: grid;
  gap: 0.5rem;
  margin: 0.55rem 0 0;
  padding: 0;
  list-style: none;
}

.history-item {
  display: grid;
  gap: 0.28rem;
  width: 100%;
  padding: 0.3rem;
  border: 0;
  border-radius: 7px;
  background: #1c1c21;
  color: var(--color-text-muted);
  font-size: 0.72rem;
  cursor: pointer;
  transition: background-color 130ms ease, box-shadow 130ms ease;
}

.history-item img {
  display: block;
  width: 100%;
  aspect-ratio: 1;
  object-fit: cover;
  border-radius: 5px;
  background: #0a0a0c;
}

.history-item.on {
  box-shadow: inset 0 0 0 1.5px var(--color-accent);
  color: var(--color-heading);
}

.history-item-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.3rem;
  min-width: 0;
  padding: 0 0.1rem;
}

.history-item-meta strong {
  flex: 0 0 auto;
  font-weight: 600;
}

.history-item-meta small {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--color-text-muted);
  font-size: 0.66rem;
}

/* 中央畫布 + 置底 Prompt Composer (#0A0A0C) */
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
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 1rem 1.35rem 0.75rem;
  scrollbar-width: none;
  -ms-overflow-style: none;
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
  text-align: center;
}

.canvas-placeholder-title {
  margin: 0;
  color: var(--color-heading);
  font-size: 0.98rem;
  font-weight: 600;
}

.canvas-status {
  margin: 0;
  color: var(--color-accent);
  font-size: 0.88rem;
}

.canvas-spinner,
.send-spinner {
  display: inline-block;
  border-radius: 999px;
  border: 2px solid rgba(255, 255, 255, 0.25);
  border-top-color: currentColor;
  animation: studio-spin 0.8s linear infinite;
}

.canvas-spinner {
  width: 1.8rem;
  height: 1.8rem;
  color: var(--color-accent);
}

.send-spinner {
  width: 0.95rem;
  height: 0.95rem;
}

@keyframes studio-spin {
  to {
    transform: rotate(360deg);
  }
}

.batch-card {
  width: 100%;
  max-width: 68rem;
  margin: auto 0;
  display: grid;
  gap: 0.65rem;
  padding: 0.75rem 0.85rem 0.7rem;
  border-radius: 14px;
  background: #131316;
}

.batch-card.single {
  max-width: 34rem;
}

.batch-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 0.45rem;
}

.batch-head-left,
.batch-head-right {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.batch-date {
  color: var(--color-text-muted);
  font-size: 0.76rem;
}

.batch-dim {
  padding: 0.12rem 0.45rem;
  border-radius: 999px;
  background: #1c1c21;
  color: var(--color-text-muted);
  font-size: 0.7rem;
  font-variant-numeric: tabular-nums;
}

.quota-pill,
.seed-pill {
  padding: 0.14rem 0.5rem;
  border-radius: 999px;
  background: #1c1c21;
  color: var(--color-text-muted);
  font-size: 0.71rem;
  font-variant-numeric: tabular-nums;
}

.quota-pill {
  color: var(--color-accent);
}

.batch-strip {
  display: grid;
  grid-template-columns: repeat(var(--strip-cols, 4), minmax(0, 1fr));
  gap: 0.55rem;
  width: 100%;
  align-items: start;
}

.batch-strip.single {
  grid-template-columns: minmax(0, 1fr);
}

.batch-tile {
  position: relative;
  margin: 0;
  border-radius: 10px;
  overflow: hidden;
  background: #1c1c21;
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

.batch-tile img {
  display: block;
  width: 100%;
  height: auto;
  object-fit: cover;
  transition: transform 180ms ease;
}

.batch-strip.single .batch-tile img {
  max-height: 54vh;
  width: 100%;
  object-fit: contain;
  background: #0a0a0c;
}

.batch-tile:hover img {
  transform: scale(1.015);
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
  padding: 0;
  border: 0;
  border-radius: 999px;
  background: rgba(15, 15, 18, 0.68);
  backdrop-filter: blur(6px);
  color: #f4f1ea;
  text-decoration: none;
  cursor: pointer;
  transition: background-color 130ms ease, transform 130ms ease;
}

.tile-icon-btn:hover:not(:disabled) {
  background: rgba(28, 28, 36, 0.9);
  transform: translateY(-1px);
}

.tile-icon-btn:disabled {
  opacity: 0.5;
  cursor: wait;
}

.tile-icon-btn svg {
  width: 0.92rem;
  height: 0.92rem;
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

.tile-bottom-bar.pinned,
.batch-tile:hover .tile-bottom-bar,
.batch-tile:focus-within .tile-bottom-bar {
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

.batch-card-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 0.5rem 0.6rem;
  padding-top: 0.1rem;
}

.batch-foot-actions {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.batch-publish-confirm {
  padding: 0.34rem 0.85rem;
  border: 0;
  border-radius: 8px;
  background: var(--color-accent);
  color: #141210;
  font-size: 0.78rem;
  font-weight: 700;
  cursor: pointer;
}

.batch-publish-confirm:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.batch-tile.select-mode {
  cursor: pointer;
}

.batch-tile.is-selected {
  box-shadow: 0 0 0 2px var(--color-accent);
}

.tile-check-badge {
  position: absolute;
  top: 0.5rem;
  left: 0.5rem;
  width: 1.45rem;
  height: 1.45rem;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 6px;
  border: 1.5px solid rgba(255, 255, 255, 0.75);
  background: rgba(15, 15, 18, 0.65);
  color: #141210;
  font-size: 0.82rem;
  font-weight: 800;
  pointer-events: none;
}

.tile-check-badge.checked {
  border-color: var(--color-accent);
  background: var(--color-accent);
}

/* 發布設定 Modal */
.publish-overlay {
  position: fixed;
  inset: 0;
  z-index: 160;
  display: grid;
  place-items: center;
  padding: 1rem;
  background: rgba(8, 8, 11, 0.78);
  backdrop-filter: blur(8px);
}

.publish-dialog {
  width: min(520px, 100%);
  max-height: 88dvh;
  display: flex;
  flex-direction: column;
  border-radius: 16px;
  background: #16161b;
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.72), 0 0 0 1px rgba(255, 255, 255, 0.08);
  color: var(--color-text);
  overflow: hidden;
}

.publish-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0.9rem 1.15rem;
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
}

.publish-head h3 {
  margin: 0;
  color: var(--color-heading);
  font-size: 0.96rem;
  font-weight: 600;
}

.publish-close-btn {
  width: 1.9rem;
  height: 1.9rem;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--color-text-muted);
  font-size: 0.95rem;
  cursor: pointer;
}

.publish-close-btn:hover {
  background: rgba(255, 255, 255, 0.08);
  color: var(--color-heading);
}

.publish-body {
  flex: 1 1 auto;
  overflow-y: auto;
  display: grid;
  gap: 0.85rem;
  padding: 1rem 1.15rem;
  scrollbar-width: none;
}

.publish-body::-webkit-scrollbar {
  display: none;
}

.publish-thumbs {
  display: flex;
  gap: 0.45rem;
  overflow-x: auto;
}

.publish-thumbs img {
  width: 56px;
  height: 76px;
  border-radius: 8px;
  object-fit: cover;
  background: #0d0d10;
}

.publish-field {
  display: grid;
  gap: 0.35rem;
}

.publish-field > span {
  color: var(--color-heading);
  font-size: 0.8rem;
  font-weight: 600;
}

.publish-field input[type='text'],
.publish-field textarea {
  width: 100%;
  padding: 0.52rem 0.7rem;
  border: 0;
  border-radius: 9px;
  background: #202028;
  color: var(--color-text);
  font-size: 0.84rem;
  line-height: 1.45;
  resize: vertical;
}

.publish-field input[type='text']:focus,
.publish-field textarea:focus {
  outline: none;
  box-shadow: inset 0 0 0 1.5px rgba(212, 175, 55, 0.55);
}

.publish-tag-box {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.35rem;
  padding: 0.4rem 0.55rem;
  border-radius: 9px;
  background: #202028;
}

.publish-tag-box input {
  flex: 1 1 8rem;
  min-width: 6rem;
  padding: 0.16rem 0.25rem;
  border: 0;
  background: transparent;
  color: var(--color-text);
  font-size: 0.8rem;
}

.publish-tag-box input:focus {
  outline: none;
}

.publish-tag-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.28rem;
  padding: 0.16rem 0.48rem;
  border-radius: 999px;
  background: rgba(212, 175, 55, 0.18);
  color: var(--color-accent);
  font-size: 0.74rem;
}

.publish-tag-chip button {
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  cursor: pointer;
}

.publish-rec-wrap {
  display: grid;
  gap: 0.3rem;
  margin-top: 0.15rem;
}

.publish-rec-wrap small {
  color: var(--color-text-muted);
  font-size: 0.71rem;
}

.publish-rec-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.3rem;
}

.publish-rec-chip {
  padding: 0.18rem 0.5rem;
  border: 0;
  border-radius: 999px;
  background: #22222b;
  color: var(--color-text-muted);
  font-size: 0.72rem;
  cursor: pointer;
  transition: background-color 120ms ease, color 120ms ease;
}

.publish-rec-chip:hover {
  background: #2d2d39;
  color: var(--color-heading);
}

.publish-check-row {
  display: flex;
  align-items: flex-start;
  gap: 0.55rem;
  padding: 0.55rem 0.7rem;
  border-radius: 9px;
  background: #1c1c23;
  cursor: pointer;
}

.publish-check-row input {
  margin-top: 0.18rem;
  accent-color: #d4af37;
}

.publish-check-row span {
  display: grid;
  gap: 0.12rem;
}

.publish-check-row strong {
  color: var(--color-heading);
  font-size: 0.82rem;
  font-weight: 600;
}

.publish-check-row small {
  color: var(--color-text-muted);
  font-size: 0.73rem;
}

.publish-foot {
  padding: 0.8rem 1.15rem;
  border-top: 1px solid rgba(255, 255, 255, 0.06);
}

.publish-submit-btn {
  width: 100%;
  height: 2.55rem;
  border: 0;
  border-radius: 10px;
  background: linear-gradient(135deg, #e5be70 0%, #c89543 100%);
  color: #141210;
  font-size: 0.9rem;
  font-weight: 700;
  cursor: pointer;
  transition: filter 130ms ease, opacity 130ms ease;
}

.publish-submit-btn:hover:not(:disabled) {
  filter: brightness(1.06);
}

.publish-submit-btn:disabled {
  opacity: 0.5;
  cursor: wait;
}

.reuse-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.32rem 0.68rem;
  border: 0;
  border-radius: 8px;
  background: #1c1c21;
  color: var(--color-text);
  font-size: 0.76rem;
  cursor: pointer;
  transition: background-color 130ms ease, color 130ms ease;
}

.reuse-btn:hover:not(:disabled) {
  background: #272730;
  color: var(--color-heading);
}

.reuse-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.reuse-btn svg {
  width: 0.88rem;
  height: 0.88rem;
}

.batch-status-text {
  color: var(--color-text-muted);
  font-size: 0.73rem;
}

@media (max-width: 760px) {
  .batch-strip:not(.single) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .tile-top-actions,
  .tile-bottom-bar {
    opacity: 1;
    pointer-events: auto;
  }
}

/* 4. 強化主操作區：加高 Prompt + 醒目寬版「生成圖片」主按鈕 */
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
  padding: 0.3rem 0.85rem 0.75rem;
  border-radius: 14px;
  background: #15151a;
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
  flex-wrap: wrap;
  gap: 0.45rem 0.65rem;
}

.prompt-head-left {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  color: var(--color-heading);
  font-size: 0.82rem;
  font-weight: 600;
}

.prompt-head-right {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.55rem;
}

.helper-switch {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 2px 3px 2px 0.45rem;
  border-radius: 7px;
  background: #1c1c21;
}

.helper-label {
  margin-right: 0.2rem;
  color: var(--color-text-muted);
  font-size: 0.7rem;
  white-space: nowrap;
}

.helper-pill {
  padding: 0.16rem 0.45rem;
  border: 0;
  border-radius: 5px;
  background: transparent;
  color: var(--color-text-muted);
  font-size: 0.71rem;
  font-weight: 500;
  cursor: pointer;
  transition: background-color 120ms ease, color 120ms ease;
}

.helper-pill:hover {
  color: var(--color-heading);
}

.helper-pill.active {
  background: rgba(212, 175, 55, 0.2);
  color: var(--color-accent);
  font-weight: 600;
}

.prompt-counter {
  color: var(--color-text-muted);
  font-size: 0.72rem;
  font-weight: 400;
  font-variant-numeric: tabular-nums;
}

.basket-row {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
}

.basket-mini-btn {
  padding: 0.22rem 0.58rem;
  border: 0;
  border-radius: 6px;
  background: #1c1c21;
  color: var(--color-text);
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
  padding: 0.65rem 0.75rem;
  border: 0;
  border-radius: 10px;
  background: #1c1c21;
  color: var(--color-text);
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

.negative-input {
  width: 100%;
  padding: 0.42rem 0.65rem;
  border: 0;
  border-radius: 8px;
  background: #1c1c21;
  color: var(--color-text);
  font-size: 0.78rem;
}

.negative-input:focus {
  outline: none;
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.22);
}

.composer-tip {
  color: var(--color-text-muted);
  font-size: 0.74rem;
}

.generate-cta-btn {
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
  background: linear-gradient(135deg, #e5be70 0%, #c89543 100%);
  color: #141210;
  font-size: 0.9rem;
  font-weight: 700;
  letter-spacing: 0.03em;
  cursor: pointer;
  box-shadow: 0 4px 16px rgba(212, 175, 55, 0.28);
  transition: transform 120ms ease, filter 120ms ease, opacity 120ms ease;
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

/* 3. 右側參數欄 (固定 344px，#131316，獨立隱形捲動，緊湊密度) */
.studio-settings {
  flex: 0 0 344px;
  width: 344px;
  height: 100%;
  overflow-y: auto;
  padding: 0.75rem 0.8rem 1rem;
  background: #131316;
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
  scrollbar-width: none;
  -ms-overflow-style: none;
}

.studio-settings::-webkit-scrollbar {
  display: none;
}

.model-top-bar {
  display: grid;
  gap: 0.55rem;
  padding: 0;
  background: transparent;
}

.control-group,
.model-select-wrap {
  position: relative;
  display: grid;
  gap: 0.25rem;
  min-width: 0;
}

.control-label {
  color: var(--color-text-muted);
  font-size: 0.72rem;
  font-weight: 500;
  letter-spacing: 0.03em;
}

.studio-select-trigger {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  width: 100%;
  min-height: 2.35rem;
  padding: 0.32rem 0.6rem;
  border: 0;
  border-radius: 8px;
  background: #1c1c21;
  color: var(--color-text);
  font-size: 0.84rem;
  text-align: left;
  cursor: pointer;
  transition: background-color 130ms ease, box-shadow 130ms ease;
}

.studio-select-trigger:hover {
  background: #24242b;
}

.studio-select-trigger.open,
.studio-select-trigger.filled {
  box-shadow: inset 0 0 0 1px rgba(212, 175, 55, 0.55);
}

.model-trigger {
  padding-left: 0.4rem;
}

.model-cover-mini {
  flex: 0 0 1.85rem;
  width: 1.85rem;
  height: 1.85rem;
  border-radius: 5px;
  overflow: hidden;
  display: grid;
  place-items: center;
  background: #0a0a0c;
  color: var(--color-text-muted);
  font-size: 0.66rem;
  font-weight: 700;
}

.model-cover-mini img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.trigger-main {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  flex: 1 1 auto;
  min-width: 0;
}

.trigger-main strong {
  color: var(--color-heading);
  font-size: 0.84rem;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.trigger-text {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--color-heading);
  font-size: 0.82rem;
}

.family-badge {
  flex: 0 0 auto;
  padding: 0.06rem 0.36rem;
  border-radius: 999px;
  background: rgba(212, 175, 55, 0.14);
  color: var(--color-accent);
  font-size: 0.65rem;
  font-weight: 600;
}

.select-chevron {
  flex: 0 0 0.95rem;
  width: 0.95rem;
  height: 0.95rem;
  color: var(--color-text-muted);
  transition: transform 150ms ease, color 150ms ease;
}

.studio-select-trigger.open .select-chevron {
  transform: rotate(180deg);
  color: var(--color-accent);
}

.studio-popover {
  position: absolute;
  top: calc(100% + 0.3rem);
  left: 0;
  right: 0;
  z-index: 30;
  display: grid;
  gap: 0.18rem;
  padding: 0.35rem;
  border-radius: 10px;
  background: #1c1c22;
  box-shadow: 0 14px 36px rgba(0, 0, 0, 0.72), 0 0 0 1px rgba(255, 255, 255, 0.08);
}

.popover-option {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  width: 100%;
  padding: 0.45rem 0.55rem;
  border-radius: 6px;
  border: 0;
  background: transparent;
  color: var(--color-text);
  font-size: 0.82rem;
  text-align: left;
  cursor: pointer;
}

.popover-option:hover {
  background: #26262f;
}

.popover-option.active {
  background: rgba(212, 175, 55, 0.16);
  color: var(--color-heading);
}

.option-title {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
}

.option-title strong {
  font-weight: 500;
}

.option-check {
  color: var(--color-accent);
  font-weight: 700;
}

.style-popover {
  max-height: 16rem;
  overflow-y: auto;
  padding: 0.4rem;
  scrollbar-width: none;
}

.style-popover::-webkit-scrollbar {
  display: none;
}

.style-clear {
  margin-bottom: 0.12rem;
  font-size: 0.8rem;
}

.style-grid {
  display: grid;
  grid-template-columns: 1fr;
  gap: 0.16rem;
}

.style-chip {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  width: 100%;
  padding: 0.44rem 0.55rem;
  border-radius: 6px;
  border: 0;
  background: transparent;
  color: var(--color-text);
  font-size: 0.8rem;
  text-align: left;
  cursor: pointer;
}

.style-chip-label {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.style-chip:hover {
  background: #26262f;
  color: var(--color-heading);
}

.style-chip.active {
  background: rgba(212, 175, 55, 0.16);
  color: var(--color-heading);
  font-weight: 500;
}

.model-top-options {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: 0.5rem;
  align-items: end;
}

.segmented {
  display: inline-flex;
  padding: 3px;
  border-radius: 8px;
  background: #1c1c21;
  gap: 3px;
}

.segmented-btn {
  min-width: 2.9rem;
  padding: 0.36rem 0.58rem;
  border-radius: 6px;
  border: 0;
  background: transparent;
  color: var(--color-text-muted);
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

/* 去框線化右側區段 */
.settings-section {
  padding-top: 0.5rem;
  border-top: 1px solid rgba(255, 255, 255, 0.06);
}

.section-toggle {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  gap: 0.45rem;
  align-items: center;
  width: 100%;
  padding: 0.25rem 0 0.45rem;
  border: 0;
  background: transparent;
  color: var(--color-heading);
  font-size: 0.84rem;
  font-weight: 600;
  text-align: left;
  cursor: pointer;
}

.section-toggle small {
  overflow: hidden;
  color: var(--color-text-muted);
  font-size: 0.73rem;
  font-weight: 400;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.caret {
  color: var(--color-text-muted);
  transition: transform 0.16s ease;
}

.caret.open {
  transform: rotate(180deg);
}

.section-body {
  padding: 0;
}

.seed-compact {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  padding-top: 0.55rem;
  border-top: 1px solid rgba(255, 255, 255, 0.06);
}

.seed-compact-label {
  flex: 0 0 auto;
  color: var(--color-text-muted);
  font-size: 0.76rem;
  font-weight: 500;
}

.seed-compact-input {
  flex: 1 1 auto;
  min-width: 0;
  padding: 0.36rem 0.55rem;
  border: 0;
  border-radius: 7px;
  background: #1c1c21;
  color: var(--color-text);
  font-size: 0.8rem;
}

.seed-compact-input:focus {
  outline: none;
  box-shadow: inset 0 0 0 1px rgba(212, 175, 55, 0.5);
}

.seed-mini-btn {
  flex: 0 0 auto;
  padding: 0.36rem 0.55rem;
  border: 0;
  border-radius: 7px;
  background: #1c1c21;
  color: var(--color-text-muted);
  font-size: 0.74rem;
  cursor: pointer;
  transition: background-color 120ms ease, color 120ms ease;
}

.seed-mini-btn:hover {
  background: #26262e;
  color: var(--color-heading);
}

.seed-mini-btn.active {
  background: rgba(212, 175, 55, 0.2);
  color: var(--color-accent);
  font-weight: 600;
}

.hint {
  margin: 0;
  color: var(--color-text-muted);
  font-size: 0.76rem;
}

.notice {
  margin: 0.45rem 0 0;
  color: var(--color-accent);
  font-size: 0.82rem;
}

.notice.error {
  color: #ff9b8e;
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

/* 響應式：小螢幕改為抽屜式歷史紀錄與自然捲動 */
@media (max-width: 1024px) {
  .studio-app {
    height: auto;
    min-height: 100dvh;
    overflow: visible;
  }

  :global(html.pixai-no-scrollbar),
  :global(html.pixai-no-scrollbar body) {
    overflow: auto;
  }

  .topbar-chip {
    display: none;
  }

  .studio-workspace {
    flex-direction: column;
    overflow: visible;
  }

  .history-backdrop {
    display: block;
    position: fixed;
    inset: 0;
    z-index: 40;
    background: rgba(0, 0, 0, 0.6);
  }

  .studio-history {
    position: fixed;
    top: 0;
    left: 0;
    bottom: 0;
    z-index: 50;
    width: min(260px, 82vw);
    box-shadow: 8px 0 28px rgba(0, 0, 0, 0.65);
  }

  .studio-center {
    height: auto;
    overflow: visible;
  }

  .studio-canvas {
    min-height: 16rem;
    overflow: visible;
  }

  .studio-settings {
    flex: none;
    width: 100%;
    height: auto;
    overflow: visible;
  }
}

/* 大圖檢視 Lightbox（對齊 PixAI 檢視器風格） */
.lightbox-overlay {
  position: fixed;
  inset: 0;
  z-index: 120;
  display: flex;
  background: rgba(8, 8, 11, 0.88);
  backdrop-filter: blur(10px);
  color: var(--color-text);
}

.lightbox-rail {
  flex: 0 0 74px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  padding: 1rem 0.65rem;
  overflow-y: auto;
  scrollbar-width: none;
}

.lightbox-rail::-webkit-scrollbar {
  display: none;
}

.rail-thumb {
  width: 52px;
  height: 52px;
  padding: 0;
  border: 2px solid transparent;
  border-radius: 9px;
  overflow: hidden;
  background: #1c1c21;
  opacity: 0.55;
  cursor: pointer;
  transition: opacity 130ms ease, border-color 130ms ease, transform 130ms ease;
}

.rail-thumb:hover {
  opacity: 0.9;
}

.rail-thumb.active {
  opacity: 1;
  border-color: #f4f1ea;
  transform: scale(1.04);
}

.rail-thumb img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.lightbox-stage {
  position: relative;
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1.5rem 3.5rem 1.5rem 1.5rem;
}

.lightbox-image {
  display: block;
  max-width: 100%;
  max-height: 92dvh;
  width: auto;
  height: auto;
  border-radius: 10px;
  box-shadow: 0 22px 60px rgba(0, 0, 0, 0.72);
  object-fit: contain;
}

.lightbox-toolbar {
  position: absolute;
  top: 1rem;
  right: 1rem;
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  z-index: 2;
}

.lb-icon-btn,
.lb-nav-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 2.25rem;
  height: 2.25rem;
  padding: 0;
  border: 0;
  border-radius: 999px;
  background: rgba(24, 24, 30, 0.82);
  backdrop-filter: blur(6px);
  color: #f4f1ea;
  text-decoration: none;
  cursor: pointer;
  transition: background-color 130ms ease, transform 130ms ease;
}

.lb-icon-btn:hover:not(:disabled),
.lb-nav-btn:hover {
  background: rgba(44, 44, 54, 0.95);
  transform: translateY(-1px);
}

.lb-icon-btn:disabled {
  opacity: 0.5;
  cursor: wait;
}

.lb-icon-btn svg,
.lb-nav-btn svg {
  width: 1.05rem;
  height: 1.05rem;
}

.lightbox-nav {
  position: absolute;
  right: 1rem;
  top: 50%;
  transform: translateY(-50%);
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  z-index: 2;
}

.lightbox-panel {
  flex: 0 0 320px;
  width: 320px;
  height: 100%;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 0.95rem;
  padding: 1rem 1rem 1.4rem;
  background: #131316;
  scrollbar-width: none;
}

.lightbox-panel::-webkit-scrollbar {
  display: none;
}

.lb-panel-actions {
  display: grid;
  gap: 0.45rem;
}

.lb-primary-btn {
  width: 100%;
  height: 2.5rem;
  border: 0;
  border-radius: 9px;
  background: #f4f1ea;
  color: #141210;
  font-size: 0.86rem;
  font-weight: 700;
  cursor: pointer;
  transition: filter 130ms ease, opacity 130ms ease;
}

.lb-primary-btn:hover:not(:disabled) {
  filter: brightness(0.94);
}

.lb-primary-btn.published {
  background: rgba(22, 101, 52, 0.85);
  color: #bbf7d0;
  cursor: default;
}

.lb-secondary-btn {
  width: 100%;
  height: 2.3rem;
  border: 0;
  border-radius: 9px;
  background: #1c1c21;
  color: var(--color-heading);
  font-size: 0.82rem;
  font-weight: 500;
  cursor: pointer;
  transition: background-color 130ms ease;
}

.lb-secondary-btn:hover:not(:disabled) {
  background: #272730;
}

.lb-secondary-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.lb-section {
  display: grid;
  gap: 0.35rem;
}

.lb-section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  color: var(--color-text-muted);
  font-size: 0.75rem;
  font-weight: 600;
}

.lb-prompt-text {
  margin: 0;
  padding: 0.6rem 0.7rem;
  border-radius: 8px;
  background: #1c1c21;
  color: var(--color-text);
  font-size: 0.78rem;
  line-height: 1.55;
  word-break: break-word;
  max-height: 12rem;
  overflow-y: auto;
  scrollbar-width: none;
}

.lb-prompt-text::-webkit-scrollbar {
  display: none;
}

.lb-prompt-text.muted {
  color: var(--color-text-muted);
}

.lb-copy-btn {
  padding: 0.14rem 0.45rem;
  border: 0;
  border-radius: 5px;
  background: #23232b;
  color: var(--color-text-muted);
  font-size: 0.7rem;
  cursor: pointer;
  transition: background-color 120ms ease, color 120ms ease;
}

.lb-copy-btn:hover {
  background: #2f2f3a;
  color: var(--color-heading);
}

.lb-meta-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.65rem 0.75rem;
  margin: 0;
  padding-top: 0.4rem;
  border-top: 1px solid rgba(255, 255, 255, 0.06);
}

.lb-meta-item {
  display: grid;
  gap: 0.18rem;
  min-width: 0;
}

.lb-meta-item.full {
  grid-column: 1 / -1;
}

.lb-meta-item dt {
  color: var(--color-text-muted);
  font-size: 0.72rem;
}

.lb-meta-item dd {
  margin: 0;
  color: var(--color-heading);
  font-size: 0.8rem;
  font-variant-numeric: tabular-nums;
}

.lb-meta-copy {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.lb-meta-copy .mono {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 0.74rem;
}

@media (max-width: 960px) {
  .lightbox-overlay {
    flex-direction: column;
    overflow-y: auto;
  }

  .lightbox-rail {
    flex: none;
    flex-direction: row;
    order: 2;
    padding: 0.5rem;
  }

  .lightbox-stage {
    flex: none;
    padding: 3.4rem 1rem 0.75rem;
  }

  .lightbox-image {
    max-height: 62dvh;
  }

  .lightbox-panel {
    flex: none;
    width: 100%;
    height: auto;
    order: 3;
  }
}
</style>