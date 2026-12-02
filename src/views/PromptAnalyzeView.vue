<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import {
  clearAnalyzeHistory,
  deleteAnalyzeHistory,
  listAnalyzeHistory,
  saveAnalyzeHistory,
  thumbnailDataUrl,
  type AnalyzeHistoryRecord,
  type AnalyzeResult,
} from '@/lib/analyzeHistoryDb'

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

const promptMode = ref<PromptMode>('upstream_first')
const listTab = ref<'session' | 'history'>('session')
const jobs = ref<AnalyzeJob[]>([])
const history = ref<AnalyzeHistoryRecord[]>([])
const historyQuery = ref('')
const selectedId = ref<string | null>(null)
const historySelectedId = ref<string | null>(null)
const dragging = ref(false)
const showRawJson = ref(false)
const copyHint = ref('')
let copyTimer = 0
let pumping = false

const selected = computed(() => jobs.value.find((job) => job.id === selectedId.value) ?? null)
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
      name: record.fileName,
      imageUrl: record.thumbnailDataUrl,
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
    name: job.name,
    imageUrl: job.previewUrl,
    status: job.status,
    error: job.error,
    result: job.result,
  }
})
const formattedJson = computed(() =>
  display.value?.result ? JSON.stringify(display.value.result, null, 2) : '',
)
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
  if (!selectedId.value) {
    selectedId.value = created[0].id
  }
  void pump()
}

async function analyze(job: AnalyzeJob, mode: PromptMode): Promise<AnalyzeResult> {
  const body = new FormData()
  body.append('file', job.file)
  body.append('prompt_mode', mode)
  const response = await fetch('/api/public/analyze-image-prompts', { method: 'POST', body })
  const payload = await response.json().catch(() => null) as { success?: boolean, message?: string, data?: AnalyzeResult } | null
  if (!response.ok || !payload?.success || !payload.data) {
    throw new Error(payload?.message || `解析失敗（${response.status}）`)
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

function exportHistory() {
  const blob = new Blob([JSON.stringify(history.value, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = 'genart-analyze-history.json'
  link.click()
  URL.revokeObjectURL(url)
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
  const entries = listTab.value === 'history' ? filteredHistory.value : jobs.value
  if (entries.length === 0) {
    return
  }
  const currentId = listTab.value === 'history' ? historySelectedId.value : selectedId.value
  const index = Math.max(0, entries.findIndex((entry) => entry.id === currentId))
  const next = (index + offset + entries.length) % entries.length
  if (listTab.value === 'history') {
    historySelectedId.value = entries[next].id
    return
  }
  selectedId.value = entries[next].id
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
    <header class="intro">
      <p class="section-kicker">Analyze</p>
      <h1>圖片解析</h1>
      <p>不必登入。解析不會寫進伺服器資料庫。成功的結果會留在這台瀏覽器，最多 50 筆。可選檔、拖曳，或按 Ctrl+V 貼上。</p>
    </header>

    <div class="layout">
      <aside>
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
          <span>PNG、JPG、WEBP</span>
        </label>
        <div class="mode">
          <label>
            prompt_mode
            <select v-model="promptMode">
              <option value="upstream_first">upstream_first</option>
              <option value="cached_first">cached_first</option>
            </select>
          </label>
          <button type="button" :disabled="listTab !== 'session' || !selected" @click="reanalyzeSelected">重新解析目前這張</button>
        </div>
        <div class="tabs" role="tablist">
          <button type="button" :class="{ active: listTab === 'session' }" @click="listTab = 'session'">本次上傳</button>
          <button type="button" :class="{ active: listTab === 'history' }" @click="listTab = 'history'">歷史紀錄（最多 50 筆）</button>
        </div>
        <template v-if="listTab === 'session'">
          <div class="list-head">
            <h2>本次解析清單</h2>
            <button type="button" :disabled="jobs.length === 0" @click="clearJobs">清除</button>
          </div>
          <ul>
            <li v-for="job in jobs" :key="job.id">
              <button type="button" :class="{ active: job.id === selectedId }" @click="selectedId = job.id">
                <img :src="job.previewUrl" alt="">
                <span>
                  <strong>{{ job.name }}</strong>
                  <em>{{ job.status === 'done' ? job.result?.source : job.status === 'error' ? '失敗' : job.status === 'running' ? '解析中' : '等待' }}</em>
                </span>
              </button>
            </li>
          </ul>
        </template>
        <template v-else>
          <label class="search">
            搜尋檔名或正向提示詞
            <input v-model="historyQuery" type="search">
          </label>
          <div class="list-head">
            <button type="button" :disabled="history.length === 0" @click="exportHistory">匯出 JSON</button>
            <button type="button" :disabled="history.length === 0" @click="removeAllHistory">清空全部歷史紀錄</button>
          </div>
          <ul>
            <li v-for="record in filteredHistory" :key="record.id">
              <button type="button" :class="{ active: record.id === historySelectedId }" @click="historySelectedId = record.id">
                <img :src="record.thumbnailDataUrl" alt="">
                <span>
                  <strong>{{ record.fileName }}</strong>
                  <em>{{ record.result.source || '未知' }}</em>
                </span>
              </button>
              <button class="remove" type="button" aria-label="刪除這筆歷史" @click="removeHistory(record.id)">✕</button>
            </li>
          </ul>
          <p v-if="filteredHistory.length === 0" class="status">沒有符合的歷史紀錄。</p>
        </template>
      </aside>

      <article v-if="display">
        <img class="preview" :src="display.imageUrl" :alt="display.name">
        <p v-if="display.status === 'running' || display.status === 'queued'" class="status">解析中…</p>
        <p v-else-if="display.status === 'error'" class="error">{{ display.error }}</p>
        <template v-else-if="display.result">
          <p class="source">偵測架構：{{ display.result.source || '未知' }}</p>
          <p v-if="copyHint" class="hint" role="status">{{ copyHint }}</p>
          <section>
            <div class="head">
              <h2>正向提示詞</h2>
              <button type="button" @click="copyText(display.result.positive, '已複製正向提示詞')">複製正向</button>
            </div>
            <pre>{{ display.result.positive || '—' }}</pre>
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
              <button type="button" @click="showRawJson = !showRawJson">{{ showRawJson ? '參數表格' : '原始 JSON' }}</button>
              <button type="button" @click="copyText(formattedJson, '已複製 JSON')">複製完整 JSON</button>
            </div>
            <pre v-if="showRawJson">{{ formattedJson }}</pre>
            <table v-else>
              <tbody>
                <tr v-for="row in parameterRows" :key="row.key">
                  <th scope="row">{{ row.key }}</th>
                  <td>
                    <button type="button" @click="copyText(row.value, `已複製 ${row.key}`)">{{ row.value }}</button>
                  </td>
                </tr>
              </tbody>
            </table>
          </section>
        </template>
      </article>
      <article v-else class="empty">
        <p>左邊加入圖片後，可用 ← → 切換檢視。</p>
      </article>
    </div>
  </section>
</template>

<style scoped>
.analyzer {
  width: min(96rem, calc(100% - 2rem));
  margin: 0 auto;
  padding: 2rem 0 4rem;
  color: #1c1914;
}

.intro h1 {
  margin: 0 0 0.4rem;
  color: #1c1914;
}

.intro p {
  max-width: 40rem;
  color: #3d3830;
}

.layout {
  display: grid;
  grid-template-columns: 22rem minmax(0, 1fr);
  gap: 1.25rem;
  margin-top: 1.25rem;
}

aside,
article {
  border: 1px solid #cfc6b6;
  background: #f7f3ea;
}

aside {
  display: grid;
  align-content: start;
  gap: 0.8rem;
  padding: 0.8rem;
}

.drop {
  display: grid;
  gap: 0.2rem;
  min-height: 5.5rem;
  place-items: center;
  padding: 0.8rem;
  border: 1px dashed #8d8270;
  background: #fffdf8;
  text-align: center;
  cursor: pointer;
}

.drop.dragging {
  border-color: #8a5a12;
  background: #fff4d8;
}

.drop input {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
}

.tabs,
.mode,
.list-head,
.head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.4rem;
}

.mode {
  display: grid;
}

.mode select,
button {
  border: 1px solid #8d8270;
  background: #fffdf8;
  color: #1c1914;
  cursor: pointer;
}

.mode select {
  margin-left: 0.4rem;
  padding: 0.25rem;
}

button {
  padding: 0.28rem 0.5rem;
}

.tabs button.active {
  background: #1c1914;
  color: #f7f3ea;
}

.search {
  display: grid;
  gap: 0.3rem;
}

.search input {
  padding: 0.4rem 0.5rem;
  border: 1px solid #8d8270;
  background: #fffdf8;
  color: #1c1914;
}

ul li {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 0.25rem;
  align-items: center;
}

.remove {
  padding: 0.2rem 0.4rem;
}

ul {
  display: grid;
  gap: 0.4rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

ul button {
  display: flex;
  gap: 0.5rem;
  width: 100%;
  padding: 0.35rem;
  text-align: left;
}

ul button.active {
  outline: 2px solid #8a5a12;
}

ul img,
.preview {
  background: #fff;
  object-fit: contain;
}

ul img {
  width: 3rem;
  height: 3rem;
}

ul strong,
ul em {
  display: block;
}

ul em {
  color: #5c5348;
  font-style: normal;
  font-size: 0.8rem;
}

article {
  display: grid;
  align-content: start;
  gap: 0.9rem;
  padding: 1rem;
}

.preview {
  width: 100%;
  max-height: 46vh;
}

.source,
.hint,
.status,
.error,
.empty p {
  margin: 0;
}

.source {
  font-size: 1.05rem;
  font-weight: 700;
}

.hint {
  color: #8a5a12;
}

.error {
  color: #8d2a2a;
}

section {
  display: grid;
  gap: 0.4rem;
}

pre,
table {
  margin: 0;
  font-family: 'Microsoft JhengHei', '微軟正黑體', 'Noto Sans TC', sans-serif;
  font-size: 16px;
  line-height: 1.55;
}

pre {
  max-height: 16rem;
  overflow: auto;
  padding: 0.75rem;
  border: 1px solid #cfc6b6;
  background: #fffdf8;
  color: #1c1914;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

table {
  width: 100%;
  border-collapse: collapse;
  background: #fffdf8;
}

th,
td {
  padding: 0.4rem 0.5rem;
  border-bottom: 1px solid #e4dccb;
  vertical-align: top;
  text-align: left;
}

th {
  width: 32%;
  color: #4d463c;
}

td button {
  padding: 0;
  border: 0;
  background: transparent;
  font: inherit;
  text-align: left;
  overflow-wrap: anywhere;
}

@media (max-width: 800px) {
  .layout {
    grid-template-columns: 1fr;
  }
}
</style>
