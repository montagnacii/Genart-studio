<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import { fetchArtworkOriginalBlobUrl, type GalleryItem } from '@/api/galleryApi'
import { useAuth } from '@/composables/useAuth'
import { resolveThumbnailUrl } from '@/lib/resolveThumbnailUrl'

const props = withDefaults(defineProps<{
  item: GalleryItem | null
  deletable?: boolean
  showFavorite?: boolean
  deleting?: boolean
  hasPrev?: boolean
  hasNext?: boolean
}>(), {
  deletable: false,
  showFavorite: false,
  deleting: false,
  hasPrev: false,
  hasNext: false,
})

const emit = defineEmits<{
  close: []
  copy: [text: string]
  download: []
  visibility: []
  favorite: []
  delete: []
  prev: []
  next: []
}>()

const { token } = useAuth()
const knownKeys = ['steps', 'sampler', 'cfg scale', 'cfg', 'seed', 'model', 'lora', 'loras']
const copyHint = ref('')
const copiedKey = ref('')
const confirmDelete = ref(false)
const originalBlobUrl = ref('')
const isLoadingOriginal = ref(false)
let copyTimer = 0
let originalAbort: AbortController | null = null

const displaySrc = computed(() => {
  if (originalBlobUrl.value) {
    return originalBlobUrl.value
  }
  return resolveThumbnailUrl(props.item?.thumbnailUrl)
})

function clearOriginalPreview() {
  if (originalAbort) {
    originalAbort.abort()
    originalAbort = null
  }
  if (originalBlobUrl.value) {
    URL.revokeObjectURL(originalBlobUrl.value)
    originalBlobUrl.value = ''
  }
  isLoadingOriginal.value = false
}

async function loadOriginalPreview(item: GalleryItem) {
  clearOriginalPreview()
  if (item.itemType !== 'AIGC' || !token.value) {
    return
  }
  const controller = new AbortController()
  originalAbort = controller
  isLoadingOriginal.value = true
  try {
    const url = await fetchArtworkOriginalBlobUrl(token.value, item.id, controller.signal)
    if (controller.signal.aborted) {
      URL.revokeObjectURL(url)
      return
    }
    originalBlobUrl.value = url
  } catch {
    // 若原圖暫時無法取得或已取消，維持縮圖顯示不報錯。
  } finally {
    if (originalAbort === controller) {
      originalAbort = null
      isLoadingOriginal.value = false
    }
  }
}

const comfyDetected = computed(() =>
  !!props.item?.sourceTool && props.item.sourceTool.trim().toLowerCase().startsWith('comfyui'),
)

const parameters = computed(() => {
  if (!props.item?.parametersJson) {
    return []
  }
  try {
    const parsed = JSON.parse(props.item.parametersJson) as Record<string, unknown>
    return Object.entries(parsed).map(([key, value]) => ({
      key,
      value: typeof value === 'string' ? value : JSON.stringify(value),
      highlighted: knownKeys.some((name) => key.toLowerCase().includes(name)),
    }))
  } catch {
    return [{ key: 'parameters', value: props.item.parametersJson, highlighted: false }]
  }
})

function sizeLabel(item: GalleryItem): string {
  if (item.width == null && item.height == null) {
    return '—'
  }
  return `${item.width ?? '—'} × ${item.height ?? '—'}`
}

async function copyValue(text: string, hint: string, key = '') {
  if (!text) {
    return
  }
  await navigator.clipboard.writeText(text)
  copyHint.value = hint
  copiedKey.value = key
  window.clearTimeout(copyTimer)
  copyTimer = window.setTimeout(() => {
    copyHint.value = ''
    copiedKey.value = ''
  }, 1600)
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    emit('close')
  } else if (event.key === 'ArrowLeft' && props.hasPrev) {
    emit('prev')
  } else if (event.key === 'ArrowRight' && props.hasNext) {
    emit('next')
  }
}

watch(
  () => (props.item ? `${props.item.itemType}-${props.item.id}` : ''),
  () => {
    confirmDelete.value = false
    if (props.item) {
      document.addEventListener('keydown', onKeydown)
      void loadOriginalPreview(props.item)
      return
    }
    clearOriginalPreview()
    document.removeEventListener('keydown', onKeydown)
  },
  { immediate: true },
)

onUnmounted(() => {
  clearOriginalPreview()
  document.removeEventListener('keydown', onKeydown)
  window.clearTimeout(copyTimer)
})
</script>

<template>
  <Teleport to="body">
    <div v-if="item" class="overlay" @click.self="emit('close')">
      <div class="dialog" role="dialog" aria-modal="true" aria-labelledby="gallery-detail-title">
        <button class="close" type="button" aria-label="關閉詳情" @click="emit('close')">關閉</button>
        <figure class="stage">
          <button
            v-if="hasPrev"
            class="stage-nav stage-prev"
            type="button"
            aria-label="上一張作品"
            @click="emit('prev')"
          >
            ‹
          </button>
          <img :src="displaySrc" :alt="item.fileName || item.externalId || '作品'">
          <span v-if="item.itemType === 'AIGC' && (isLoadingOriginal || originalBlobUrl)" class="quality-badge">
            {{
              isLoadingOriginal
                ? '載入原圖中…'
                : item.fileName?.match(/\.jpe?g$/i)
                  ? '原圖 JPG'
                  : '原圖 PNG'
            }}
          </span>
          <button
            v-if="hasNext"
            class="stage-nav stage-next"
            type="button"
            aria-label="下一張作品"
            @click="emit('next')"
          >
            ›
          </button>
        </figure>
        <aside class="facts">
          <h2 id="gallery-detail-title">AIGC 作品</h2>
          <p v-if="comfyDetected" class="comfy-badge">ComfyUI 工作流程已偵測</p>
          <p v-else class="source-note">來源：{{ item.sourceTool || '一般圖片' }}</p>
          <p v-if="copyHint" class="copy-hint" role="status">{{ copyHint }}</p>

          <dl>
            <div>
              <dt>偵測架構</dt>
              <dd>{{ item.sourceTool || '—' }}</dd>
            </div>
            <div>
              <dt>尺寸</dt>
              <dd>{{ sizeLabel(item) }}</dd>
            </div>
            <div v-if="item.isOwner">
              <dt>公開狀態</dt>
              <dd>
                <button class="button button-secondary" type="button" @click="emit('visibility')">
                  {{ item.isPublic ? '公開（Public）' : '私人（Private）' }}
                </button>
              </dd>
            </div>
          </dl>
          <div class="prompt-block">
            <div class="prompt-head">
              <h3>正向提示詞</h3>
              <button class="button" type="button" :disabled="!item.positivePrompt" @click="copyValue(item.positivePrompt || '', '已複製正向提示詞', 'positive')">複製正向</button>
            </div>
            <pre>{{ item.positivePrompt || '—' }}</pre>
          </div>
          <div class="prompt-block">
            <div class="prompt-head">
              <h3>負向提示詞</h3>
              <button class="button" type="button" :disabled="!item.negativePrompt" @click="copyValue(item.negativePrompt || '', '已複製負向提示詞', 'negative')">複製負向</button>
            </div>
            <pre>{{ item.negativePrompt || '—' }}</pre>
          </div>
          <div class="prompt-block">
            <h3>生成參數</h3>
            <table class="params">
              <tbody>
                <tr v-for="entry in parameters" :key="entry.key" :class="{ highlighted: entry.highlighted }">
                  <th scope="row">{{ entry.key }}</th>
                  <td>
                    <button type="button" @click="copyValue(entry.value, `已複製 ${entry.key}`, entry.key)">
                      {{ copiedKey === entry.key ? '已複製' : entry.value }}
                    </button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <div class="modal-actions">
            <button class="button" type="button" @click="emit('download')">下載原始 PNG</button>
            <button
              v-if="showFavorite"
              class="button button-secondary"
              type="button"
              @click="emit('favorite')"
            >
              {{ item.isFavorite ? '★ 已收藏' : '☆ 收藏' }}
            </button>
          </div>
          <div v-if="deletable && item.isOwner" class="danger-zone">
            <template v-if="!confirmDelete">
              <button
                class="button-danger"
                type="button"
                :disabled="deleting"
                @click="confirmDelete = true"
              >
                刪除作品
              </button>
            </template>
            <template v-else>
              <span class="danger-note">確定永久刪除此作品與原檔？</span>
              <div class="danger-confirm">
                <button
                  class="button-danger-solid"
                  type="button"
                  :disabled="deleting"
                  @click="emit('delete')"
                >
                  {{ deleting ? '刪除中…' : '確認刪除' }}
                </button>
                <button
                  class="button button-secondary"
                  type="button"
                  :disabled="deleting"
                  @click="confirmDelete = false"
                >
                  取消
                </button>
              </div>
            </template>
          </div>
        </aside>
      </div>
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
  padding: 1.25rem;
  background: rgba(0, 0, 0, 0.72);
}

.dialog {
  position: relative;
  display: grid;
  grid-template-columns: minmax(0, 1.7fr) minmax(16rem, 1fr);
  width: min(72rem, 100%);
  max-height: min(86vh, 52rem);
  overflow: hidden;
  border: 1px solid var(--color-border);
  background: #12120f;
}

.close {
  position: absolute;
  top: 0.75rem;
  right: 0.75rem;
  z-index: 1;
  border: 0;
  background: transparent;
  color: var(--color-heading);
  cursor: pointer;
}

.stage {
  position: relative;
  display: grid;
  min-height: 18rem;
  margin: 0;
  background: #090909;
}

.stage-nav {
  position: absolute;
  top: 50%;
  z-index: 2;
  display: grid;
  width: 2.6rem;
  height: 2.6rem;
  place-items: center;
  border: 1px solid rgba(229, 185, 107, 0.45);
  border-radius: 999px;
  background: rgba(10, 12, 14, 0.72);
  color: #f3efe6;
  font-size: 1.5rem;
  line-height: 1;
  transform: translateY(-50%);
  cursor: pointer;
  transition: background-color 180ms ease, border-color 180ms ease;
}

.stage-nav:hover {
  border-color: #e5b96b;
  background: rgba(229, 185, 107, 0.22);
}

.stage-prev {
  left: 0.75rem;
}

.stage-next {
  right: 0.75rem;
}

.quality-badge {
  position: absolute;
  bottom: 0.75rem;
  left: 0.75rem;
  padding: 0.2rem 0.55rem;
  border: 1px solid rgba(229, 185, 107, 0.35);
  background: rgba(9, 11, 13, 0.72);
  color: rgba(244, 241, 234, 0.85);
  font-size: 0.72rem;
  letter-spacing: 0.06em;
  backdrop-filter: blur(4px);
  pointer-events: none;
}

.modal-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.55rem;
}

.danger-zone {
  display: grid;
  gap: 0.5rem;
  margin-top: 0.25rem;
  padding-top: 0.85rem;
  border-top: 1px solid rgba(255, 255, 255, 0.08);
}

.danger-note {
  color: #e8b4b4;
  font-size: 0.85rem;
}

.danger-confirm {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.button-danger,
.button-danger-solid {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 2.45rem;
  padding: 0.45rem 0.95rem;
  font-size: 0.88rem;
  cursor: pointer;
}

.button-danger {
  width: fit-content;
  border: 1px solid rgba(217, 107, 107, 0.55);
  background: transparent;
  color: #efb2b2;
}

.button-danger:hover {
  background: rgba(217, 107, 107, 0.14);
}

.button-danger-solid {
  border: 1px solid #c95a5a;
  background: #b94848;
  color: #fff6f6;
}

.button-danger-solid:hover {
  background: #cf5656;
}

.stage img {
  width: 100%;
  height: 100%;
  max-height: min(86vh, 52rem);
  object-fit: contain;
}

.facts {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: 0.9rem;
  overflow: auto;
  padding: 1.25rem 1.25rem 1.5rem;
}

.facts h2,
.prompt-head h3,
.prompt-block h3 {
  margin: 0;
}

.facts dl {
  display: grid;
  gap: 0.65rem;
  margin: 0;
}

.facts dt {
  color: var(--color-text-muted);
  font-size: 0.75rem;
}

.facts dd {
  margin: 0.12rem 0 0;
  color: var(--color-heading);
}

.prompt-block {
  display: grid;
  gap: 0.45rem;
}

.prompt-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
}

.prompt-block pre,
.params {
  font-family: 'Microsoft JhengHei', '微軟正黑體', 'Noto Sans TC', sans-serif;
  font-size: 16px;
  line-height: 1.55;
}

.prompt-block pre {
  margin: 0;
  max-height: 9rem;
  overflow: auto;
  padding: 0.75rem;
  border: 1px solid #3a3428;
  background: #12100c;
  color: #f6f1e6;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.comfy-badge,
.source-note,
.copy-hint {
  margin: 0;
}

.comfy-badge {
  display: inline-flex;
  width: fit-content;
  padding: 0.28rem 0.6rem;
  border-radius: 999px;
  background: #e5b96b;
  color: #1b160c;
  font-weight: 700;
}

.copy-hint {
  color: #e5b96b;
}

.params {
  width: 100%;
  border-collapse: collapse;
}

.params th,
.params td {
  padding: 0.4rem 0.45rem;
  border-bottom: 1px solid #3a3428;
  vertical-align: top;
  text-align: left;
}

.params th {
  width: 38%;
  color: #b7ad9d;
  font-weight: 600;
}

.params button {
  padding: 0;
  border: 0;
  background: transparent;
  color: #f6f1e6;
  font: inherit;
  text-align: left;
  cursor: pointer;
  overflow-wrap: anywhere;
}

.params .highlighted button {
  color: #e5b96b;
}

@media (max-width: 800px) {
  .dialog {
    grid-template-columns: 1fr;
    overflow: auto;
  }

  .stage img {
    max-height: 50vh;
  }
}
</style>
