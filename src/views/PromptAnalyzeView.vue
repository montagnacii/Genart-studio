<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import markCrest from '@/assets/mark-crest.png'
import ModelParamValue from '@/components/shared/ModelParamValue.vue'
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

type PromptMode = 'upstream_first' | 'cached_first'
type JobStatus = 'queued' | 'running' | 'done' | 'error'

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

function javaApiUrl(path: string) {
  const base = (import.meta.env.VITE_JAVA_API_BASE ?? '').replace(/\/$/, '')
  return `${base}${path}`
}

const promptMode = ref<PromptMode>('upstream_first')
const showPromptMode = false
const listTab = ref<'session' | 'history'>('session')
const jobs = ref<AnalyzeJob[]>([])
const history = ref<AnalyzeHistoryRecord[]>([])
const historyQuery = ref('')
const selectedId = ref<string | null>(null)
const historySelectedId = ref<string | null>(null)
const dragging = ref(false)
const copyHint = ref('')
const convertedPrompt = ref('')
const showConverted = ref(false)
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
      status: 'done' as const,
      error: '',
      result: record.result,
    }
  }
  const job = selected.value
  if (!job) {
    return null
  }
  return {
    status: job.status,
    error: job.error,
    result: job.result,
  }
})
const parameterRows = computed(() => {
  const parameters = display.value?.result?.parameters
  if (!parameters) {
    return []
  }
  return Object.entries(parameters).map(([key, value]) => ({
    key,
    value: typeof value === 'string' ? value : JSON.stringify(value),
  }))
})
const parameterMap = computed<Record<string, string>>(() => {
  const map: Record<string, string> = {}
  for (const row of parameterRows.value) {
    map[row.key] = row.value
  }
  return map
})
const isNovelAiResult = computed(() => /novelai/i.test(display.value?.result?.source ?? ''))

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
  const first = created[0]
  if (!selectedId.value && first) {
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
  const response = await fetch(javaApiUrl('/api/public/analyze-image-prompts'), { method: 'POST', body })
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
    copyHint.value = error instanceof Error ? error.message : '歷史紀錄沒有寫入這台瀏覽器'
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

async function copyText(text: string, hint: string) {
  if (!text) {
    return
  }
  await navigator.clipboard.writeText(text)
  copyHint.value = hint
  window.clearTimeout(copyTimer)
  copyTimer = window.setTimeout(() => {
    copyHint.value = ''
  }, 1600)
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

function onKeydown(event: KeyboardEvent) {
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
  <section class="analyzer">
    <h1 class="sr-only">圖片解析</h1>
    <header class="mast">
      <RouterLink class="mark" to="/" aria-label="回館廳">
        <img :src="markCrest" alt="">
      </RouterLink>
      <RouterLink class="link-pill" to="/prompts">Library</RouterLink>
    </header>
    <div class="toolbar">
      <label
        class="drop"
        :class="{ dragging }"
        @dragover.prevent="dragging = true"
        @dragleave.prevent="dragging = false"
        @drop.prevent="dragging = false; addFiles($event.dataTransfer?.files ?? [])"
      >
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
          multiple
          @change="addFiles(($event.target as HTMLInputElement).files ?? []); ($event.target as HTMLInputElement).value = ''"
        >
        <strong>加入圖片</strong>
        <span>PNG、JPG、WEBP。拖到這裡，或點擊選檔。</span>
      </label>
      <div class="tools">
        <label v-if="showPromptMode" class="mode">
          <span>解析模式</span>
          <select v-model="promptMode">
            <option value="upstream_first">upstream_first</option>
            <option value="cached_first">cached_first</option>
          </select>
        </label>
        <button class="reanalyze" type="button" :disabled="listTab !== 'session' || !selected" @click="reanalyzeSelected">重新解析</button>
      </div>
    </div>

    <div class="workspace">
      <aside>
        <div class="tabs" role="tablist">
          <button type="button" :class="{ active: listTab === 'session' }" @click="listTab = 'session'">本次上傳</button>
          <button type="button" :class="{ active: listTab === 'history' }" @click="listTab = 'history'">歷史紀錄</button>
        </div>
        <template v-if="listTab === 'session'">
          <div class="list-head">
            <h2>本次解析</h2>
            <button type="button" :disabled="jobs.length === 0" @click="clearJobs">清除</button>
          </div>
          <div class="scroller">
            <p v-if="jobs.length === 0" class="status">還沒有圖片。</p>
            <ul>
              <li v-for="job in visibleJobs" :key="job.id">
                <button type="button" :class="{ active: job.id === selectedId }" @click="selectedId = job.id">
                  <img :src="job.previewUrl" :alt="job.name">
                  <span>
                    <strong>{{ job.name }}</strong>
                    <em>{{ job.status === 'done' ? job.result?.source : job.status === 'error' ? '失敗' : job.status === 'running' ? '解析中' : '等待' }}</em>
                  </span>
                </button>
              </li>
            </ul>
          </div>
        </template>
        <template v-else>
          <label class="search">
            <span>搜尋檔名或正向提示詞</span>
            <input v-model="historyQuery" type="search">
          </label>
          <div class="list-head">
            <h2>瀏覽器紀錄</h2>
            <div class="actions">
              <button type="button" :disabled="history.length === 0" @click="removeAllHistory">清空歷史</button>
            </div>
          </div>
          <div class="scroller">
            <p v-if="filteredHistory.length === 0" class="status">沒有符合的歷史紀錄。</p>
            <ul>
              <li v-for="record in filteredHistory" :key="record.id">
                <button type="button" :class="{ active: record.id === historySelectedId }" @click="historySelectedId = record.id">
                  <img :src="record.thumbnailDataUrl" :alt="record.fileName">
                  <span>
                    <strong>{{ record.fileName }}</strong>
                    <em>{{ record.result.source || '未知' }}</em>
                  </span>
                </button>
                <button class="remove" type="button" aria-label="刪除這筆歷史" @click="removeHistory(record.id)">✕</button>
              </li>
            </ul>
          </div>
        </template>
      </aside>

      <article v-if="display">
        <div v-if="display.status === 'running' || display.status === 'queued'" class="skeleton" aria-busy="true">
          <span></span>
          <span></span>
          <span></span>
          <p class="status">解析中</p>
        </div>
        <p v-else-if="display.status === 'error'" class="error" role="alert">解析失敗。{{ display.error }}</p>
        <template v-else-if="display.result">
          <p class="source">偵測架構：{{ display.result.source || '未知' }}</p>
          <p v-if="copyHint" class="hint" role="status">{{ copyHint }}</p>
          <section>
            <div class="head">
              <h2>正向提示詞</h2>
              <div class="actions">
                <button v-if="isNovelAiResult" type="button" @click="convertCurrentPrompt">轉換提示詞句</button>
                <button type="button" @click="copyText(display.result.positive, '已複製正向提示詞')">複製正向</button>
              </div>
            </div>
            <pre>{{ display.result.positive || '—' }}</pre>
            <div v-if="showConverted" class="convert-result">
              <div class="head">
                <h2>轉換結果</h2>
                <button type="button" :disabled="!convertedPrompt" @click="copyText(convertedPrompt, '已複製轉換結果')">一鍵複製</button>
              </div>
              <textarea v-model="convertedPrompt" rows="6" placeholder="按「轉換提示詞句」後，結果會出現在這裡，也可以直接修改。"></textarea>
            </div>
          </section>
          <section>
            <div class="head">
              <h2>負向提示詞</h2>
              <button type="button" @click="copyText(display.result.negative, '已複製負向提示詞')">複製負向</button>
            </div>
            <pre>{{ display.result.negative || '—' }}</pre>
          </section>
          <section>
            <div class="head">
              <h2>參數</h2>
            </div>
            <ul class="params">
              <li v-for="row in parameterRows" :key="row.key">
                <span>{{ row.key }}</span>
                <ModelParamValue
                  v-if="isModelParameterKey(row.key)"
                  :param-key="row.key"
                  :raw-value="row.value"
                  :all-params="parameterMap"
                  align="left"
                  @copy="(text, label) => copyText(text, label)"
                />
                <button v-else type="button" @click="copyText(row.value, `已複製 ${row.key}`)">{{ row.value }}</button>
              </li>
            </ul>
          </section>
        </template>
      </article>
      <article v-else class="empty">
        <p>選擇一張圖片，或先加入新的檔案。可用左右方向鍵切換。</p>
      </article>
    </div>
  </section>
</template>

<style scoped>
.analyzer {
  display: flex;
  flex-direction: column;
  gap: 16px;
  width: 100%;
  height: 100svh;
  margin: 0;
  padding: 16px 20px 20px;
  overflow: hidden;
  background: var(--paper-cream);
  color: var(--ink-dark);
  font-family: 'Cormorant Garamond', 'Noto Serif TC', serif;
}

.mast {
  display: flex;
  flex: none;
  align-items: center;
  gap: 16px;
}

.mark,
.link-pill {
  color: var(--ink-dark);
  text-decoration: none;
}

.mark {
  display: grid;
  width: 40px;
  height: 40px;
  place-items: center;
  background: transparent;
}

.mark img {
  display: block;
  width: 40px;
  height: 40px;
  object-fit: contain;
}

.link-pill {
  border-radius: 999px;
  background: var(--paper-aged);
  padding: 8px 14px;
  font: inherit;
  font-size: 16px;
  font-weight: 600;
}

.link-pill:hover {
  background: var(--sunlight-gold);
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
}

.toolbar,
.tools,
.tabs,
.list-head,
.head,
.actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
}

.toolbar {
  align-items: stretch;
}

.drop {
  display: grid;
  flex: 1 1 20rem;
  gap: 4px;
  min-height: 64px;
  place-content: center;
  padding: 12px 16px;
  border: 0;
  border-radius: 999px;
  background: var(--sunlight-gold);
  color: var(--ink-dark);
  font-family: 'Microsoft JhengHei', '微軟正黑體', sans-serif;
  text-align: center;
  cursor: pointer;
  transition: background-color 300ms cubic-bezier(0.22, 1, 0.36, 1), transform 300ms cubic-bezier(0.22, 1, 0.36, 1);
}

.drop:hover {
  background: #efc77d;
}

.drop:active {
  transform: scale(0.98);
}

.drop.dragging {
  background: #e2b56a;
}

.drop strong {
  font-size: 18px;
  font-weight: 600;
  line-height: 28px;
}

.drop span {
  font-size: 14px;
  font-weight: 400;
  line-height: 20px;
}

.drop input {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
}

.tools {
  align-content: center;
}

.reanalyze {
  width: 5.75rem;
  height: 5.75rem;
  padding: 0;
  border-radius: 50%;
  background: var(--sunlight-gold);
  font-size: 15px;
  line-height: 1.2;
  letter-spacing: 0.06em;
}

.reanalyze:hover:not(:disabled) {
  background: #efc77d;
}

.mode {
  display: grid;
  gap: 4px;
  color: var(--ink-dark);
  font-family: 'Microsoft JhengHei', '微軟正黑體', sans-serif;
  font-size: 12px;
  font-weight: 500;
  line-height: 16px;
}

.mode select,
.search input,
button {
  border: 0;
  border-radius: 999px;
  background: var(--paper-aged);
  color: var(--ink-dark);
  font-family: 'Microsoft JhengHei', '微軟正黑體', sans-serif;
  cursor: pointer;
  transition: background-color 300ms cubic-bezier(0.22, 1, 0.36, 1);
}

.mode select,
button {
  padding: 8px 12px;
  font-size: 14px;
  font-weight: 600;
  line-height: 20px;
}

button:hover,
.mode select:hover,
.search input:hover {
  background: #ddd4c4;
}

button:active {
  transform: scale(0.98);
}

button:focus-visible,
.mode select:focus-visible,
.search input:focus-visible,
.drop:focus-within {
  outline: 2px solid var(--sunlight-gold);
  outline-offset: 2px;
}

button:disabled {
  cursor: not-allowed;
  opacity: 0.45;
}

.workspace {
  display: grid;
  grid-template-columns: 22rem minmax(0, 1fr);
  gap: 16px;
  min-height: 0;
  flex: 1;
}

aside,
article {
  min-height: 0;
  border: 1px solid rgba(30, 36, 32, 0.16);
  border-radius: 12px;
  background: #fffdf8;
}

aside {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px;
  overflow: hidden;
}

.tabs button.active {
  background: var(--sunlight-gold);
  color: var(--ink-dark);
}

.list-head,
.head {
  justify-content: space-between;
}

.list-head h2,
.head h2,
.source {
  margin: 0;
  color: var(--ink-dark);
  font-size: 18px;
  font-weight: 500;
  line-height: 28px;
}

.search {
  display: grid;
  gap: 4px;
  color: var(--ink-muted);
  font-family: 'Microsoft JhengHei', '微軟正黑體', sans-serif;
  font-size: 12px;
  font-weight: 500;
  line-height: 16px;
}

.search input {
  padding: 8px 12px;
  font-size: 16px;
  font-weight: 400;
  line-height: 24px;
}

.scroller {
  min-height: 0;
  flex: 1;
  overflow: auto;
}

ul {
  display: grid;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

ul li {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 8px;
  align-items: center;
}

ul button {
  display: flex;
  gap: 12px;
  width: 100%;
  padding: 8px;
  text-align: left;
}

ul button.active {
  background: var(--sunlight-gold);
}

.remove {
  padding: 8px;
}

ul img {
  width: 48px;
  height: 48px;
  border-radius: 8px;
  background: var(--paper-aged);
  object-fit: cover;
}

ul strong,
ul em {
  display: block;
}

ul strong {
  font-size: 14px;
  font-weight: 500;
  line-height: 20px;
  overflow-wrap: anywhere;
}

ul em,
.status,
.hint {
  color: var(--ink-muted);
  font-size: 12px;
  font-style: normal;
  font-weight: 500;
  line-height: 16px;
}

article {
  display: grid;
  align-content: start;
  gap: 16px;
  padding: 16px;
  overflow: auto;
}

.empty {
  place-items: center;
  align-content: center;
}

.empty p,
.status,
.hint,
.error,
.source {
  margin: 0;
}

.empty p {
  max-width: 28rem;
  color: var(--ink-dark);
  font-size: 16px;
  font-weight: 400;
  line-height: 24px;
  text-wrap: pretty;
}

.hint {
  color: var(--botanical-emerald);
}

.error {
  color: #9a3412;
  font-size: 14px;
  line-height: 20px;
}

section {
  display: grid;
  gap: 8px;
}

pre,
.convert-result textarea {
  max-height: 12rem;
  margin: 0;
  overflow: auto;
  padding: 12px;
  border: 1px solid rgba(30, 36, 32, 0.16);
  border-radius: 8px;
  background: var(--paper-aged);
  color: var(--ink-dark);
  font-family: 'Microsoft JhengHei', '微軟正黑體', sans-serif;
  font-size: 16px;
  line-height: 24px;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.convert-result {
  display: grid;
  gap: 8px;
}

.convert-result textarea {
  width: 100%;
  min-height: 8rem;
  resize: vertical;
}

.params {
  display: grid;
  gap: 8px;
}

.params li {
  display: grid;
  grid-template-columns: minmax(8rem, 32%) minmax(0, 1fr);
  gap: 12px;
  padding: 8px 12px;
  border: 1px solid rgba(30, 36, 32, 0.16);
  border-radius: 8px;
}

.params span {
  color: var(--ink-muted);
  font-size: 14px;
  font-weight: 500;
  line-height: 20px;
}

.params button {
  padding: 0;
  border: 0;
  background: transparent;
  font-size: 14px;
  font-weight: 400;
  line-height: 20px;
  text-align: left;
  overflow-wrap: anywhere;
}

.skeleton {
  display: grid;
  gap: 8px;
}

.skeleton span {
  display: block;
  height: 16px;
  border-radius: 8px;
  background: var(--paper-aged);
}

.skeleton span:nth-child(2) {
  width: 80%;
}

.skeleton span:nth-child(3) {
  width: 56%;
}

@media (max-width: 800px) {
  .analyzer {
    height: auto;
    min-height: 100svh;
    overflow: visible;
  }

  .workspace {
    grid-template-columns: 1fr;
  }

  .scroller {
    max-height: 16rem;
  }
}

@media (prefers-reduced-motion: reduce) {
  .drop,
  button,
  .mode select,
  .search input {
    transition: none;
  }
}
</style>
