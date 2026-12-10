<script setup lang="ts">
import { computed, onUnmounted, watch } from 'vue'
import type { GalleryItem } from '@/api/galleryApi'
import { resolveThumbnailUrl } from '@/lib/resolveThumbnailUrl'

const props = defineProps<{
  records: GalleryItem[]
  open: boolean
}>()

const emit = defineEmits<{
  close: []
}>()

const sharedKeys = computed(() => {
  const lists = props.records.map((record) => promptTokens(record.positivePrompt))
  if (lists.length === 0) {
    return new Set<string>()
  }
  const [first, ...rest] = lists
  if (!first) {
    return new Set<string>()
  }
  return new Set(
    first
      .map((token) => token.toLowerCase())
      .filter((key) => rest.every((tokens) => tokens.some((token) => token.toLowerCase() === key))),
  )
})

function promptTokens(prompt: string | null): string[] {
  if (!prompt) {
    return []
  }
  return prompt.split(',').map((token) => token.trim()).filter(Boolean)
}

function tokenClass(token: string): string {
  return sharedKeys.value.has(token.toLowerCase()) ? 'shared' : 'unique'
}

function sizeLabel(record: GalleryItem): string {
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

watch(() => props.open, (open) => {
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
      <section class="sheet" role="dialog" aria-modal="true" aria-labelledby="compare-title">
        <header>
          <h2 id="compare-title">並排比較</h2>
          <p><span class="swatch shared"></span>相同關鍵字 <span class="swatch unique"></span>不同關鍵字</p>
          <button class="button button-secondary" type="button" @click="emit('close')">關閉</button>
        </header>
        <div class="columns" :style="{ '--cols': String(records.length) }">
          <article v-for="record in records" :key="record.id">
            <img :src="resolveThumbnailUrl(record.thumbnailUrl)" :alt="record.externalId ? `#${record.externalId}` : '比較圖'">
            <dl>
              <div>
                <dt>原編號</dt>
                <dd>#{{ record.externalId || record.id }}</dd>
              </div>
              <div>
                <dt>分數</dt>
                <dd>{{ record.score ?? '—' }}</dd>
              </div>
              <div>
                <dt>尺寸</dt>
                <dd>{{ sizeLabel(record) }}</dd>
              </div>
            </dl>
            <p class="prompt">
              <template v-if="promptTokens(record.positivePrompt).length === 0">—</template>
              <template v-else>
                <span
                  v-for="(token, index) in promptTokens(record.positivePrompt)"
                  :key="`${record.id}-${token}-${index}`"
                  :class="tokenClass(token)"
                >{{ token }}</span>
              </template>
            </p>
          </article>
        </div>
      </section>
    </div>
  </Teleport>
</template>

<style scoped>
.overlay {
  position: fixed;
  inset: 0;
  z-index: 95;
  padding: 1rem;
  background: rgba(0, 0, 0, 0.82);
}

.sheet {
  display: flex;
  height: 100%;
  flex-direction: column;
  gap: 0.8rem;
  padding: 1rem;
  background: #12120f;
}

header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.8rem;
}

header h2,
header p {
  margin: 0;
}

header p {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  color: var(--color-text-muted);
}

header .button {
  margin-left: auto;
}

.columns {
  display: grid;
  grid-template-columns: repeat(var(--cols), minmax(0, 1fr));
  gap: 0.8rem;
  min-height: 0;
  overflow: auto;
}

article {
  display: grid;
  align-content: start;
  gap: 0.6rem;
  min-width: 0;
}

article img {
  width: 100%;
  max-height: 42vh;
  object-fit: contain;
  background: #090909;
}

dl {
  display: grid;
  gap: 0.35rem;
  margin: 0;
}

dt {
  color: var(--color-text-muted);
  font-size: 0.75rem;
}

dd {
  margin: 0.1rem 0 0;
  color: var(--color-heading);
}

.prompt {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
  margin: 0;
}

.prompt span,
.swatch {
  border-radius: 999px;
}

.prompt span {
  padding: 0.15rem 0.45rem;
  font-size: 0.78rem;
}

.shared {
  background: #2d5a43;
  color: #f3efe6;
}

.unique {
  background: #e5b96b;
  color: #1e2420;
}

.swatch {
  display: inline-block;
  width: 0.7rem;
  height: 0.7rem;
}

@media (max-width: 800px) {
  .columns {
    grid-template-columns: 1fr;
  }
}
</style>
