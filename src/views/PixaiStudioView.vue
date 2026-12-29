<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import {
  getPixaiModelVersion,
  getPixaiSizeConfig,
  listPixaiHistory,
  listPixaiModels,
  publishPixaiHistoryArtwork,
  savePixaiTaskToHistory,
  type PixaiHistoryBatch,
  type PixaiHistoryImage,
  type PixaiModelOption,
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

type SelectedLora = PickedLora

const { token } = useAuth()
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
  seed: string | null
  paidQuota: number | null
  saving?: boolean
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
const seedText = ref('')
const lockSeed = ref(false)

const selectedLoras = ref<SelectedLora[]>([])
const triggerNotice = ref('')
const modelCoverUrl = ref('')
const modelCoverBroken = ref(false)
const modelCoverCache = new Map<string, string>()
const sessionHistory = ref<SessionHistoryItem[]>([])
const selectedHistoryId = ref('')
const publishingIds = ref<Record<number, boolean>>({})
const historyOpen = ref(false)
const openMenu = ref<'model' | 'style' | null>(null)
const modelBarRef = ref<HTMLElement | null>(null)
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
const displayedResult = computed(() => {
  const selected = sessionHistory.value.find((item) => item.id === selectedHistoryId.value)
  if (selected) {
    return selected
  }
  if (mediaUrls.value.length && lastTaskId.value) {
    return {
      id: lastTaskId.value,
      taskId: lastTaskId.value,
      urls: mediaUrls.value,
      seed: lastSeed.value,
      paidQuota: paidQuota.value,
    }
  }
  return null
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
  if (event.key === 'Escape' && openMenu.value) {
    openMenu.value = null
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
    seed: batch.seed,
    paidQuota: batch.paidQuota,
  }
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
  try {
    const saved = await savePixaiTaskToHistory(currentToken, taskId, {
      prompt: prompt.value,
      negativePrompt: supportsNegative.value ? negativePrompt.value : undefined,
      modelVersionId: modelVersionId.value,
      seed: lastSeed.value,
      paidQuota: paidQuota.value,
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
  document.removeEventListener('click', onDocumentClick)
  document.removeEventListener('keydown', onDocumentKeydown)
  document.documentElement.classList.remove('pixai-no-scrollbar')
})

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
    sessionHistory.value = [
      {
        id: taskId,
        taskId,
        urls: [...mediaUrls.value],
        images: [],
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
    weight: Number.isFinite(weight) ? Math.min(1, Math.max(0, weight)) : 0.8,
  }
}

function appendTriggerWords(words: string) {
  const extra = words.trim()
  if (!extra) {
    return
  }
  const current = prompt.value.trim()
  if (current.includes(extra)) {
    triggerNotice.value = '這些 Trigger Words 已在 Prompt 裡。'
    return
  }
  const next = current ? `${current}, ${extra}` : extra
  prompt.value = next.slice(0, promptMax.value)
  triggerNotice.value = '已把 Trigger Words 加到 Prompt。'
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

function selectHistory(id: string) {
  selectedHistoryId.value = id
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
        <RouterLink class="topbar-link" to="/prompts">提示詞庫</RouterLink>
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
        <p class="hint">自動保存草稿 · 重整不消失</p>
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
              <span>{{ item.urls.length }} 張</span>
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
          <template v-else-if="displayedResult">
            <div class="canvas-meta">
              <span v-if="displayedResult.paidQuota != null" class="quota-pill">花用 {{ displayedResult.paidQuota }} 點</span>
              <span v-if="displayedResult.seed" class="seed-pill">Seed {{ displayedResult.seed }}</span>
            </div>
            <div class="canvas-grid" :class="{ multi: displayedResult.urls.length > 1 }">
              <figure v-for="(url, index) in displayedResult.urls" :key="`${displayedResult.taskId}-${url}`" class="canvas-card">
                <img :src="url" alt="PixAI 生成結果">
                <div class="preview-actions">
                  <button
                    v-if="displayedResult.images[index]"
                    class="canvas-action-btn"
                    :class="{ published: displayedResult.images[index]?.published }"
                    type="button"
                    :disabled="displayedResult.images[index]?.published || publishingIds[displayedResult.images[index]!.artworkId]"
                    @click="publishImage(displayedResult.images[index]!.artworkId)"
                  >
                    {{
                      displayedResult.images[index]?.published
                        ? '✓ 已存入畫廊'
                        : (publishingIds[displayedResult.images[index]!.artworkId] ? '存入中…' : '存入畫廊')
                    }}
                  </button>
                  <span v-else-if="displayedResult.saving" class="canvas-saving">保存中…</span>
                  <a
                    class="canvas-action-link"
                    :href="displayedResult.images[index]?.originalFileUrl || url"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    開啟原圖
                  </a>
                  <button
                    class="canvas-action-btn"
                    type="button"
                    :disabled="downloadingIndex === index"
                    @click="downloadPng(index, displayedResult.taskId)"
                  >
                    {{ downloadingIndex === index ? '下載中…' : '下載 PNG' }}
                  </button>
                </div>
              </figure>
            </div>
          </template>
          <div v-else class="canvas-empty">
            <p class="canvas-placeholder-title">畫布已就緒</p>
            <p class="hint">在下方輸入 Prompt 並點擊「生成圖片」，成果會顯示在這裡。</p>
          </div>
        </section>

        <div class="prompt-dock" aria-label="Prompt 輸入區">
          <p v-if="error" class="dock-notice error" role="alert">{{ error }}</p>
          <p v-else-if="basketNotice" class="dock-notice">{{ basketNotice }}</p>
          <div class="prompt-dock-card">
            <div class="prompt-head">
              <div class="prompt-head-left">
                <label for="pixai-prompt-input">Prompt</label>
                <span class="prompt-counter">{{ prompt.length }} / {{ promptMax }}</span>
              </div>
              <div class="basket-row">
                <button class="basket-mini-btn" type="button" @click="importBasket">從 Prompt 籃帶入</button>
                <RouterLink class="basket-mini-link" to="/prompts">提示詞庫</RouterLink>
              </div>
            </div>

            <textarea
              id="pixai-prompt-input"
              v-model="prompt"
              class="composer-textarea"
              rows="4"
              :maxlength="promptMax"
              placeholder="描述想生成的畫面…（Ctrl + Enter 快速生成）"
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
                    {{ item.label }}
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
  justify-content: center;
  padding: 1.1rem 1.4rem 0.75rem;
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

.canvas-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
  width: 100%;
  margin: 0 0 0.65rem;
}

.quota-pill,
.seed-pill {
  padding: 0.18rem 0.55rem;
  border-radius: 999px;
  background: #1c1c21;
  color: var(--color-text-muted);
  font-size: 0.73rem;
}

.quota-pill {
  color: var(--color-accent);
}

.canvas-grid {
  display: grid;
  grid-template-columns: 1fr;
  gap: 0.75rem;
  width: 100%;
}

.canvas-grid.multi {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.canvas-card {
  display: grid;
  gap: 0.45rem;
  margin: 0;
  padding: 0.45rem;
  border-radius: 10px;
  background: #131316;
}

.canvas-card img {
  display: block;
  width: 100%;
  max-height: 52vh;
  object-fit: contain;
  border-radius: 7px;
  background: #0a0a0c;
}

.canvas-grid.multi .canvas-card img {
  max-height: 32vh;
}

.preview-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
  align-items: center;
}

.canvas-action-link,
.canvas-action-btn {
  padding: 0.26rem 0.6rem;
  border: 0;
  border-radius: 6px;
  background: #1c1c21;
  color: var(--color-text);
  font-size: 0.74rem;
  text-decoration: none;
  cursor: pointer;
  transition: background-color 120ms ease, color 120ms ease;
}

.canvas-action-link:hover,
.canvas-action-btn:hover:not(:disabled) {
  background: #272730;
  color: var(--color-heading);
}

.canvas-action-btn.published {
  background: rgba(34, 197, 94, 0.18);
  color: #86efac;
  cursor: default;
}

.canvas-saving {
  color: var(--color-text-muted);
  font-size: 0.72rem;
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
  display: grid;
  gap: 0.5rem;
  padding: 0.7rem 0.85rem 0.75rem;
  border-radius: 14px;
  background: #15151a;
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.45);
}

.prompt-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.prompt-head-left {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  color: var(--color-heading);
  font-size: 0.82rem;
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
  min-height: 7.2rem;
  max-height: 12rem;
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
  margin-bottom: 0.25rem;
  font-size: 0.78rem;
}

.style-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.28rem;
}

.style-chip {
  padding: 0.38rem 0.5rem;
  border-radius: 6px;
  border: 0;
  background: #24242c;
  color: var(--color-text);
  font-size: 0.76rem;
  text-align: left;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  cursor: pointer;
}

.style-chip:hover {
  background: #2e2e38;
  color: var(--color-heading);
}

.style-chip.active {
  background: rgba(212, 175, 55, 0.2);
  color: var(--color-heading);
  font-weight: 600;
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
</style>