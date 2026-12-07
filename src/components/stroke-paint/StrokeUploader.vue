<script setup lang="ts">
import { ref } from 'vue'

defineProps<{
  analyzing: boolean
  fileName: string
}>()

const emit = defineEmits<{
  file: [file: File]
}>()

const dragging = ref(false)
const inputRef = ref<HTMLInputElement | null>(null)

function takeFile(file: File | undefined) {
  if (!file || !file.type.startsWith('image/')) {
    return
  }
  emit('file', file)
}

function onInput(event: Event) {
  const input = event.target as HTMLInputElement
  takeFile(input.files?.[0])
  input.value = ''
}

function onDrop(event: DragEvent) {
  dragging.value = false
  takeFile(event.dataTransfer?.files[0])
}
</script>

<template>
  <div class="uploader">
    <button
      class="dropzone"
      type="button"
      :class="{ dragging }"
      :disabled="analyzing"
      @click="inputRef?.click()"
      @dragenter.prevent="dragging = true"
      @dragover.prevent="dragging = true"
      @dragleave.prevent="dragging = false"
      @drop.prevent="onDrop"
    >
      <strong>上傳檔案</strong>
      <span>點擊或拖曳 jpg / png / webp。播放時長會依圖片複雜度自動決定。</span>
      <span v-if="fileName" class="file-name">目前：{{ fileName }}</span>
    </button>
    <input
      ref="inputRef"
      class="sr-only"
      type="file"
      accept="image/jpeg,image/png,image/webp,image/bmp"
      :disabled="analyzing"
      @change="onInput"
    >
  </div>
</template>

<style scoped>
.uploader {
  width: 100%;
}

.dropzone {
  display: grid;
  gap: 0.35rem;
  width: 100%;
  min-height: 5.5rem;
  padding: 0.9rem 1rem;
  border: 1px dashed rgba(229, 185, 107, 0.9);
  border-radius: 12px;
  background: #fffdf8;
  color: var(--ink-dark);
  font-family: 'Microsoft JhengHei', '微軟正黑體', sans-serif;
  text-align: left;
  cursor: pointer;
}

.dropzone.dragging,
.dropzone:hover:not(:disabled) {
  background: var(--paper-aged);
}

.dropzone strong {
  color: var(--ink-dark);
  font-size: 1rem;
}

.file-name {
  color: var(--ink-muted);
  font-size: 0.85rem;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
}

.dropzone:focus-visible {
  outline: 2px solid var(--sunlight-gold);
  outline-offset: 2px;
}
</style>
