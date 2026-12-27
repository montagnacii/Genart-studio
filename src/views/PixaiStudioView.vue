<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import {
  getPixaiModelVersion,
  getPixaiSizeConfig,
  listPixaiModels,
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
  seed: string | null
  paidQuota: number | null
}

type SettingsSection = 'model' | 'size' | 'lora' | 'seed'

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
const size = ref('1k')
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
const openSections = ref<Record<SettingsSection, boolean>>({
  model: true,
  size: true,
  lora: true,
  seed: true,
})

const selectedModel = computed(() => models.value.find((item) => item.modelVersionId === modelVersionId.value) ?? null)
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

onMounted(() => {
  void loadModels()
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
        seed: lastSeed.value,
        paidQuota: paidQuota.value,
      },
      ...sessionHistory.value,
    ]
    selectedHistoryId.value = taskId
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
  size.value = saved.size || '1k'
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

function useReturnedSeed() {
  if (lastSeed.value) {
    seedText.value = lastSeed.value
    lockSeed.value = true
  }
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
}

</script>

<template>
  <article class="studio page-width">
    <header class="studio-head">
      <p class="section-kicker">Admin · PixAI</p>
      <h1 class="section-title">生圖工作台</h1>
      <p class="section-copy">
        管理員可在這裡選模型、參數與 LoRA。金鑰只留在後端。提示詞庫的一鍵生成仍可照常使用。
        <RouterLink to="/admin">回後台</RouterLink>
      </p>
    </header>

    <p v-if="loadingModels" class="notice">載入模型中…</p>
    <p v-else-if="loadError" class="notice error" role="alert">{{ loadError }}</p>

    <form v-else class="studio-workspace" @submit.prevent="startGenerate">
      <section class="studio-center">
        <div class="prompt-block">
          <label class="field">
            <span>Prompt</span>
            <textarea
              v-model="prompt"
              rows="6"
              :maxlength="promptMax"
              placeholder="描述想生成的畫面"
            />
            <small>{{ prompt.length }} / {{ promptMax }}</small>
          </label>
          <div class="basket-row">
            <button class="button button-secondary" type="button" @click="importBasket">從 Prompt 籃帶入</button>
            <RouterLink to="/prompts">去提示詞庫</RouterLink>
          </div>
          <p v-if="basketNotice" class="hint">{{ basketNotice }}</p>

          <label v-if="supportsNegative" class="field">
            <span>負向提示詞</span>
            <textarea
              v-model="negativePrompt"
              rows="2"
              maxlength="4096"
              placeholder="不想出現的內容，可留空"
            />
          </label>
          <p v-else class="hint">這個 Flash 模型不支援負向提示詞。</p>
        </div>

        <div class="generate-bar">
          <button class="button generate" type="submit" :disabled="!canGenerate">
            {{ generating ? (statusText || '生成中…') : '開始生成' }}
          </button>
          <p v-if="statusText" class="notice">{{ statusText }}</p>
          <p v-if="error" class="notice error" role="alert">{{ error }}</p>
        </div>

        <section class="studio-preview" aria-label="生成結果">
          <h2>結果</h2>
          <p v-if="generating" class="hint">{{ statusText || '生成中…' }}</p>
          <template v-else-if="displayedResult">
            <p v-if="displayedResult.paidQuota != null" class="quota">這次花用 {{ displayedResult.paidQuota }} 點</p>
            <figure v-for="(url, index) in displayedResult.urls" :key="`${displayedResult.taskId}-${url}`">
              <img :src="url" alt="PixAI 生成結果">
              <div class="preview-actions">
                <a :href="url" target="_blank" rel="noopener noreferrer">開啟原圖</a>
                <button
                  class="button button-secondary"
                  type="button"
                  :disabled="downloadingIndex === index"
                  @click="downloadPng(index, displayedResult.taskId)"
                >
                  {{ downloadingIndex === index ? '下載中…' : '下載 PNG' }}
                </button>
              </div>
            </figure>
            <p v-if="displayedResult.seed" class="seed-result">這次 seed：{{ displayedResult.seed }}</p>
          </template>
          <p v-else class="hint">生成完成後會顯示在這裡。</p>
        </section>
      </section>

      <aside class="studio-history" aria-label="本次生成紀錄">
        <h2>本次紀錄</h2>
        <p class="hint">重新整理後會清空。</p>
        <p v-if="!sessionHistory.length" class="history-empty">尚無本次生成。</p>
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

      <aside class="studio-settings" aria-label="模型與參數">
        <div class="settings-now">
          <p>
            <span>目前模型</span>
            <strong>{{ selectedModel?.name || '尚未選擇' }}</strong>
          </p>
          <p>
            <span>尺寸</span>
            <strong>{{ sizeSummary }}</strong>
          </p>
        </div>

        <section class="settings-section">
          <button
            class="section-toggle"
            type="button"
            :aria-expanded="openSections.model"
            @click="toggleSection('model')"
          >
            <span>模型</span>
            <small>{{ selectedModel?.name || '尚未選擇' }}</small>
            <span class="caret" :class="{ open: openSections.model }" aria-hidden="true">▾</span>
          </button>
          <div v-show="openSections.model" class="section-body">
            <div class="model-picker">
              <div class="model-cover">
                <img
                  v-if="modelCoverUrl && !modelCoverBroken"
                  :src="modelCoverUrl"
                  :alt="selectedModel?.name || '模型封面'"
                  loading="lazy"
                  referrerpolicy="no-referrer"
                  @error="markModelCoverBroken"
                >
                <span v-else>無預覽</span>
              </div>
              <label class="field">
                <span>模型</span>
                <select v-model="modelVersionId">
                  <option v-for="item in models" :key="item.modelVersionId" :value="item.modelVersionId">
                    {{ item.name }}
                  </option>
                </select>
              </label>
            </div>
            <div class="row">
              <label class="field">
                <span>一次生成</span>
                <select v-model.number="batchSize">
                  <option :value="1">1 張</option>
                  <option :value="4">4 張</option>
                </select>
              </label>
              <label v-if="supportsStyle" class="field">
                <span>風格預設</span>
                <select v-model="styleKey">
                  <option value="">不使用</option>
                  <option v-for="item in styles" :key="item.key" :value="item.key">{{ item.label }}</option>
                </select>
              </label>
              <label v-if="availableModes.length" class="field">
                <span>品質模式</span>
                <select v-model="mode">
                  <option v-for="item in availableModes" :key="item" :value="item">{{ item }}</option>
                </select>
              </label>
            </div>
          </div>
        </section>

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

        <section class="settings-section">
          <button
            class="section-toggle"
            type="button"
            :aria-expanded="openSections.seed"
            @click="toggleSection('seed')"
          >
            <span>Seed</span>
            <small>{{ seedText.trim() || '隨機' }}{{ lockSeed ? ' · 已鎖定' : '' }}</small>
            <span class="caret" :class="{ open: openSections.seed }" aria-hidden="true">▾</span>
          </button>
          <div v-show="openSections.seed" class="section-body">
            <div class="seed-row">
              <label class="field grow">
                <span>Seed</span>
                <input v-model="seedText" type="text" inputmode="numeric" placeholder="留空則每次隨機">
              </label>
              <label class="check">
                <input v-model="lockSeed" type="checkbox">
                完成後鎖定這次 seed
              </label>
            </div>
            <div class="seed-actions">
              <button class="button button-secondary" type="button" :disabled="!lastSeed" @click="useReturnedSeed">
                使用上次 seed
              </button>
              <button class="button button-secondary" type="button" @click="clearSeed">清除 seed</button>
            </div>
          </div>
        </section>
      </aside>
    </form>
  </article>
</template>

<style scoped>
.studio.page-width {
  width: min(1480px, calc(100% - 1.5rem));
  padding-top: 1.15rem;
  padding-bottom: 1.5rem;
}

.studio-head {
  margin-bottom: 0.9rem;
}

.studio h1 {
  margin-bottom: 0.35rem;
  font-size: clamp(1.45rem, 3vw, 2rem);
}

.studio .section-copy {
  max-width: none;
  font-size: 0.9rem;
}

.studio-workspace {
  display: grid;
  grid-template-columns: 148px minmax(0, 1.2fr) minmax(300px, 0.92fr);
  gap: 0.75rem;
  align-items: stretch;
  min-height: calc(100vh - 11.5rem);
}

.studio-history,
.studio-center,
.studio-settings {
  min-width: 0;
  border: 1px solid var(--color-border);
  background: rgba(255, 255, 255, 0.025);
}

.studio-history {
  grid-column: 1;
  grid-row: 1;
}

.studio-center {
  grid-column: 2;
  grid-row: 1;
}

.studio-settings {
  grid-column: 3;
  grid-row: 1;
}

.studio-history,
.studio-settings {
  overflow: auto;
  max-height: calc(100vh - 11.5rem);
  padding: 0.85rem 0.75rem;
}

.studio-center {
  display: flex;
  flex-direction: column;
  min-height: calc(100vh - 11.5rem);
  max-height: calc(100vh - 11.5rem);
  overflow: auto;
  padding: 0.9rem 0.95rem 0;
}

.studio-history h2,
.studio-preview h2 {
  margin: 0 0 0.45rem;
  color: var(--color-heading);
  font-size: 0.98rem;
}

.history-empty {
  margin: 0.4rem 0 0;
  color: var(--color-text-muted);
  font-size: 0.8rem;
}

.history-list {
  display: grid;
  gap: 0.55rem;
  margin: 0.55rem 0 0;
  padding: 0;
  list-style: none;
}

.history-item {
  display: grid;
  gap: 0.3rem;
  width: 100%;
  padding: 0.3rem;
  border: 1px solid var(--color-border);
  background: #141414;
  color: var(--color-text-muted);
  font-size: 0.72rem;
  cursor: pointer;
}

.history-item img {
  display: block;
  width: 100%;
  aspect-ratio: 1;
  object-fit: cover;
  background: #0b0b0b;
}

.history-item.on {
  border-color: var(--color-accent);
  color: var(--color-heading);
}

.prompt-block {
  flex: 0 0 auto;
}

.generate-bar {
  position: sticky;
  bottom: 0;
  z-index: 2;
  margin: 0 -0.95rem;
  padding: 0.7rem 0.95rem 0.8rem;
  border-top: 1px solid var(--color-border);
  background: rgba(18, 18, 18, 0.96);
}

.studio-preview {
  flex: 1 1 auto;
  padding: 0.85rem 0 1rem;
}

.settings-now {
  display: grid;
  gap: 0.45rem;
  margin: 0 0 0.75rem;
  padding: 0.65rem 0.7rem;
  border: 1px solid var(--color-border);
  background: #141414;
}

.settings-now p {
  display: grid;
  gap: 0.15rem;
  margin: 0;
}

.settings-now span {
  color: var(--color-text-muted);
  font-size: 0.72rem;
}

.settings-now strong {
  color: var(--color-heading);
  font-size: 0.88rem;
  font-weight: 600;
}

.settings-section {
  margin: 0 0 0.55rem;
  border: 1px solid var(--color-border);
  background: rgba(0, 0, 0, 0.16);
}

.section-toggle {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  gap: 0.55rem;
  align-items: center;
  width: 100%;
  padding: 0.65rem 0.7rem;
  border: 0;
  background: transparent;
  color: var(--color-heading);
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.section-toggle small {
  overflow: hidden;
  color: var(--color-text-muted);
  font-size: 0.75rem;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.caret {
  color: var(--color-text-muted);
  transition: transform 0.18s ease;
}

.caret.open {
  transform: rotate(180deg);
}

.section-body {
  padding: 0 0.7rem 0.75rem;
}

.field {
  display: grid;
  gap: 0.35rem;
  margin: 0 0 0.75rem;
  color: var(--color-heading);
}

.field small,
.hint,
.seed-result,
.quota {
  color: var(--color-text-muted);
  font-size: 0.82rem;
}

.hint {
  margin: 0 0 0.65rem;
}

.quota {
  margin: 0 0 0.65rem;
  color: var(--color-accent);
}

.field input,
.field select,
.field textarea {
  width: 100%;
  padding: 0.55rem 0.65rem;
  border: 1px solid var(--color-border);
  background: #171717;
  color: var(--color-text);
}

.field textarea {
  resize: vertical;
  min-height: 4.4rem;
}

.model-picker {
  display: grid;
  grid-template-columns: 3.8rem minmax(0, 1fr);
  gap: 0.65rem;
  align-items: end;
  margin: 0 0 0.75rem;
}

.model-picker .field {
  margin: 0;
}

.model-cover {
  display: grid;
  place-items: center;
  overflow: hidden;
  width: 3.8rem;
  height: 3.8rem;
  border: 1px solid var(--color-border);
  background: #0d0d0d;
  color: var(--color-text-muted);
  font-size: 0.72rem;
}

.model-cover img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.row {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.65rem;
}

.basket-row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.7rem;
  align-items: center;
  margin: -0.25rem 0 0.75rem;
}

.seed-row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.7rem 1rem;
  align-items: end;
}

.grow {
  flex: 1 1 12rem;
}

.check {
  display: flex;
  gap: 0.5rem;
  align-items: center;
  margin-bottom: 0.75rem;
  color: var(--color-text);
}

.seed-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.55rem;
}

.generate {
  width: 100%;
}

.generate:disabled,
.button:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.notice {
  margin: 0.55rem 0 0;
  color: var(--color-accent);
}

.notice.error {
  color: #ff9b8e;
}

.studio-preview figure {
  display: grid;
  gap: 0.55rem;
  margin: 0 0 1rem;
}

.studio-preview img {
  display: block;
  width: 100%;
  max-height: 52vh;
  object-fit: contain;
  background: #0b0b0b;
}

.preview-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.7rem;
  align-items: center;
}

@media (max-width: 1100px) {
  .studio-workspace {
    grid-template-columns: 1fr;
    min-height: 0;
  }

  .studio-history,
  .studio-center,
  .studio-settings {
    max-height: none;
    min-height: 0;
    overflow: visible;
  }

  .studio-history,
  .studio-center,
  .studio-settings {
    grid-column: auto;
    grid-row: auto;
  }

  .studio-center {
    padding-bottom: 0.4rem;
  }

  .generate-bar {
    position: sticky;
    bottom: 0;
  }

  .history-list {
    grid-template-columns: repeat(auto-fill, minmax(5.5rem, 1fr));
  }
}

@media (max-width: 640px) {
  .row {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 767px) {
  .section-toggle,
  .field input,
  .field select,
  .field textarea,
  .seed-actions .button,
  .generate,
  .preview-actions .button {
    min-height: 44px;
  }

  .check {
    min-height: 44px;
  }

  .check input {
    width: 20px;
    height: 20px;
  }
}
</style>
