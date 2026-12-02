<script setup lang="ts">
import { onUnmounted, ref, watch } from 'vue'
import type { SafebooruRecord } from '@/api/imageApi'

const props = defineProps<{
  record: SafebooruRecord | null
}>()

const emit = defineEmits<{
  close: []
}>()

const copyLabel = ref('複製 Prompt')

function formatWhen(value: string | null): string {
  if (!value) {
    return '—'
  }
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) {
    return value
  }
  return date.toLocaleString('zh-TW', { hour12: false })
}

function sizeLabel(record: SafebooruRecord): string {
  if (record.width == null && record.height == null) {
    return '—'
  }
  return `${record.width ?? '—'} × ${record.height ?? '—'}`
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    emit('close')
  }
}

async function copyPrompt() {
  const prompt = props.record?.prompt
  if (!prompt) {
    return
  }
  await navigator.clipboard.writeText(prompt)
  copyLabel.value = '已複製'
  window.setTimeout(() => {
    copyLabel.value = '複製 Prompt'
  }, 1600)
}

watch(
  () => props.record,
  (record) => {
    copyLabel.value = '複製 Prompt'
    if (record) {
      document.addEventListener('keydown', onKeydown)
      return
    }
    document.removeEventListener('keydown', onKeydown)
  },
)

onUnmounted(() => {
  document.removeEventListener('keydown', onKeydown)
})
</script>

<template>
  <Teleport to="body">
    <div
      v-if="record"
      class="overlay"
      @click.self="emit('close')"
    >
      <div
        class="dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="safebooru-detail-title"
      >
        <button class="close" type="button" aria-label="關閉詳情" @click="emit('close')">關閉</button>
        <figure class="stage">
          <img :src="record.imageUrl" :alt="record.externalId ? `#${record.externalId}` : '作品原圖'">
        </figure>
        <aside class="facts">
          <h2 id="safebooru-detail-title">作品詳情</h2>
          <dl>
            <div>
              <dt>原編號</dt>
              <dd>{{ record.externalId || '—' }}</dd>
            </div>
            <div>
              <dt>分數</dt>
              <dd>{{ record.score ?? '—' }}</dd>
            </div>
            <div>
              <dt>收藏</dt>
              <dd>{{ record.isFavorite ? '已收藏' : '未收藏' }}</dd>
            </div>
            <div>
              <dt>尺寸</dt>
              <dd>{{ sizeLabel(record) }}</dd>
            </div>
            <div>
              <dt>原圖時間</dt>
              <dd>{{ formatWhen(record.originalCreatedAt) }}</dd>
            </div>
            <div>
              <dt>建立時間</dt>
              <dd>{{ formatWhen(record.createdAt) }}</dd>
            </div>
            <div>
              <dt>修改時間</dt>
              <dd>{{ formatWhen(record.updatedAt) }}</dd>
            </div>
          </dl>
          <div class="prompt-block">
            <div class="prompt-head">
              <h3>Prompt</h3>
              <button class="button" type="button" :disabled="!record.prompt" @click="copyPrompt">
                {{ copyLabel }}
              </button>
            </div>
            <pre>{{ record.prompt || '—' }}</pre>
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
  gap: 1rem;
  overflow: auto;
  padding: 1.25rem 1.25rem 1.5rem;
}

.facts h2,
.prompt-head h3 {
  margin: 0;
}

.facts dl {
  display: grid;
  gap: 0.7rem;
  margin: 0;
}

.facts dt {
  color: var(--color-text-muted);
  font-size: 0.75rem;
  letter-spacing: 0.04em;
}

.facts dd {
  margin: 0.15rem 0 0;
  color: var(--color-heading);
}

.prompt-block {
  display: grid;
  gap: 0.6rem;
}

.prompt-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
}

.prompt-block pre {
  margin: 0;
  max-height: 16rem;
  overflow: auto;
  padding: 0.85rem;
  border: 1px solid var(--color-border);
  background: #1c1c18;
  color: #f3efe4;
  font-family: inherit;
  line-height: 1.5;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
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
