<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'

export type UploadArtworkEntry = {
  file: File
  title: string
  isPng: boolean
  sourceTool: string
  positivePrompt: string
  negativePrompt: string
}

type QueuedFile = {
  id: string
  file: File
  isPng: boolean
  formatLabel: string
  title: string
  sourceTool: string
  positivePrompt: string
  negativePrompt: string
  showNegative: boolean
  previewUrl: string
  sizeLabel: string
}

const MODEL_SOURCE_SUGGESTIONS = [
  'Midjourney',
  'NovelAI',
  'PixAI',
  'ComfyUI',
  'Stable Diffusion',
  'Flux',
  'Niji Journey',
  'DALL·E',
  'Imagen',
]

const props = defineProps<{
  open: boolean
}>()

const emit = defineEmits<{
  close: []
  upload: [items: UploadArtworkEntry[]]
}>()

const fileInput = ref<HTMLInputElement | null>(null)
const dragging = ref(false)
const queue = ref<QueuedFile[]>([])
const skippedNote = ref('')
const validationError = ref('')

const hasPng = computed(() => queue.value.some((item) => item.isPng))
const hasManualFormat = computed(() => queue.value.some((item) => !item.isPng))
const incompleteCount = computed(
  () =>
    queue.value.filter(
      (item) => !item.isPng && (!item.sourceTool.trim() || !item.positivePrompt.trim()),
    ).length,
)
const canSubmit = computed(() => queue.value.length > 0 && incompleteCount.value === 0)

function isPngFile(fileName: string): boolean {
  return /\.png$/i.test(fileName)
}

function isSupportedImage(fileName: string): boolean {
  return /\.(png|jpe?g)$/i.test(fileName)
}

function formatLabelFor(fileName: string): string {
  if (/\.png$/i.test(fileName)) return 'PNG'
  if (/\.jpeg$/i.test(fileName)) return 'JPEG'
  return 'JPG'
}

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`
}

function clearQueue() {
  for (const item of queue.value) {
    URL.revokeObjectURL(item.previewUrl)
  }
  queue.value = []
  skippedNote.value = ''
  validationError.value = ''
}

function defaultTitleFor(fileName: string): string {
  return fileName.replace(/\.(png|jpe?g)$/i, '').trim() || fileName
}

function addFiles(list: FileList | File[]) {
  const incoming = [...list]
  if (incoming.length === 0) {
    return
  }
  let skipped = 0
  const existingKeys = new Set(queue.value.map((q) => `${q.file.name}:${q.file.size}`))
  const next: QueuedFile[] = []
  for (const file of incoming) {
    if (!isSupportedImage(file.name)) {
      skipped += 1
      continue
    }
    const key = `${file.name}:${file.size}`
    if (existingKeys.has(key)) {
      continue
    }
    existingKeys.add(key)
    const png = isPngFile(file.name)
    next.push({
      id: `${key}:${Date.now()}:${Math.random().toString(36).slice(2, 6)}`,
      file,
      isPng: png,
      formatLabel: formatLabelFor(file.name),
      title: '',
      sourceTool: '',
      positivePrompt: '',
      negativePrompt: '',
      showNegative: false,
      previewUrl: URL.createObjectURL(file),
      sizeLabel: formatBytes(file.size),
    })
  }
  if (next.length > 0) {
    queue.value = [...queue.value, ...next]
    validationError.value = ''
  }
  skippedNote.value =
    skipped > 0 ? `已略過 ${skipped} 個不支援的檔案（目前僅支援 PNG、JPG、JPEG 格式）。` : ''
}

function removeItem(id: string) {
  const target = queue.value.find((item) => item.id === id)
  if (target) {
    URL.revokeObjectURL(target.previewUrl)
  }
  queue.value = queue.value.filter((item) => item.id !== id)
  if (incompleteCount.value === 0) {
    validationError.value = ''
  }
}

function onInputChange(event: Event) {
  const input = event.target as HTMLInputElement
  if (input.files) {
    addFiles(input.files)
  }
  input.value = ''
}

function onDrop(event: DragEvent) {
  dragging.value = false
  if (event.dataTransfer?.files) {
    addFiles(event.dataTransfer.files)
  }
}

function onSubmit() {
  if (queue.value.length === 0) {
    return
  }
  if (incompleteCount.value > 0) {
    validationError.value = `尚有 ${incompleteCount.value} 張 JPG / JPEG 圖片未填寫模型來源或提示詞。`
    return
  }
  validationError.value = ''
  const items: UploadArtworkEntry[] = queue.value.map((item) => ({
    file: item.file,
    title: item.title.trim(),
    isPng: item.isPng,
    sourceTool: item.sourceTool.trim(),
    positivePrompt: item.positivePrompt.trim(),
    negativePrompt: item.negativePrompt.trim(),
  }))
  emit('upload', items)
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    emit('close')
  }
}

watch(
  () => props.open,
  (open) => {
    if (open) {
      document.addEventListener('keydown', onKeydown)
      return
    }
    document.removeEventListener('keydown', onKeydown)
    dragging.value = false
    clearQueue()
  },
)

onUnmounted(() => {
  document.removeEventListener('keydown', onKeydown)
  clearQueue()
})
</script>

<template>
  <Teleport to="body">
    <Transition name="modal-fade">
      <div v-if="open" class="upload-overlay" @click.self="emit('close')">
        <form
          class="upload-dialog"
          :class="{ wide: hasManualFormat }"
          role="dialog"
          aria-modal="true"
          aria-labelledby="upload-title"
          @submit.prevent="onSubmit"
        >
          <div class="dialog-head">
            <div>
              <p class="dialog-kicker">Upload</p>
              <h2 id="upload-title" class="font-display">上傳作品</h2>
            </div>
            <button class="close-btn" type="button" aria-label="關閉上傳視窗" @click="emit('close')">
              ✕
            </button>
          </div>

          <p class="dialog-desc">
            拖曳或選取 PNG、JPG、JPEG 圖片。PNG 會自動解析提示詞與模型參數；JPG / JPEG 不需透過解析工具，填寫模型來源與提示詞即可上傳。
          </p>

          <label
            class="drop-zone"
            :class="{ dragging, compact: queue.length > 0 }"
            @dragover.prevent="dragging = true"
            @dragleave.prevent="dragging = false"
            @drop.prevent="onDrop"
          >
            <input
              ref="fileInput"
              type="file"
              accept="image/png,image/jpeg,.png,.jpg,.jpeg"
              multiple
              @change="onInputChange"
            >
            <span class="drop-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
                <path d="M12 16V4" />
                <path d="m7 9 5-5 5 5" />
                <path d="M20 16.5v2a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5v-2" />
              </svg>
            </span>
            <span class="drop-title">
              {{ queue.length > 0 ? '繼續拖曳或點擊加入更多圖片' : '拖曳圖片到這裡，或點擊選擇檔案' }}
            </span>
            <span class="drop-hint">支援批次多選 · 接受 PNG、JPG、JPEG 格式</span>
          </label>

          <p v-if="skippedNote" class="skip-note" role="status">{{ skippedNote }}</p>
          <p v-if="validationError" class="error-note" role="alert">{{ validationError }}</p>

          <datalist id="artwork-model-sources">
            <option v-for="source in MODEL_SOURCE_SUGGESTIONS" :key="source" :value="source" />
          </datalist>

          <ul v-if="queue.length > 0" class="file-queue">
            <li
              v-for="item in queue"
              :key="item.id"
              class="queue-item"
              :class="{ 'is-manual': !item.isPng }"
            >
              <div class="queue-row">
                <img class="queue-thumb" :src="item.previewUrl" :alt="item.file.name">
                <div class="queue-meta">
                  <input
                    v-model="item.title"
                    class="queue-title-input"
                    type="text"
                    maxlength="160"
                    :placeholder="`標題（留空將使用：${defaultTitleFor(item.file.name)}）`"
                    :aria-label="`${item.file.name} 的作品標題`"
                  >
                  <div class="queue-subline">
                    <span class="format-badge" :class="item.isPng ? 'badge-png' : 'badge-jpg'">
                      {{ item.isPng ? 'PNG · 自動解析' : `${item.formatLabel} · 需填來源與提示詞` }}
                    </span>
                    <span class="queue-size">{{ item.file.name }} · {{ item.sizeLabel }}</span>
                  </div>
                </div>
                <button
                  class="queue-remove"
                  type="button"
                  aria-label="移除此檔案"
                  @click="removeItem(item.id)"
                >
                  ✕
                </button>
              </div>

              <div v-if="!item.isPng" class="manual-fields">
                <label class="field-label">
                  <span>模型來源 <em class="required-mark">*</em></span>
                  <input
                    v-model="item.sourceTool"
                    class="manual-input"
                    type="text"
                    list="artwork-model-sources"
                    maxlength="120"
                    required
                    placeholder="例如：Midjourney、NovelAI、PixAI、ComfyUI、Flux..."
                    :aria-label="`${item.file.name} 的模型來源`"
                  >
                </label>

                <label class="field-label">
                  <span>提示詞（Prompt） <em class="required-mark">*</em></span>
                  <textarea
                    v-model="item.positivePrompt"
                    class="manual-textarea"
                    rows="2"
                    maxlength="20000"
                    required
                    placeholder="輸入這張圖片所使用的提示詞句..."
                    :aria-label="`${item.file.name} 的提示詞`"
                  />
                </label>

                <div class="neg-section">
                  <button
                    class="neg-toggle"
                    type="button"
                    @click="item.showNegative = !item.showNegative"
                  >
                    {{ item.showNegative ? '▾ 收合負向提示詞' : '▸ 補充負向提示詞（選填）' }}
                  </button>
                  <textarea
                    v-if="item.showNegative"
                    v-model="item.negativePrompt"
                    class="manual-textarea"
                    rows="2"
                    maxlength="20000"
                    placeholder="輸入負向提示詞（Negative Prompt）..."
                    :aria-label="`${item.file.name} 的負向提示詞`"
                  />
                </div>
              </div>
            </li>
          </ul>

          <div class="dialog-foot">
            <span class="foot-count" :class="{ 'foot-warn': incompleteCount > 0 }">
              <template v-if="queue.length === 0">尚未選擇檔案</template>
              <template v-else-if="incompleteCount > 0">
                已選擇 {{ queue.length }} 張圖片 · 尚有 {{ incompleteCount }} 張需填寫模型來源與提示詞
              </template>
              <template v-else>已選擇 {{ queue.length }} 張圖片</template>
            </span>
            <div class="foot-actions">
              <button class="outline-btn" type="button" @click="emit('close')">取消</button>
              <button class="ink-btn" type="submit" :disabled="!canSubmit">
                {{ hasPng ? '開始上傳並解析' : '開始上傳' }}
              </button>
            </div>
          </div>
        </form>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.upload-overlay {
  position: fixed;
  inset: 0;
  z-index: 95;
  display: grid;
  place-items: center;
  padding: 1.25rem;
  background: rgba(15, 20, 17, 0.52);
  backdrop-filter: blur(5px);
}

.upload-dialog {
  display: grid;
  gap: 1rem;
  width: min(34rem, 100%);
  max-height: 88vh;
  overflow: auto;
  padding: 1.55rem 1.7rem;
  border: 1px solid rgba(30, 36, 32, 0.12);
  border-radius: 20px;
  background: #fffdf8;
  color: #1e2420;
  box-shadow: 0 20px 50px rgba(15, 20, 17, 0.2);
  transition: width 180ms ease;
}

.upload-dialog.wide {
  width: min(40rem, 100%);
}

.dialog-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem;
}

.dialog-kicker {
  margin: 0 0 0.15rem;
  color: #9c722d;
  font-size: 0.72rem;
  font-weight: 700;
  letter-spacing: 0.14em;
  text-transform: uppercase;
}

.dialog-head h2 {
  margin: 0;
  font-size: 1.5rem;
  font-weight: 700;
  color: #1e2420;
}

.close-btn {
  display: grid;
  width: 32px;
  height: 32px;
  place-items: center;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: #6b746e;
  font-size: 0.95rem;
  cursor: pointer;
  transition: background-color 150ms ease, color 150ms ease;
}

.close-btn:hover {
  background: rgba(30, 36, 32, 0.07);
  color: #1e2420;
}

.dialog-desc {
  margin: 0;
  color: #5c665e;
  font-size: 0.88rem;
  line-height: 1.55;
}

.drop-zone {
  position: relative;
  display: grid;
  justify-items: center;
  gap: 0.45rem;
  padding: 2.1rem 1.25rem;
  border: 1.5px dashed rgba(30, 36, 32, 0.22);
  border-radius: 16px;
  background: #f6f2ea;
  text-align: center;
  cursor: pointer;
  transition: border-color 180ms ease, background-color 180ms ease, transform 180ms ease;
}

.drop-zone.compact {
  padding: 1.15rem 1rem;
}

.drop-zone:hover,
.drop-zone.dragging {
  border-color: #c4924a;
  background: rgba(229, 185, 107, 0.16);
}

.drop-zone input {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
}

.drop-icon {
  display: grid;
  width: 44px;
  height: 44px;
  place-items: center;
  border-radius: 999px;
  background: #fffdf8;
  color: #7a5417;
  box-shadow: 0 2px 8px rgba(30, 36, 32, 0.08);
}

.drop-zone.compact .drop-icon {
  width: 34px;
  height: 34px;
}

.drop-title {
  color: #1e2420;
  font-size: 0.92rem;
  font-weight: 600;
}

.drop-hint {
  color: #778079;
  font-size: 0.78rem;
}

.skip-note {
  margin: 0;
  padding: 0.55rem 0.8rem;
  border-radius: 10px;
  background: rgba(217, 130, 43, 0.14);
  color: #8f4f0e;
  font-size: 0.8rem;
}

.error-note {
  margin: 0;
  padding: 0.55rem 0.8rem;
  border-radius: 10px;
  background: rgba(185, 72, 72, 0.12);
  color: #9e2f2f;
  font-size: 0.8rem;
}

.file-queue {
  display: grid;
  gap: 0.65rem;
  max-height: 24rem;
  overflow: auto;
  margin: 0;
  padding: 0.1rem;
  list-style: none;
}

.queue-item {
  display: grid;
  gap: 0.65rem;
  padding: 0.55rem 0.65rem;
  border: 1px solid rgba(30, 36, 32, 0.1);
  border-radius: 12px;
  background: #f6f2ea;
}

.queue-item.is-manual {
  padding: 0.75rem 0.85rem;
  border-color: rgba(156, 114, 45, 0.28);
}

.queue-row {
  display: flex;
  align-items: center;
  gap: 0.7rem;
}

.queue-thumb {
  width: 44px;
  height: 44px;
  flex: none;
  border-radius: 8px;
  object-fit: cover;
  background: #e6dfd1;
}

.queue-meta {
  display: grid;
  gap: 0.28rem;
  min-width: 0;
  flex: 1;
}

.queue-title-input {
  width: 100%;
  padding: 0.34rem 0.55rem;
  border: 1px solid rgba(30, 36, 32, 0.16);
  border-radius: 8px;
  background: #fffdf8;
  color: #1e2420;
  font: inherit;
  font-size: 0.85rem;
  font-weight: 600;
}

.queue-title-input:focus {
  outline: none;
  border-color: #1e2420;
}

.queue-subline {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  min-width: 0;
}

.format-badge {
  flex: none;
  padding: 0.1rem 0.45rem;
  border-radius: 999px;
  font-size: 0.68rem;
  font-weight: 700;
  letter-spacing: 0.02em;
}

.badge-png {
  background: rgba(30, 36, 32, 0.08);
  color: #3d4740;
}

.badge-jpg {
  background: rgba(196, 146, 74, 0.2);
  color: #7a5417;
}

.queue-size {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: #778079;
  font-size: 0.72rem;
  font-variant-numeric: tabular-nums;
}

.queue-remove {
  display: grid;
  width: 28px;
  height: 28px;
  flex: none;
  place-items: center;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: #778079;
  font-size: 0.82rem;
  cursor: pointer;
}

.queue-remove:hover {
  background: rgba(185, 72, 72, 0.12);
  color: #a93838;
}

.manual-fields {
  display: grid;
  gap: 0.55rem;
  padding-top: 0.55rem;
  border-top: 1px dashed rgba(30, 36, 32, 0.12);
}

.field-label {
  display: grid;
  gap: 0.26rem;
  color: #3d4740;
  font-size: 0.78rem;
  font-weight: 600;
}

.required-mark {
  color: #b5453a;
  font-style: normal;
}

.manual-input,
.manual-textarea {
  width: 100%;
  padding: 0.45rem 0.62rem;
  border: 1px solid rgba(30, 36, 32, 0.16);
  border-radius: 9px;
  background: #fffdf8;
  color: #1e2420;
  font: inherit;
  font-size: 0.84rem;
  font-weight: 400;
  line-height: 1.45;
}

.manual-textarea {
  resize: vertical;
}

.manual-input:focus,
.manual-textarea:focus {
  outline: none;
  border-color: #9c722d;
  box-shadow: 0 0 0 2px rgba(156, 114, 45, 0.14);
}

.neg-section {
  display: grid;
  gap: 0.35rem;
}

.neg-toggle {
  justify-self: start;
  padding: 0;
  border: 0;
  background: transparent;
  color: #6b746e;
  font: inherit;
  font-size: 0.76rem;
  font-weight: 600;
  cursor: pointer;
}

.neg-toggle:hover {
  color: #1e2420;
}

.dialog-foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding-top: 0.65rem;
  border-top: 1px solid rgba(30, 36, 32, 0.08);
}

.foot-count {
  color: #6b746e;
  font-size: 0.82rem;
}

.foot-count.foot-warn {
  color: #9c5b15;
  font-weight: 600;
}

.foot-actions {
  display: flex;
  gap: 0.55rem;
}

.ink-btn,
.outline-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 38px;
  padding: 0.45rem 1.05rem;
  border-radius: 10px;
  font: inherit;
  font-size: 0.88rem;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 150ms ease, border-color 150ms ease, opacity 150ms ease;
}

.ink-btn {
  border: 1px solid #1e2420;
  background: #1e2420;
  color: #fffdf8;
}

.ink-btn:hover:not(:disabled) {
  background: #313b35;
}

.ink-btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.outline-btn {
  border: 1px solid rgba(30, 36, 32, 0.2);
  background: #fffdf8;
  color: #1e2420;
}

.outline-btn:hover {
  border-color: #1e2420;
  background: rgba(30, 36, 32, 0.05);
}

.modal-fade-enter-active,
.modal-fade-leave-active {
  transition: opacity 160ms ease;
}

.modal-fade-enter-from,
.modal-fade-leave-to {
  opacity: 0;
}
</style>
