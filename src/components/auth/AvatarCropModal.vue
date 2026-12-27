<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'

const STAGE_SIZE = 280
const EXPORT_SIZE = 512
const MIN_ZOOM = 1
const MAX_ZOOM = 3.5

const props = withDefaults(defineProps<{
  open: boolean
  saving?: boolean
}>(), {
  saving: false,
})

const emit = defineEmits<{
  close: []
  save: [file: File]
}>()

const fileInput = ref<HTMLInputElement | null>(null)
const objectUrl = ref('')
const imageEl = ref<HTMLImageElement | null>(null)
const naturalWidth = ref(0)
const naturalHeight = ref(0)
const zoom = ref(1)
const offsetX = ref(0)
const offsetY = ref(0)
const isDragging = ref(false)
const localError = ref('')

let dragStartX = 0
let dragStartY = 0
let originOffsetX = 0
let originOffsetY = 0

const baseScale = computed(() => {
  if (!naturalWidth.value || !naturalHeight.value) {
    return 1
  }
  return Math.max(STAGE_SIZE / naturalWidth.value, STAGE_SIZE / naturalHeight.value)
})

const renderedWidth = computed(() => naturalWidth.value * baseScale.value * zoom.value)
const renderedHeight = computed(() => naturalHeight.value * baseScale.value * zoom.value)

const hasImage = computed(() => Boolean(objectUrl.value && naturalWidth.value > 0 && naturalHeight.value > 0))

const imageStyle = computed(() => ({
  width: `${renderedWidth.value}px`,
  height: `${renderedHeight.value}px`,
  transform: `translate(calc(-50% + ${offsetX.value}px), calc(-50% + ${offsetY.value}px))`,
}))

function clampOffsets(nextX: number, nextY: number): { x: number; y: number } {
  const maxX = Math.max(0, (renderedWidth.value - STAGE_SIZE) / 2)
  const maxY = Math.max(0, (renderedHeight.value - STAGE_SIZE) / 2)
  return {
    x: Math.min(maxX, Math.max(-maxX, nextX)),
    y: Math.min(maxY, Math.max(-maxY, nextY)),
  }
}

function revokePreview() {
  if (objectUrl.value) {
    URL.revokeObjectURL(objectUrl.value)
    objectUrl.value = ''
  }
  imageEl.value = null
  naturalWidth.value = 0
  naturalHeight.value = 0
  zoom.value = 1
  offsetX.value = 0
  offsetY.value = 0
  localError.value = ''
}

function openPicker() {
  if (props.saving) {
    return
  }
  fileInput.value?.click()
}

function loadFile(file: File) {
  if (!file.type.startsWith('image/')) {
    localError.value = '請選擇圖片檔案（PNG、JPG 或 WebP）'
    return
  }
  revokePreview()
  const url = URL.createObjectURL(file)
  const img = new Image()
  img.onload = () => {
    objectUrl.value = url
    imageEl.value = img
    naturalWidth.value = img.naturalWidth
    naturalHeight.value = img.naturalHeight
    zoom.value = 1
    offsetX.value = 0
    offsetY.value = 0
  }
  img.onerror = () => {
    URL.revokeObjectURL(url)
    localError.value = '無法讀取這張圖片，請換一張試試'
  }
  img.src = url
}

function onFileChange(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.item(0)
  input.value = ''
  if (file) {
    loadFile(file)
  }
}

function onDrop(event: DragEvent) {
  const file = event.dataTransfer?.files?.item(0)
  if (file) {
    loadFile(file)
  }
}

function onPointerDown(event: PointerEvent) {
  if (!hasImage.value || props.saving) {
    return
  }
  isDragging.value = true
  dragStartX = event.clientX
  dragStartY = event.clientY
  originOffsetX = offsetX.value
  originOffsetY = offsetY.value
  ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
}

function onPointerMove(event: PointerEvent) {
  if (!isDragging.value) {
    return
  }
  const dx = event.clientX - dragStartX
  const dy = event.clientY - dragStartY
  const clamped = clampOffsets(originOffsetX + dx, originOffsetY + dy)
  offsetX.value = clamped.x
  offsetY.value = clamped.y
}

function onPointerUp(event: PointerEvent) {
  if (!isDragging.value) {
    return
  }
  isDragging.value = false
  try {
    ;(event.currentTarget as HTMLElement).releasePointerCapture(event.pointerId)
  } catch {
    // ignore if capture already released
  }
}

function setZoom(nextZoom: number) {
  const prevZoom = zoom.value
  const clampedZoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Number(nextZoom.toFixed(3))))
  const ratio = clampedZoom / prevZoom
  zoom.value = clampedZoom
  const clamped = clampOffsets(offsetX.value * ratio, offsetY.value * ratio)
  offsetX.value = clamped.x
  offsetY.value = clamped.y
}

function onWheel(event: WheelEvent) {
  if (!hasImage.value || props.saving) {
    return
  }
  const step = event.deltaY < 0 ? 0.12 : -0.12
  setZoom(zoom.value + step)
}

function resetCrop() {
  zoom.value = 1
  offsetX.value = 0
  offsetY.value = 0
}

async function onSave() {
  if (!hasImage.value || !imageEl.value || props.saving) {
    return
  }
  localError.value = ''
  const canvas = document.createElement('canvas')
  canvas.width = EXPORT_SIZE
  canvas.height = EXPORT_SIZE
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    localError.value = '瀏覽器不支援畫布裁剪'
    return
  }

  const totalScale = baseScale.value * zoom.value
  const stageLeft = (renderedWidth.value - STAGE_SIZE) / 2 - offsetX.value
  const stageTop = (renderedHeight.value - STAGE_SIZE) / 2 - offsetY.value
  const srcX = stageLeft / totalScale
  const srcY = stageTop / totalScale
  const srcSize = STAGE_SIZE / totalScale

  ctx.fillStyle = '#090b0d'
  ctx.fillRect(0, 0, EXPORT_SIZE, EXPORT_SIZE)
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(
    imageEl.value,
    srcX,
    srcY,
    srcSize,
    srcSize,
    0,
    0,
    EXPORT_SIZE,
    EXPORT_SIZE,
  )

  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, 'image/jpeg', 0.92)
  })
  if (!blob) {
    localError.value = '裁剪輸出失敗，請再試一次'
    return
  }
  const file = new File([blob], 'avatar.jpg', { type: 'image/jpeg' })
  emit('save', file)
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && !props.saving) {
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
    revokePreview()
  },
)

onUnmounted(() => {
  document.removeEventListener('keydown', onKeydown)
  revokePreview()
})
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="crop-overlay" @click.self="!saving && emit('close')">
      <div class="crop-dialog" role="dialog" aria-modal="true" aria-labelledby="avatar-crop-title">
        <span class="corner-ticks" aria-hidden="true"></span>
        <div class="crop-header">
          <div>
            <p class="crop-kicker">Avatar</p>
            <h2 id="avatar-crop-title" class="font-display">調整頭貼裁剪範圍</h2>
          </div>
          <button
            class="close-btn"
            type="button"
            aria-label="關閉裁剪視窗"
            :disabled="saving"
            @click="emit('close')"
          >
            ✕
          </button>
        </div>

        <input
          ref="fileInput"
          class="sr-file"
          type="file"
          accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
          @change="onFileChange"
        >

        <div
          v-if="!hasImage"
          class="pick-zone"
          @dragover.prevent
          @drop.prevent="onDrop"
          @click="openPicker"
        >
          <p class="pick-title">拖曳圖片到這裡，或點擊選擇檔案</p>
          <p class="pick-hint">支援 PNG、JPG、WebP，選取後可自由拖曳與縮放裁剪範圍</p>
          <button class="button" type="button" @click.stop="openPicker">選擇圖片</button>
        </div>

        <div v-else class="crop-workspace">
          <div
            class="crop-stage"
            :class="{ dragging: isDragging }"
            @pointerdown="onPointerDown"
            @pointermove="onPointerMove"
            @pointerup="onPointerUp"
            @pointercancel="onPointerUp"
            @wheel.prevent="onWheel"
          >
            <img :src="objectUrl" :style="imageStyle" alt="頭貼裁剪預覽" draggable="false">
            <div class="circle-mask" aria-hidden="true"></div>
          </div>

          <p class="stage-hint">拖曳調整位置，滾輪或拉桿縮放範圍</p>

          <div class="zoom-row">
            <label for="avatar-zoom">縮放</label>
            <input
              id="avatar-zoom"
              type="range"
              :min="MIN_ZOOM"
              :max="MAX_ZOOM"
              step="0.02"
              :value="zoom"
              :disabled="saving"
              @input="setZoom(Number(($event.target as HTMLInputElement).value))"
            >
            <span class="zoom-value">{{ zoom.toFixed(2) }}×</span>
          </div>

          <div class="sub-actions">
            <button class="ghost-btn" type="button" :disabled="saving" @click="resetCrop">重設位置</button>
            <button class="ghost-btn" type="button" :disabled="saving" @click="openPicker">更換圖片</button>
          </div>
        </div>

        <p v-if="localError" class="crop-error" role="alert">{{ localError }}</p>

        <div class="crop-footer">
          <button class="button button-secondary" type="button" :disabled="saving" @click="emit('close')">
            取消
          </button>
          <button class="button" type="button" :disabled="!hasImage || saving" @click="onSave">
            {{ saving ? '儲存中…' : '儲存頭貼' }}
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.crop-overlay {
  position: fixed;
  inset: 0;
  z-index: 95;
  display: grid;
  place-items: center;
  padding: 1rem;
  background: rgba(6, 8, 10, 0.78);
  backdrop-filter: blur(4px);
}

.crop-dialog {
  position: relative;
  display: grid;
  gap: 1.1rem;
  width: min(26rem, 100%);
  padding: 1.4rem 1.5rem;
  border: 1px solid rgba(196, 146, 74, 0.42);
  background: #101216;
  box-shadow: 0 1.5rem 3.5rem rgba(0, 0, 0, 0.55);
}

.corner-ticks {
  position: absolute;
  inset: -1px;
  pointer-events: none;
  background:
    linear-gradient(#e0b56a, #e0b56a) 0 0 / 11px 1.5px no-repeat,
    linear-gradient(#e0b56a, #e0b56a) 0 0 / 1.5px 11px no-repeat,
    linear-gradient(#e0b56a, #e0b56a) 100% 0 / 11px 1.5px no-repeat,
    linear-gradient(#e0b56a, #e0b56a) 100% 0 / 1.5px 11px no-repeat,
    linear-gradient(#e0b56a, #e0b56a) 0 100% / 11px 1.5px no-repeat,
    linear-gradient(#e0b56a, #e0b56a) 0 100% / 1.5px 11px no-repeat,
    linear-gradient(#e0b56a, #e0b56a) 100% 100% / 11px 1.5px no-repeat,
    linear-gradient(#e0b56a, #e0b56a) 100% 100% / 1.5px 11px no-repeat;
}

.crop-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem;
}

.crop-kicker {
  margin: 0 0 0.15rem;
  color: var(--color-accent);
  font-size: 0.72rem;
  letter-spacing: 0.14em;
  text-transform: uppercase;
}

.crop-header h2 {
  margin: 0;
  font-size: 1.35rem;
  font-weight: 500;
  color: var(--color-heading);
}

.close-btn {
  padding: 0.2rem 0.45rem;
  border: 0;
  background: transparent;
  color: var(--color-text-muted);
  font-size: 1rem;
  cursor: pointer;
}

.close-btn:hover {
  color: var(--color-heading);
}

.sr-file {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
}

.pick-zone {
  display: grid;
  justify-items: center;
  gap: 0.65rem;
  padding: 2.5rem 1.25rem;
  border: 1px dashed rgba(196, 146, 74, 0.45);
  background: rgba(9, 11, 13, 0.65);
  text-align: center;
  cursor: pointer;
  transition: border-color 180ms ease, background-color 180ms ease;
}

.pick-zone:hover {
  border-color: #e5b96b;
  background: rgba(196, 146, 74, 0.08);
}

.pick-title,
.pick-hint {
  margin: 0;
}

.pick-title {
  color: var(--color-heading);
  font-size: 0.95rem;
}

.pick-hint {
  color: var(--color-text-muted);
  font-size: 0.8rem;
  line-height: 1.5;
}

.crop-workspace {
  display: grid;
  justify-items: center;
  gap: 0.85rem;
}

.crop-stage {
  position: relative;
  width: 280px;
  height: 280px;
  overflow: hidden;
  border: 1px solid rgba(196, 146, 74, 0.35);
  background: #07090b;
  cursor: grab;
  touch-action: none;
  user-select: none;
}

.crop-stage.dragging {
  cursor: grabbing;
}

.crop-stage img {
  position: absolute;
  top: 50%;
  left: 50%;
  max-width: none;
  pointer-events: none;
}

.circle-mask {
  position: absolute;
  inset: 0;
  border-radius: 999px;
  box-shadow:
    0 0 0 999px rgba(7, 9, 11, 0.66),
    inset 0 0 0 1.5px rgba(229, 185, 107, 0.85);
  pointer-events: none;
}

.stage-hint {
  margin: 0;
  color: var(--color-text-muted);
  font-size: 0.78rem;
}

.zoom-row {
  display: flex;
  width: 100%;
  align-items: center;
  gap: 0.75rem;
  color: var(--color-text-muted);
  font-size: 0.82rem;
}

.zoom-row input[type='range'] {
  flex: 1;
  accent-color: #e5b96b;
  cursor: pointer;
}

.zoom-value {
  min-width: 3.1rem;
  text-align: right;
  font-variant-numeric: tabular-nums;
  color: var(--color-heading);
}

.sub-actions {
  display: flex;
  width: 100%;
  justify-content: space-between;
  gap: 0.5rem;
}

.ghost-btn {
  padding: 0.3rem 0.65rem;
  border: 1px solid rgba(196, 146, 74, 0.32);
  background: transparent;
  color: var(--color-text-muted);
  font-size: 0.78rem;
  cursor: pointer;
}

.ghost-btn:hover {
  border-color: #e5b96b;
  color: #e5b96b;
}

.crop-error {
  margin: 0;
  color: #f0b5b5;
  font-size: 0.84rem;
}

.crop-footer {
  display: flex;
  justify-content: flex-end;
  gap: 0.6rem;
  padding-top: 0.25rem;
  border-top: 1px solid rgba(255, 255, 255, 0.08);
}
</style>
