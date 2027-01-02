<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import markCrest from '@/assets/mark-crest.png'
import ModelParamValue from '@/components/shared/ModelParamValue.vue'
import { useAuth } from '@/composables/useAuth'
import { isModelParameterKey } from '@/lib/civitaiResolver'
import {
  clearAnalyzeHistory,
  deleteAnalyzeHistory,
  listAnalyzeHistory,
  saveAnalyzeHistory,
  thumbnailDataUrl,
  type AnalyzeHistoryRecord,
  type AnalyzeResult,
} from '@/lib/analyzeHistoryDb'
import { convertPrompt } from '@/lib/novelaiPromptConvert'
import { writeBasketPrompt } from '@/lib/pixaiStudioMemory'

type PromptMode = 'upstream_first' | 'cached_first'
type JobStatus = 'queued' | 'running' | 'done' | 'error'
type PromptViewMode = 'raw' | 'tags'

type AnalyzeJob = {
  id: string
  name: string
  file: File
  previewUrl: string
  status: JobStatus
  error: string
  result: AnalyzeResult | null
}

const ACCEPTED = ['image/png', 'image/jpeg', 'image/webp']
const MAX_PARALLEL = 3

const PARAM_LABELS: Record<string, string> = {
  seed: 'Seed',
  steps: 'Steps',
  cfg: 'CFG',
  sampler_name: 'Sampler',
  sampler: 'Sampler',
  scheduler: 'Scheduler',
  denoise: 'Denoise',
  model: 'Model',
  Model: 'Model',
  vae: 'VAE',
  clip_skip: 'Clip Skip',
  size: '尺寸',
  width: '寬度',
  height: '高度',
}

function javaApiUrl(path: string) {
  const base = (import.meta.env.VITE_JAVA_API_BASE ?? '').replace(/\/$/, '')
  return `${base}${path}`
}

const router = useRouter()
const { token } = useAuth()
const fileInputRef = ref<HTMLInputElement | null>(null)
const promptMode = ref<PromptMode>('upstream_first')
const listTab = ref<'session' | 'history'>('session')
const promptViewMode = ref<PromptViewMode>('raw')
const jobs = ref<AnalyzeJob[]>([])
const history = ref<AnalyzeHistoryRecord[]>([])
const historyQuery = ref('')
const selectedId = ref<string | null>(null)
const historySelectedId = ref<string | null>(null)
const dragging = ref(false)
const dragDepth = ref(0)
const copyHint = ref('')
const convertedPrompt = ref('')
const showConverted = ref(false)
const lightboxOpen = ref(false)
let copyTimer = 0
let pumping = false

const selected = computed(() => jobs.value.find((job) => job.id === selectedId.value) ?? null)
const visibleJobs = computed(() => [...jobs.value].reverse())
const filteredHistory = computed(() => {
  const query = historyQuery.value.trim().toLowerCase()
  if (!query) {
    return history.value
  }
  return history.value.filter((record) =>
    record.fileName.toLowerCase().includes(query)
    || record.result.positive.toLowerCase().includes(query),
  )
})
const selectedHistory = computed(() =>
  history.value.find((record) => record.id === historySelectedId.value) ?? null,
)

const display = computed(() => {
  if (listTab.value === 'history') {
    const record = selectedHistory.value
    if (!record) {
      return null
    }
    return {
      fileName: record.fileName,
      previewUrl: record.thumbnailDataUrl,
      status: 'done' as const,
      error: '',
      result: record.result,
      canReanalyze: false,
    }
  }
  const job = selected.value
  if (!job) {
    return null
  }
  return {
    fileName: job.name,
    previewUrl: job.previewUrl,
    status: job.status,
    error: job.error,
    result: job.result,
    canReanalyze: true,
  }
})

function formatParamValue(key: string, raw: unknown): string {
  if (typeof raw === 'number') {
    if (Number.isInteger(raw)) {
      return String(raw)
    }
    return String(Number(raw.toFixed(4)))
  }
  const str = typeof raw === 'string' ? raw : JSON.stringify(raw)
  if (/^\d+\.\d{6,}$/.test(str)) {
    const n = Number(str)
    if (Number.isFinite(n)) {
      return String(Number(n.toFixed(4)))
    }
  }
  return str
}

function isWideParam(key: string, value: string): boolean {
  if (isModelParameterKey(key)) return true
  if (/lora|vae|workflow|model|checkpoint|seed/i.test(key) && value.length > 16) return true
  return value.length > 22
}

const parameterRows = computed(() => {
  const parameters = display.value?.result?.parameters
  if (!parameters) {
    return []
  }
  const entries = Object.entries(parameters).map(([key, raw]) => {
    const value = formatParamValue(key, raw)
    return {
      key,
      label: PARAM_LABELS[key] ?? key,
      rawValue: typeof raw === 'string' ? raw : JSON.stringify(raw),
      value,
      isModel: isModelParameterKey(key),
      wide: isWideParam(key, value),
    }
  })
  // Put Model rows first so the user sees base model immediately
  return entries.sort((a, b) => Number(b.isModel) - Number(a.isModel))
})

const parameterMap = computed<Record<string, string>>(() => {
  const map: Record<string, string> = {}
  for (const row of parameterRows.value) {
    map[row.key] = row.rawValue
  }
  return map
})

const isNovelAiResult = computed(() => /novelai/i.test(display.value?.result?.source ?? ''))

function splitPromptTags(text: string): string[] {
  const src = text.trim()
  if (!src) return []
  const out: string[] = []
  let current = ''
  let depth = 0
  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i]!
    if (ch === '(' || ch === '[' || ch === '{' || ch === '<') {
      depth += 1
      current += ch
    } else if (ch === ')' || ch === ']' || ch === '}' || ch === '>') {
      depth = Math.max(0, depth - 1)
      current += ch
    } else if ((ch === ',' || ch === '\n') && depth === 0) {
      const cleaned = current.trim()
      if (cleaned) out.push(cleaned)
      current = ''
    } else {
      current += ch
    }
  }
  const tail = current.trim()
  if (tail) out.push(tail)
  return out
}

const positiveTags = computed(() => splitPromptTags(display.value?.result?.positive ?? ''))
const negativeTags = computed(() => splitPromptTags(display.value?.result?.negative ?? ''))
const hasNegativePrompt = computed(() => Boolean(display.value?.result?.negative?.trim()))

watch(
  () => display.value?.result?.positive,
  () => {
    convertedPrompt.value = ''
    showConverted.value = false
  },
)

function convertCurrentPrompt() {
  convertedPrompt.value = convertPrompt(display.value?.result?.positive ?? '')
  showConverted.value = true
}

function triggerFilePicker() {
  fileInputRef.value?.click()
}

function isImage(file: File): boolean {
  const name = file.name.toLowerCase()
  return ACCEPTED.includes(file.type) || /\.(png|jpe?g|webp)$/.test(name)
}

function addFiles(list: FileList | File[]) {
  const images = [...list].filter(isImage)
  if (images.length === 0) {
    return
  }
  const created = images.map((file) => ({
    id: crypto.randomUUID(),
    name: file.name,
    file,
    previewUrl: URL.createObjectURL(file),
    status: 'queued' as const,
    error: '',
    result: null,
  }))
  jobs.value.push(...created)
  listTab.value = 'session'
  const first = created[0]
  if (first) {
    selectedId.value = first.id
  }
  void pump()
}

async function analyze(job: AnalyzeJob, mode: PromptMode): Promise<AnalyzeResult> {
  const body = new FormData()
  body.append('file', job.file)
  body.append('prompt_mode', mode)
  if (job.file.size > 5 * 1024 * 1024) {
    throw new Error('單張圖片不可超過 5MB')
  }
  const headers: Record<string, string> = {}
  if (token.value) {
    headers.Authorization = `Bearer ${token.value}`
  }
  const response = await fetch(javaApiUrl('/api/public/analyze-image-prompts'), {
    method: 'POST',
    headers,
    body,
  })
  const payload = await response.json().catch(() => null) as { success?: boolean, message?: string, data?: AnalyzeResult } | null
  if (!response.ok || !payload?.success || !payload.data) {
    const fallback = response.status === 429
      ? '請求過於頻繁，請稍後再試'
      : response.status === 413
        ? '單張圖片不可超過 5MB'
        : `解析失敗（${response.status}）`
    throw new Error(payload?.message || fallback)
  }
  return payload.data
}

async function pump() {
  if (pumping) {
    return
  }
  pumping = true
  const workers = Array.from({ length: MAX_PARALLEL }, () => worker())
  await Promise.all(workers)
  pumping = false
  if (jobs.value.some((job) => job.status === 'queued')) {
    void pump()
  }
}

async function worker() {
  while (true) {
    const job = jobs.value.find((item) => item.status === 'queued')
    if (!job) {
      return
    }
    job.status = 'running'
    const mode = promptMode.value
    try {
      job.result = await analyze(job, mode)
      job.status = 'done'
      job.error = ''
      await remember(job)
    } catch (error) {
      job.status = 'error'
      job.error = error instanceof Error ? error.message : '解析失敗'
    }
  }
}

async function remember(job: AnalyzeJob) {
  if (!job.result) {
    return
  }
  try {
    const thumbnail = await thumbnailDataUrl(job.file)
    await saveAnalyzeHistory({
      fileName: job.file.name,
      fileSize: job.file.size,
      thumbnailDataUrl: thumbnail,
      result: job.result,
    })
    history.value = await listAnalyzeHistory()
  } catch (error) {
    showNotice(error instanceof Error ? error.message : '歷史紀錄沒有寫入這台瀏覽器')
  }
}

async function refreshHistory() {
  history.value = await listAnalyzeHistory()
  if (historySelectedId.value && !history.value.some((record) => record.id === historySelectedId.value)) {
    historySelectedId.value = history.value[0]?.id ?? null
  }
}

async function removeHistory(id: string) {
  await deleteAnalyzeHistory(id)
  await refreshHistory()
}

async function removeAllHistory() {
  await clearAnalyzeHistory()
  history.value = []
  historySelectedId.value = null
}

function reanalyzeSelected() {
  const job = selected.value
  if (!job || job.status === 'running' || job.status === 'queued') {
    return
  }
  job.result = null
  job.error = ''
  job.status = 'queued'
  void pump()
}

function selectByOffset(offset: number) {
  const entries = listTab.value === 'history' ? filteredHistory.value : visibleJobs.value
  if (entries.length === 0) {
    return
  }
  const currentId = listTab.value === 'history' ? historySelectedId.value : selectedId.value
  const index = Math.max(0, entries.findIndex((entry) => entry.id === currentId))
  const next = (index + offset + entries.length) % entries.length
  const entry = entries[next]
  if (!entry) {
    return
  }
  if (listTab.value === 'history') {
    historySelectedId.value = entry.id
    return
  }
  selectedId.value = entry.id
}

function showNotice(text: string) {
  copyHint.value = text
  window.clearTimeout(copyTimer)
  copyTimer = window.setTimeout(() => {
    copyHint.value = ''
  }, 1800)
}

async function copyText(text: string, hint: string) {
  if (!text) {
    return
  }
  await navigator.clipboard.writeText(text)
  showNotice(hint)
}

function sendToStudio(target: 'comfyui' | 'pixai') {
  const text = (showConverted.value && convertedPrompt.value.trim())
    ? convertedPrompt.value.trim()
    : (display.value?.result?.positive ?? '').trim()
  if (!text) {
    return
  }
  writeBasketPrompt(text)
  void router.push({
    path: target === 'comfyui' ? '/admin/comfyui' : '/admin/pixai',
    query: { from: 'basket' },
  })
}

function clearJobs() {
  for (const job of jobs.value) {
    URL.revokeObjectURL(job.previewUrl)
  }
  jobs.value = []
  selectedId.value = null
}

function onPaste(event: ClipboardEvent) {
  const files = [...(event.clipboardData?.files ?? [])].filter(isImage)
  if (files.length === 0) {
    return
  }
  event.preventDefault()
  addFiles(files)
}

function onWindowDragEnter(event: DragEvent) {
  if (!event.dataTransfer?.types?.includes('Files')) return
  dragDepth.value += 1
  dragging.value = true
}

function onWindowDragLeave() {
  dragDepth.value = Math.max(0, dragDepth.value - 1)
  if (dragDepth.value === 0) {
    dragging.value = false
  }
}

function onWindowDrop(event: DragEvent) {
  dragDepth.value = 0
  dragging.value = false
  const files = event.dataTransfer?.files
  if (files && files.length > 0) {
    addFiles(files)
  }
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && lightboxOpen.value) {
    lightboxOpen.value = false
    return
  }
  const target = event.target as HTMLElement | null
  if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
    return
  }
  if (event.key === 'ArrowLeft') {
    selectByOffset(-1)
  }
  if (event.key === 'ArrowRight') {
    selectByOffset(1)
  }
}

onMounted(() => {
  window.addEventListener('paste', onPaste)
  window.addEventListener('keydown', onKeydown)
  void refreshHistory()
})

onUnmounted(() => {
  window.removeEventListener('paste', onPaste)
  window.removeEventListener('keydown', onKeydown)
  window.clearTimeout(copyTimer)
  clearJobs()
})
</script>

<template>
  <section
    class="analyzer"
    @dragenter.prevent="onWindowDragEnter"
    @dragover.prevent
    @dragleave.prevent="onWindowDragLeave"
    @drop.prevent="onWindowDrop"
  >
    <input
      ref="fileInputRef"
      class="sr-only"
      type="file"
      accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
      multiple
      @change="addFiles(($event.target as HTMLInputElement).files ?? []); ($event.target as HTMLInputElement).value = ''"
    >

    <!-- Full-page drag & drop overlay -->
    <div v-if="dragging" class="drop-overlay" aria-hidden="true">
      <div class="drop-overlay-card">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
          <polyline points="17 8 12 3 7 8" />
          <line x1="12" y1="3" x2="12" y2="15" />
        </svg>
        <strong>放開即可解析圖片</strong>
        <span>支援 PNG、JPG、WEBP（單張 5MB 內）</span>
      </div>
    </div>

    <!-- Slim Editorial Topbar -->
    <header class="topbar">
      <div class="topbar-left">
        <RouterLink class="mark" to="/" aria-label="回館廳">
          <img :src="markCrest" alt="">
        </RouterLink>
        <span class="topbar-divider" aria-hidden="true" />
        <h1 class="topbar-title">圖片解析</h1>
        <nav class="topbar-nav" aria-label="頁面導覽">
          <RouterLink class="nav-pill" to="/prompts">提示詞庫</RouterLink>
          <RouterLink class="nav-pill" to="/admin/comfyui">ComfyUI 工作台</RouterLink>
          <RouterLink class="nav-pill" to="/admin/pixai">PixAI 工作台</RouterLink>
        </nav>
      </div>

      <div class="topbar-right">
        <span class="shortcut-hint">支援拖放或 Ctrl + V 貼圖</span>
        <button class="upload-btn" type="button" @click="triggerFilePicker">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M12 5v14M5 12h14" />
          </svg>
          <span>加入圖片</span>
        </button>
      </div>
    </header>

    <!-- Three-Column Workspace -->
    <div class="workspace">
      <!-- Column 1: Session & History Sidebar -->
      <aside class="list-pane" aria-label="圖片清單">
        <div class="segmented" role="tablist">
          <button
            type="button"
            role="tab"
            :aria-selected="listTab === 'session'"
            :class="{ active: listTab === 'session' }"
            @click="listTab = 'session'"
          >
            本次上傳
            <span v-if="jobs.length" class="seg-count">{{ jobs.length }}</span>
          </button>
          <button
            type="button"
            role="tab"
            :aria-selected="listTab === 'history'"
            :class="{ active: listTab === 'history' }"
            @click="listTab = 'history'"
          >
            歷史紀錄
            <span v-if="history.length" class="seg-count">{{ history.length }}</span>
          </button>
        </div>

        <template v-if="listTab === 'session'">
          <div class="pane-head">
            <h2>本次解析</h2>
            <button class="text-btn" type="button" :disabled="jobs.length === 0" @click="clearJobs">清除全部</button>
          </div>
          <div class="scroller">
            <p v-if="jobs.length === 0" class="list-empty">尚未上傳圖片</p>
            <ul v-else class="item-list">
              <li v-for="job in visibleJobs" :key="job.id" class="item-row">
                <button
                  class="item-btn"
                  type="button"
                  :class="{ active: job.id === selectedId }"
                  @click="selectedId = job.id"
                >
                  <img :src="job.previewUrl" :alt="job.name">
                  <span class="item-meta">
                    <strong :title="job.name">{{ job.name }}</strong>
                    <em :class="{ err: job.status === 'error' }">
                      {{
                        job.status === 'done'
                          ? (job.result?.source || '完成')
                          : job.status === 'error'
                            ? '解析失敗'
                            : job.status === 'running'
                              ? '解析中…'
                              : '等待中'
                      }}
                    </em>
                  </span>
                </button>
              </li>
            </ul>
          </div>
        </template>

        <template v-else>
          <div class="search-wrap">
            <input
              v-model="historyQuery"
              class="search-input"
              type="search"
              placeholder="搜尋檔名或正向提示詞…"
              aria-label="搜尋檔名或正向提示詞"
            >
          </div>
          <div class="pane-head">
            <h2>瀏覽器紀錄</h2>
            <button class="text-btn" type="button" :disabled="history.length === 0" @click="removeAllHistory">清空歷史</button>
          </div>
          <div class="scroller">
            <p v-if="filteredHistory.length === 0" class="list-empty">沒有符合的歷史紀錄</p>
            <ul v-else class="item-list">
              <li v-for="record in filteredHistory" :key="record.id" class="item-row">
                <button
                  class="item-btn"
                  type="button"
                  :class="{ active: record.id === historySelectedId }"
                  @click="historySelectedId = record.id"
                >
                  <img :src="record.thumbnailDataUrl" :alt="record.fileName">
                  <span class="item-meta">
                    <strong :title="record.fileName">{{ record.fileName }}</strong>
                    <em>{{ record.result.source || '未知架構' }}</em>
                  </span>
                </button>
                <button
                  class="row-del-btn"
                  type="button"
                  aria-label="刪除這筆歷史"
                  @click.stop="removeHistory(record.id)"
                >
                  ✕
                </button>
              </li>
            </ul>
          </div>
        </template>
      </aside>

      <!-- Empty State across Middle + Right -->
      <div v-if="!display" class="empty-stage">
        <button class="empty-dropzone" type="button" @click="triggerFilePicker">
          <span class="empty-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
              <rect x="3" y="3" width="18" height="18" rx="3" />
              <circle cx="8.5" cy="8.5" r="1.5" />
              <polyline points="21 15 16 10 5 21" />
            </svg>
          </span>
          <strong>拖放圖片到這裡，或點擊選檔</strong>
          <span>支援 ComfyUI、NovelAI、WebUI、Forge 等 PNG / JPG / WEBP，也可直接按 Ctrl + V 貼上</span>
        </button>
      </div>

      <!-- Column 2 + Column 3: Inspector & Prompt Hero -->
      <template v-else>
        <!-- Column 2: Image Preview + Compact Parameter Spec Grid -->
        <section class="inspector-pane" aria-label="圖片預覽與參數">
          <div class="preview-frame">
            <button
              class="preview-btn"
              type="button"
              title="點擊放大檢視"
              @click="lightboxOpen = true"
            >
              <img :src="display.previewUrl" :alt="display.fileName">
              <span class="zoom-badge">點擊放大</span>
            </button>
          </div>

          <div class="file-meta-bar">
            <div class="file-meta-text">
              <strong :title="display.fileName">{{ display.fileName }}</strong>
              <span v-if="display.result?.source" class="arch-badge">{{ display.result.source }}</span>
            </div>
            <button
              v-if="display.canReanalyze"
              class="icon-action-btn"
              type="button"
              :disabled="display.status === 'running' || display.status === 'queued'"
              title="重新解析此圖"
              @click="reanalyzeSelected"
            >
              <svg
                :class="{ spinning: display.status === 'running' }"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <polyline points="23 4 23 10 17 10" />
                <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
              </svg>
              <span>重新解析</span>
            </button>
          </div>

          <div class="params-section">
            <div class="params-head">
              <h2>生成參數</h2>
              <span v-if="parameterRows.length" class="sub-hint">點擊數值可複製</span>
            </div>

            <div v-if="display.status === 'running' || display.status === 'queued'" class="skeleton" aria-busy="true">
              <span />
              <span />
            </div>
            <p v-else-if="display.status !== 'error' && parameterRows.length === 0" class="muted-note">未偵測到額外參數</p>
            <div v-else-if="parameterRows.length > 0" class="spec-grid">
              <div
                v-for="row in parameterRows"
                :key="row.key"
                class="spec-cell"
                :class="{ wide: row.wide }"
              >
                <span class="spec-label">{{ row.label }}</span>
                <ModelParamValue
                  v-if="row.isModel"
                  :param-key="row.key"
                  :raw-value="row.rawValue"
                  :all-params="parameterMap"
                  align="left"
                  @copy="(text, label) => copyText(text, label)"
                />
                <button
                  v-else
                  class="spec-val-btn"
                  type="button"
                  :title="row.value"
                  @click="copyText(row.value, `已複製 ${row.label}`)"
                >
                  {{ row.value }}
                </button>
              </div>
            </div>
          </div>
        </section>

        <!-- Column 3: Generous Prompt Hero Panel -->
        <section class="prompt-pane" aria-label="提示詞內容">
          <div v-if="display.status === 'running' || display.status === 'queued'" class="skeleton hero-skel" aria-busy="true">
            <span />
            <span />
            <span />
            <p class="muted-note">正在解析圖片中繼資料…</p>
          </div>
          <p v-else-if="display.status === 'error'" class="error-box" role="alert">
            {{ display.error }}
          </p>
          <template v-else-if="display.result">
            <!-- Positive Prompt (Main Hero Area) -->
            <div class="prompt-card positive-card">
              <header class="prompt-card-head">
                <div class="prompt-title-group">
                  <h2>正向提示詞</h2>
                  <span v-if="positiveTags.length" class="tag-count">{{ positiveTags.length }} 個標籤</span>
                  <div class="view-switch" role="tablist" aria-label="檢視模式">
                    <button
                      type="button"
                      role="tab"
                      :aria-selected="promptViewMode === 'raw'"
                      :class="{ active: promptViewMode === 'raw' }"
                      @click="promptViewMode = 'raw'"
                    >
                      原文
                    </button>
                    <button
                      type="button"
                      role="tab"
                      :aria-selected="promptViewMode === 'tags'"
                      :class="{ active: promptViewMode === 'tags' }"
                      @click="promptViewMode = 'tags'"
                    >
                      Tag 標籤
                    </button>
                  </div>
                </div>

                <div class="prompt-actions">
                  <button
                    v-if="isNovelAiResult"
                    class="action-pill"
                    type="button"
                    @click="convertCurrentPrompt"
                  >
                    轉換提示詞句
                  </button>
                  <button
                    class="action-pill"
                    type="button"
                    :disabled="!display.result.positive"
                    @click="copyText(display.result.positive, '已複製正向提示詞')"
                  >
                    複製正向
                  </button>
                  <button
                    class="action-pill primary"
                    type="button"
                    :disabled="!display.result.positive"
                    @click="sendToStudio('comfyui')"
                  >
                    帶入 ComfyUI →
                  </button>
                  <button
                    class="action-pill accent"
                    type="button"
                    :disabled="!display.result.positive"
                    @click="sendToStudio('pixai')"
                  >
                    帶入 PixAI →
                  </button>
                </div>
              </header>

              <div v-if="promptViewMode === 'raw'" class="prompt-body-scroll">
                <pre class="prompt-pre">{{ display.result.positive || '—' }}</pre>
              </div>
              <div v-else class="prompt-body-scroll">
                <p v-if="positiveTags.length === 0" class="muted-note">沒有可拆分的標籤</p>
                <div v-else class="tag-cloud">
                  <button
                    v-for="(tag, idx) in positiveTags"
                    :key="`${idx}-${tag}`"
                    class="tag-chip"
                    type="button"
                    title="點擊複製此標籤"
                    @click="copyText(tag, `已複製：${tag}`)"
                  >
                    {{ tag }}
                  </button>
                </div>
              </div>

              <!-- NovelAI Converted Output -->
              <div v-if="showConverted" class="convert-block">
                <div class="convert-head">
                  <h3>轉換結果（NovelAI → 標準格式）</h3>
                  <button
                    class="action-pill"
                    type="button"
                    :disabled="!convertedPrompt"
                    @click="copyText(convertedPrompt, '已複製轉換結果')"
                  >
                    複製轉換結果
                  </button>
                </div>
                <textarea
                  v-model="convertedPrompt"
                  class="convert-textarea"
                  rows="5"
                  placeholder="轉換結果會顯示在這裡，可直接修改後帶入工作台。"
                />
              </div>
            </div>

            <!-- Negative Prompt (Auto-collapses when empty) -->
            <div class="prompt-card negative-card" :class="{ collapsed: !hasNegativePrompt }">
              <header class="prompt-card-head">
                <div class="prompt-title-group">
                  <h2>負向提示詞</h2>
                  <span v-if="!hasNegativePrompt" class="empty-neg-label">無負向提示詞</span>
                  <span v-else-if="negativeTags.length" class="tag-count">{{ negativeTags.length }} 個標籤</span>
                </div>
                <button
                  v-if="hasNegativePrompt"
                  class="action-pill"
                  type="button"
                  @click="copyText(display.result.negative, '已複製負向提示詞')"
                >
                  複製負向
                </button>
              </header>

              <template v-if="hasNegativePrompt">
                <div v-if="promptViewMode === 'raw'" class="neg-body-scroll">
                  <pre class="prompt-pre neg">{{ display.result.negative }}</pre>
                </div>
                <div v-else class="neg-body-scroll">
                  <div class="tag-cloud">
                    <button
                      v-for="(tag, idx) in negativeTags"
                      :key="`neg-${idx}-${tag}`"
                      class="tag-chip neg"
                      type="button"
                      title="點擊複製此標籤"
                      @click="copyText(tag, `已複製：${tag}`)"
                    >
                      {{ tag }}
                    </button>
                  </div>
                </div>
              </template>
            </div>
          </template>
        </section>
      </template>
    </div>

    <!-- Floating Copy Toast -->
    <Transition name="toast-fade">
      <div v-if="copyHint" class="toast" role="status">{{ copyHint }}</div>
    </Transition>

    <!-- Image Lightbox -->
    <Teleport to="body">
      <div v-if="lightboxOpen && display" class="lightbox-backdrop" @click.self="lightboxOpen = false">
        <div class="lightbox-inner">
          <img :src="display.previewUrl" :alt="display.fileName">
          <button class="lightbox-close" type="button" aria-label="關閉預覽" @click="lightboxOpen = false">✕</button>
        </div>
      </div>
    </Teleport>
  </section>
</template>

<style scoped>
.analyzer {
  position: relative;
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100dvh;
  background: #f5f1e8;
  color: #1e2420;
  font-family: 'Inter', 'Noto Sans TC', 'Microsoft JhengHei', sans-serif;
  overflow: hidden;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
}

/* Drag & Drop Overlay */
.drop-overlay {
  position: fixed;
  inset: 0;
  z-index: 120;
  display: grid;
  place-items: center;
  background: rgba(245, 241, 232, 0.86);
  backdrop-filter: blur(6px);
  pointer-events: none;
}

.drop-overlay-card {
  display: grid;
  justify-items: center;
  gap: 0.55rem;
  padding: 2.5rem 3.5rem;
  border: 2px dashed #c4924a;
  border-radius: 20px;
  background: #fffdf8;
  color: #1e2420;
  box-shadow: 0 20px 50px rgba(30, 36, 32, 0.12);
}

.drop-overlay-card svg {
  width: 38px;
  height: 38px;
  color: #c4924a;
}

.drop-overlay-card strong {
  font-size: 1.15rem;
  font-weight: 700;
}

.drop-overlay-card span {
  font-size: 0.86rem;
  color: #6b746e;
}

/* Slim Editorial Topbar (54px) */
.topbar {
  flex: 0 0 54px;
  min-height: 54px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0 1.15rem;
  background: #fffdf8;
  border-bottom: 1px solid rgba(30, 36, 32, 0.1);
}

.topbar-left,
.topbar-right {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  min-width: 0;
}

.mark {
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  flex-shrink: 0;
}

.mark img {
  display: block;
  width: 34px;
  height: 34px;
  object-fit: contain;
}

.topbar-divider {
  width: 1px;
  height: 18px;
  background: rgba(30, 36, 32, 0.14);
}

.topbar-title {
  margin: 0;
  font-family: 'Cormorant Garamond', 'Noto Serif TC', serif;
  font-size: 1.15rem;
  font-weight: 700;
  letter-spacing: 0.03em;
  color: #1e2420;
  white-space: nowrap;
}

.topbar-nav {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  margin-left: 0.35rem;
}

.nav-pill {
  padding: 0.32rem 0.72rem;
  border-radius: 999px;
  background: transparent;
  color: #556058;
  font-size: 0.8rem;
  font-weight: 600;
  text-decoration: none;
  transition: background-color 140ms ease, color 140ms ease;
}

.nav-pill:hover {
  background: #f1ece2;
  color: #1e2420;
}

.shortcut-hint {
  font-size: 0.76rem;
  color: #7c857e;
  white-space: nowrap;
}

.upload-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.44rem 0.95rem;
  border: 0;
  border-radius: 999px;
  background: #1e2420;
  color: #fffdf8;
  font: inherit;
  font-size: 0.82rem;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 140ms ease, transform 120ms ease;
}

.upload-btn svg {
  width: 15px;
  height: 15px;
}

.upload-btn:hover {
  background: #303a34;
}

.upload-btn:active {
  transform: scale(0.98);
}

/* Three-Column Workspace */
.workspace {
  flex: 1 1 auto;
  min-height: 0;
  display: grid;
  grid-template-columns: 236px minmax(290px, 360px) minmax(0, 1fr);
  gap: 0.85rem;
  padding: 0.85rem 1.15rem 1rem;
  overflow: hidden;
}

.list-pane,
.inspector-pane,
.prompt-pane {
  min-height: 0;
  display: flex;
  flex-direction: column;
}

.list-pane,
.inspector-pane {
  border: 1px solid rgba(30, 36, 32, 0.1);
  border-radius: 14px;
  background: #fffdf8;
  box-shadow: 0 2px 10px rgba(30, 36, 32, 0.04);
  overflow: hidden;
}

/* Column 1: List Pane */
.list-pane {
  padding: 0.75rem;
  gap: 0.65rem;
}

.segmented {
  display: grid;
  grid-template-columns: 1fr 1fr;
  padding: 3px;
  border-radius: 9px;
  background: #f1ece2;
  gap: 3px;
  flex-shrink: 0;
}

.segmented button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.3rem;
  padding: 0.36rem 0.5rem;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: #556058;
  font: inherit;
  font-size: 0.78rem;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 140ms ease, color 140ms ease;
}

.segmented button.active {
  background: #fffdf8;
  color: #1e2420;
  box-shadow: 0 1px 4px rgba(30, 36, 32, 0.08);
}

.seg-count {
  padding: 0.04rem 0.38rem;
  border-radius: 999px;
  background: rgba(196, 146, 74, 0.2);
  color: #7c5210;
  font-size: 0.68rem;
  font-variant-numeric: tabular-nums;
}

.search-wrap {
  flex-shrink: 0;
}

.search-input {
  width: 100%;
  box-sizing: border-box;
  padding: 0.42rem 0.7rem;
  border: 1px solid rgba(30, 36, 32, 0.14);
  border-radius: 8px;
  background: #faf7f0;
  color: #1e2420;
  font: inherit;
  font-size: 0.8rem;
}

.search-input:focus {
  outline: none;
  border-color: #c4924a;
}

.pane-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  flex-shrink: 0;
}

.pane-head h2 {
  margin: 0;
  font-size: 0.78rem;
  font-weight: 700;
  color: #6b746e;
  letter-spacing: 0.04em;
}

.text-btn {
  border: 0;
  background: transparent;
  color: #7c857e;
  font: inherit;
  font-size: 0.74rem;
  font-weight: 600;
  cursor: pointer;
  padding: 0.15rem 0.35rem;
  border-radius: 5px;
}

.text-btn:hover:not(:disabled) {
  background: #f1ece2;
  color: #1e2420;
}

.text-btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.scroller {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  scrollbar-width: none;
  -ms-overflow-style: none;
}

.scroller::-webkit-scrollbar {
  display: none;
}

.list-empty {
  margin: 2rem 0;
  text-align: center;
  font-size: 0.8rem;
  color: #8a928c;
}

.item-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 0.4rem;
}

.item-row {
  position: relative;
  display: flex;
  align-items: center;
}

.item-btn {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 0.55rem;
  padding: 0.42rem;
  border: 1px solid transparent;
  border-radius: 10px;
  background: #faf7f0;
  color: #1e2420;
  text-align: left;
  cursor: pointer;
  transition: background-color 130ms ease, border-color 130ms ease;
}

.item-btn:hover {
  background: #f1ece2;
}

.item-btn.active {
  background: rgba(229, 185, 107, 0.18);
  border-color: rgba(196, 146, 74, 0.65);
}

.item-btn img {
  width: 42px;
  height: 42px;
  border-radius: 7px;
  object-fit: cover;
  background: #e9e2d4;
  flex-shrink: 0;
}

.item-meta {
  flex: 1 1 auto;
  min-width: 0;
  display: grid;
  gap: 2px;
}

.item-meta strong {
  font-size: 0.78rem;
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.item-meta em {
  font-style: normal;
  font-size: 0.69rem;
  color: #6b746e;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.item-meta em.err {
  color: #b43c3c;
}

.row-del-btn {
  position: absolute;
  right: 6px;
  top: 50%;
  transform: translateY(-50%);
  width: 24px;
  height: 24px;
  border: 0;
  border-radius: 6px;
  background: rgba(255, 253, 248, 0.9);
  color: #7c857e;
  font-size: 0.72rem;
  cursor: pointer;
  opacity: 0;
  transition: opacity 130ms ease, color 130ms ease;
}

.item-row:hover .row-del-btn,
.row-del-btn:focus-visible {
  opacity: 1;
}

.row-del-btn:hover {
  color: #b43c3c;
}

/* Empty Stage (Spans Middle + Right) */
.empty-stage {
  grid-column: 2 / -1;
  display: grid;
  place-items: center;
  border: 1px solid rgba(30, 36, 32, 0.1);
  border-radius: 14px;
  background: #fffdf8;
  padding: 2rem;
}

.empty-dropzone {
  width: min(460px, 100%);
  display: grid;
  justify-items: center;
  gap: 0.6rem;
  padding: 2.5rem 2rem;
  border: 1.5px dashed rgba(30, 36, 32, 0.22);
  border-radius: 16px;
  background: #faf7f0;
  color: #1e2420;
  font: inherit;
  text-align: center;
  cursor: pointer;
  transition: border-color 160ms ease, background-color 160ms ease, transform 140ms ease;
}

.empty-dropzone:hover {
  border-color: #c4924a;
  background: rgba(229, 185, 107, 0.1);
  transform: translateY(-1px);
}

.empty-icon {
  display: grid;
  place-items: center;
  width: 52px;
  height: 52px;
  border-radius: 14px;
  background: #fffdf8;
  color: #c4924a;
  box-shadow: 0 2px 8px rgba(30, 36, 32, 0.06);
}

.empty-icon svg {
  width: 26px;
  height: 26px;
}

.empty-dropzone strong {
  font-size: 1rem;
  font-weight: 700;
}

.empty-dropzone span {
  font-size: 0.82rem;
  color: #6b746e;
  line-height: 1.5;
}

/* Column 2: Image Preview + Compact Spec Grid */
.inspector-pane {
  padding: 0.8rem;
  gap: 0.75rem;
  overflow-y: auto;
  scrollbar-width: none;
  -ms-overflow-style: none;
}

.inspector-pane::-webkit-scrollbar {
  display: none;
}

.preview-frame {
  flex-shrink: 0;
  border-radius: 10px;
  background: #f1ece2;
  overflow: hidden;
  border: 1px solid rgba(30, 36, 32, 0.08);
}

.preview-btn {
  position: relative;
  display: block;
  width: 100%;
  padding: 0;
  border: 0;
  background: transparent;
  cursor: zoom-in;
  line-height: 0;
}

.preview-btn img {
  display: block;
  width: 100%;
  max-height: 44vh;
  object-fit: contain;
  background: #ede7da;
}

.zoom-badge {
  position: absolute;
  right: 8px;
  bottom: 8px;
  padding: 0.22rem 0.58rem;
  border-radius: 999px;
  background: rgba(30, 36, 32, 0.72);
  color: #fffdf8;
  font-size: 0.7rem;
  font-weight: 500;
  line-height: 1.2;
  opacity: 0;
  transition: opacity 150ms ease;
}

.preview-btn:hover .zoom-badge {
  opacity: 1;
}

.file-meta-bar {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.5rem;
  padding-bottom: 0.65rem;
  border-bottom: 1px solid rgba(30, 36, 32, 0.08);
}

.file-meta-text {
  min-width: 0;
  display: grid;
  gap: 0.28rem;
}

.file-meta-text strong {
  font-size: 0.84rem;
  font-weight: 700;
  color: #1e2420;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.arch-badge {
  display: inline-block;
  width: fit-content;
  max-width: 100%;
  padding: 0.14rem 0.5rem;
  border-radius: 6px;
  background: #f1ece2;
  color: #556058;
  font-size: 0.7rem;
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.icon-action-btn {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  gap: 0.32rem;
  padding: 0.34rem 0.62rem;
  border: 1px solid rgba(30, 36, 32, 0.14);
  border-radius: 8px;
  background: #faf7f0;
  color: #3f4842;
  font: inherit;
  font-size: 0.74rem;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 130ms ease, border-color 130ms ease;
}

.icon-action-btn svg {
  width: 14px;
  height: 14px;
}

.icon-action-btn svg.spinning {
  animation: spin 0.85s linear infinite;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

.icon-action-btn:hover:not(:disabled) {
  background: #f1ece2;
  border-color: rgba(30, 36, 32, 0.25);
  color: #1e2420;
}

.icon-action-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.params-section {
  display: grid;
  gap: 0.5rem;
}

.params-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.4rem;
}

.params-head h2 {
  margin: 0;
  font-size: 0.8rem;
  font-weight: 700;
  color: #556058;
}

.sub-hint {
  font-size: 0.7rem;
  color: #8a928c;
}

.spec-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.42rem;
}

.spec-cell {
  display: grid;
  gap: 2px;
  padding: 0.42rem 0.55rem;
  border: 1px solid rgba(30, 36, 32, 0.08);
  border-radius: 8px;
  background: #faf7f0;
  min-width: 0;
}

.spec-cell.wide {
  grid-column: 1 / -1;
}

.spec-label {
  font-size: 0.68rem;
  font-weight: 600;
  color: #7c857e;
  letter-spacing: 0.02em;
}

.spec-val-btn {
  padding: 0;
  border: 0;
  background: transparent;
  color: #1e2420;
  font: inherit;
  font-size: 0.8rem;
  font-weight: 600;
  text-align: left;
  cursor: pointer;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.spec-val-btn:hover {
  color: #9e6b1d;
}

/* Column 3: Prompt Hero Pane */
.prompt-pane {
  gap: 0.75rem;
  overflow: hidden;
}

.prompt-card {
  display: flex;
  flex-direction: column;
  border: 1px solid rgba(30, 36, 32, 0.1);
  border-radius: 14px;
  background: #fffdf8;
  box-shadow: 0 2px 10px rgba(30, 36, 32, 0.04);
  overflow: hidden;
}

.positive-card {
  flex: 1 1 auto;
  min-height: 0;
}

.negative-card {
  flex: 0 0 auto;
  max-height: 30%;
}

.negative-card.collapsed {
  background: #faf7f0;
}

.prompt-card-head {
  flex-shrink: 0;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.55rem;
  padding: 0.72rem 1rem;
  border-bottom: 1px solid rgba(30, 36, 32, 0.07);
}

.negative-card.collapsed .prompt-card-head {
  border-bottom: 0;
  padding: 0.55rem 1rem;
}

.prompt-title-group {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.prompt-title-group h2 {
  margin: 0;
  font-size: 0.92rem;
  font-weight: 700;
  color: #1e2420;
}

.tag-count {
  padding: 0.1rem 0.48rem;
  border-radius: 999px;
  background: #f1ece2;
  color: #556058;
  font-size: 0.72rem;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.empty-neg-label {
  font-size: 0.78rem;
  color: #8a928c;
}

.view-switch {
  display: inline-flex;
  padding: 2px;
  border-radius: 8px;
  background: #f1ece2;
  gap: 2px;
}

.view-switch button {
  padding: 0.22rem 0.58rem;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: #556058;
  font: inherit;
  font-size: 0.74rem;
  font-weight: 600;
  cursor: pointer;
}

.view-switch button.active {
  background: #fffdf8;
  color: #1e2420;
  box-shadow: 0 1px 3px rgba(30, 36, 32, 0.08);
}

.prompt-actions {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem;
}

.action-pill {
  padding: 0.34rem 0.75rem;
  border: 1px solid rgba(30, 36, 32, 0.15);
  border-radius: 8px;
  background: #faf7f0;
  color: #1e2420;
  font: inherit;
  font-size: 0.78rem;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 130ms ease, border-color 130ms ease;
}

.action-pill:hover:not(:disabled) {
  background: #f1ece2;
  border-color: rgba(30, 36, 32, 0.26);
}

.action-pill.primary {
  border-color: #1e2420;
  background: #1e2420;
  color: #fffdf8;
}

.action-pill.primary:hover:not(:disabled) {
  background: #303a34;
}

.action-pill.accent {
  border-color: rgba(196, 146, 74, 0.55);
  background: rgba(229, 185, 107, 0.2);
  color: #6d4910;
}

.action-pill.accent:hover:not(:disabled) {
  background: rgba(229, 185, 107, 0.34);
}

.action-pill:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.prompt-body-scroll,
.neg-body-scroll {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  padding: 1rem 1.15rem;
  scrollbar-width: none;
  -ms-overflow-style: none;
}

.prompt-body-scroll::-webkit-scrollbar,
.neg-body-scroll::-webkit-scrollbar {
  display: none;
}

.prompt-pre {
  margin: 0;
  color: #1e2420;
  font-family: 'Inter', 'Noto Sans TC', 'Microsoft JhengHei', sans-serif;
  font-size: 0.94rem;
  line-height: 1.8;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  user-select: text;
}

.prompt-pre.neg {
  font-size: 0.86rem;
  line-height: 1.65;
  color: #4f5851;
}

.tag-cloud {
  display: flex;
  flex-wrap: wrap;
  gap: 0.42rem;
}

.tag-chip {
  padding: 0.32rem 0.68rem;
  border: 1px solid rgba(30, 36, 32, 0.12);
  border-radius: 999px;
  background: #faf7f0;
  color: #1e2420;
  font: inherit;
  font-size: 0.84rem;
  line-height: 1.3;
  cursor: pointer;
  transition: background-color 120ms ease, border-color 120ms ease, transform 100ms ease;
}

.tag-chip:hover {
  border-color: #c4924a;
  background: rgba(229, 185, 107, 0.2);
}

.tag-chip:active {
  transform: scale(0.97);
}

.tag-chip.neg {
  background: #f6f2ea;
  color: #556058;
  font-size: 0.8rem;
}

.convert-block {
  flex-shrink: 0;
  border-top: 1px solid rgba(30, 36, 32, 0.08);
  padding: 0.75rem 1rem 0.9rem;
  background: #faf7f0;
  display: grid;
  gap: 0.5rem;
}

.convert-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.convert-head h3 {
  margin: 0;
  font-size: 0.82rem;
  font-weight: 700;
  color: #4f5851;
}

.convert-textarea {
  width: 100%;
  box-sizing: border-box;
  padding: 0.65rem 0.75rem;
  border: 1px solid rgba(30, 36, 32, 0.14);
  border-radius: 8px;
  background: #fffdf8;
  color: #1e2420;
  font: inherit;
  font-size: 0.86rem;
  line-height: 1.6;
  resize: vertical;
}

.muted-note {
  margin: 0;
  font-size: 0.8rem;
  color: #7c857e;
}

.error-box {
  margin: 0;
  padding: 0.75rem 1rem;
  border-radius: 10px;
  background: rgba(185, 72, 72, 0.1);
  color: #962f2f;
  font-size: 0.84rem;
}

.skeleton {
  display: grid;
  gap: 0.55rem;
}

.hero-skel {
  padding: 1.2rem;
  border-radius: 14px;
  background: #fffdf8;
  border: 1px solid rgba(30, 36, 32, 0.1);
}

.skeleton span {
  display: block;
  height: 16px;
  border-radius: 6px;
  background: #ede7da;
}

.skeleton span:nth-child(2) {
  width: 82%;
}

.skeleton span:nth-child(3) {
  width: 58%;
}

/* Floating Toast */
.toast {
  position: fixed;
  right: 1.4rem;
  bottom: 1.4rem;
  z-index: 150;
  padding: 0.58rem 1rem;
  border-radius: 10px;
  background: #1e2420;
  color: #fffdf8;
  font-size: 0.82rem;
  font-weight: 500;
  box-shadow: 0 10px 28px rgba(30, 36, 32, 0.25);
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

/* Lightbox */
.lightbox-backdrop {
  position: fixed;
  inset: 0;
  z-index: 160;
  display: grid;
  place-items: center;
  padding: 1.2rem;
  background: rgba(15, 20, 17, 0.78);
  backdrop-filter: blur(6px);
}

.lightbox-inner {
  position: relative;
  max-width: 92vw;
  max-height: 90vh;
}

.lightbox-inner img {
  display: block;
  max-width: 92vw;
  max-height: 90vh;
  border-radius: 12px;
}

.lightbox-close {
  position: absolute;
  top: -12px;
  right: -12px;
  width: 34px;
  height: 34px;
  border: 0;
  border-radius: 50%;
  background: #fffdf8;
  color: #1e2420;
  font-size: 0.95rem;
  cursor: pointer;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.25);
}

@media (max-width: 1080px) {
  .analyzer {
    height: auto;
    min-height: 100dvh;
    overflow: visible;
  }

  .workspace {
    grid-template-columns: 220px minmax(0, 1fr);
    overflow: visible;
  }

  .prompt-pane {
    grid-column: 1 / -1;
    min-height: 360px;
  }

  .shortcut-hint {
    display: none;
  }
}

@media (max-width: 720px) {
  .workspace {
    grid-template-columns: 1fr;
  }

  .topbar-nav {
    display: none;
  }
}
</style>
