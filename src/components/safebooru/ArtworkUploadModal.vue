<script setup lang="ts">
import { onUnmounted, ref, watch } from 'vue'

export type UploadArtworkEntry = {
  file: File
  title: string
}

type QueuedFile = {
  id: string
  file: File
  title: string
  previewUrl: string
  sizeLabel: string
}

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
}

function defaultTitleFor(fileName: string): string {
  return fileName.replace(/\.png$/i, '').trim() || fileName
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
    if (!file.name.toLowerCase().endsWith('.png')) {
      skipped += 1
      continue
    }
    const key = `${file.name}:${file.size}`
    if (existingKeys.has(key)) {
      continue
    }
    existingKeys.add(key)
    next.push({
      id: `${key}:${Date.now()}:${Math.random().toString(36).slice(2, 6)}`,
      file,
      title: '',
      previewUrl: URL.createObjectURL(file),
      sizeLabel: formatBytes(file.size),
    })
  }
  if (next.length > 0) {
    queue.value = [...queue.value, ...next]
  }
  skippedNote.value =
    skipped > 0 ? `已略過 ${skipped} 個非 PNG 檔案（目前僅支援含生成資訊的 PNG）。` : ''
}

function removeItem(id: string) {
  const target = queue.value.find((item) => item.id === id)
  if (target) {
    URL.revokeObjectURL(target.previewUrl)
  }
  queue.value = queue.value.filter((item) => item.id !== id)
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
  const items: UploadArtworkEntry[] = queue.value.map((item) => ({
    file: item.file,
    title: item.title.trim(),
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
        <form class="upload-dialog" role="dialog" aria-modal="true" aria-labelledby="upload-title" @submit.prevent="onSubmit">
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
            拖曳或選取多張 PNG 圖片。原始檔會無損保存，並自動解析提示詞與模型參數。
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
              accept="image/png,.png"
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
              {{ queue.length > 0 ? '繼續拖曳或點擊加入更多 PNG' : '拖曳 PNG 到這裡，或點擊選擇檔案' }}
            </span>
            <span class="drop-hint">支援批次多選 · 僅接受 PNG 格式</span>
          </label>

          <p v-if="skippedNote" class="skip-note" role="status">{{ skippedNote }}</p>

          <ul v-if="queue.length > 0" class="file-queue">
            <li v-for="item in queue" :key="item.id" class="queue-item">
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
                <span class="queue-size">{{ item.file.name }} · {{ item.sizeLabel }}</span>
              </div>
              <button
                class="queue-remove"
                type="button"
                aria-label="移除此檔案"
                @click="removeItem(item.id)"
              >
                ✕
              </button>
            </li>
          </ul>

          <div class="dialog-foot">
            <span class="foot-count">
              {{ queue.length > 0 ? `已選擇 ${queue.length} 張 PNG` : '尚未選擇檔案' }}
            </span>
            <div class="foot-actions">
              <button class="outline-btn" type="button" @click="emit('close')">取消</button>
              <button class="ink-btn" type="submit" :disabled="queue.length === 0">
                開始上傳並解析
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

.file-queue {
  display: grid;
  gap: 0.5rem;
  max-height: 14rem;
  overflow: auto;
  margin: 0;
  padding: 0;
  list-style: none;
}

.queue-item {
  display: flex;
  align-items: center;
  gap: 0.7rem;
  padding: 0.45rem 0.55rem;
  border: 1px solid rgba(30, 36, 32, 0.1);
  border-radius: 12px;
  background: #f6f2ea;
}

.queue-thumb {
  width: 42px;
  height: 42px;
  flex: none;
  border-radius: 8px;
  object-fit: cover;
  background: #e6dfd1;
}

.queue-meta {
  display: grid;
  gap: 0.25rem;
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
