<script setup lang="ts">
import { onUnmounted, ref, watch } from 'vue'

const props = defineProps<{
  open: boolean
}>()

const emit = defineEmits<{
  close: []
  upload: [files: File[]]
}>()

const dragging = ref(false)
const picked = ref<File[]>([])

function takeFiles(list: FileList | File[]) {
  const files = [...list].filter((file) => file.name.toLowerCase().endsWith('.png'))
  picked.value = files
  if (files.length > 0) {
    emit('upload', files)
  }
}

function onDrop(event: DragEvent) {
  dragging.value = false
  if (event.dataTransfer?.files) {
    takeFiles(event.dataTransfer.files)
  }
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    emit('close')
  }
}

watch(() => props.open, (open) => {
  picked.value = []
  if (open) {
    document.addEventListener('keydown', onKeydown)
    return
  }
  document.removeEventListener('keydown', onKeydown)
})

onUnmounted(() => {
  document.removeEventListener('keydown', onKeydown)
})
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="overlay" @click.self="emit('close')">
      <form class="dialog" @submit.prevent="emit('upload', picked)">
        <h2>上傳 PNG 解析入庫</h2>
        <p>可拖曳多張 PNG。原始檔會原樣保存，縮圖只供列表使用。</p>
        <label
          class="drop"
          :class="{ dragging }"
          @dragover.prevent="dragging = true"
          @dragleave.prevent="dragging = false"
          @drop.prevent="onDrop"
        >
          <input type="file" accept="image/png,.png" multiple @change="takeFiles(($event.target as HTMLInputElement).files || [])">
          <span>拖曳 PNG 到這裡，或點擊選擇</span>
        </label>
        <ul v-if="picked.length">
          <li v-for="file in picked" :key="file.name + file.size">{{ file.name }}</li>
        </ul>
        <div class="actions">
          <button class="button button-secondary" type="button" @click="emit('close')">取消</button>
          <button class="button" type="submit" :disabled="picked.length === 0">開始解析</button>
        </div>
      </form>
    </div>
  </Teleport>
</template>

<style scoped>
.overlay {
  position: fixed;
  inset: 0;
  z-index: 90;
  display: grid;
  place-items: center;
  padding: 1rem;
  background: rgba(0, 0, 0, 0.66);
}

.dialog {
  display: grid;
  gap: 0.8rem;
  width: min(32rem, 100%);
  padding: 1.2rem;
  border: 1px solid var(--color-border);
  background: var(--color-background-soft);
}

.dialog h2,
.dialog p {
  margin: 0;
}

.drop {
  display: grid;
  min-height: 8rem;
  place-items: center;
  padding: 1rem;
  border: 1px dashed var(--color-border);
  color: var(--color-heading);
  text-align: center;
}

.drop.dragging {
  border-color: #e5b96b;
}

.drop input {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
}

.dialog ul {
  margin: 0;
  padding-left: 1.1rem;
}

.actions {
  display: flex;
  justify-content: flex-end;
  gap: 0.5rem;
}
</style>
