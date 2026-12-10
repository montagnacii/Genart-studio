<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import type { GalleryItem } from '@/api/galleryApi'
import { resolveThumbnailUrl } from '@/lib/resolveThumbnailUrl'

const props = defineProps<{
  item: GalleryItem | null
}>()

const emit = defineEmits<{
  close: []
  copy: [text: string]
  download: []
  visibility: []
}>()

const knownKeys = ['steps', 'sampler', 'cfg scale', 'cfg', 'seed', 'model', 'lora', 'loras']
const copyHint = ref('')
const copiedKey = ref('')
let copyTimer = 0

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

function formatWhen(value: string | null): string {
  if (!value) {
    return '—'
  }
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString('zh-TW', { hour12: false })
}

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
  }
}

watch(() => props.item, (item) => {
  if (item) {
    document.addEventListener('keydown', onKeydown)
    return
  }
  document.removeEventListener('keydown', onKeydown)
})

onUnmounted(() => {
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
          <img :src="resolveThumbnailUrl(item.thumbnailUrl)" :alt="item.fileName || item.externalId || '作品'">
        </figure>
        <aside class="facts">
          <h2 id="gallery-detail-title">{{ item.itemType === 'AIGC' ? 'AIGC 作品' : 'Safebooru' }}</h2>
          <p v-if="item.itemType === 'AIGC' && comfyDetected" class="comfy-badge">ComfyUI 工作流程已偵測</p>
          <p v-else-if="item.itemType === 'AIGC'" class="source-note">來源：{{ item.sourceTool || '一般圖片' }}</p>
          <p v-if="copyHint" class="copy-hint" role="status">{{ copyHint }}</p>

          <template v-if="item.itemType === 'AIGC'">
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
            <button class="button" type="button" @click="emit('download')">下載原始 PNG</button>
          </template>

          <template v-else>
            <dl>
              <div>
                <dt>原編號</dt>
                <dd>{{ item.externalId || '—' }}</dd>
              </div>
              <div>
                <dt>分數</dt>
                <dd>{{ item.score ?? '—' }}</dd>
              </div>
              <div>
                <dt>尺寸</dt>
                <dd>{{ sizeLabel(item) }}</dd>
              </div>
              <div>
                <dt>原圖時間</dt>
                <dd>{{ formatWhen(item.originalCreatedAt) }}</dd>
              </div>
            </dl>
            <div class="prompt-block">
              <div class="prompt-head">
                <h3>提示詞</h3>
                <button class="button" type="button" :disabled="!item.positivePrompt" @click="copyValue(item.positivePrompt || '', '已複製提示詞', 'safebooru-prompt')">複製提示詞</button>
              </div>
              <pre>{{ item.positivePrompt || '—' }}</pre>
            </div>
          </template>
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
  display: grid;
  min-height: 18rem;
  margin: 0;
  background: #090909;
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
