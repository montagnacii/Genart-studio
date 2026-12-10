<script setup lang="ts">
import type { GalleryItem } from '@/api/galleryApi'
import { resolveThumbnailUrl } from '@/lib/resolveThumbnailUrl'

defineProps<{
  item: GalleryItem
  compared: boolean
}>()

function isComfy(source: string | null): boolean {
  return !!source && source.trim().toLowerCase().startsWith('comfyui')
}

const emit = defineEmits<{
  open: []
  favorite: []
  compare: []
  copy: []
  download: []
}>()
</script>

<template>
  <article class="card">
    <button class="open" type="button" @click="emit('open')">
      <img :src="resolveThumbnailUrl(item.thumbnailUrl)" alt="">
      <span v-if="item.itemType === 'AIGC' && isComfy(item.sourceTool)" class="badge">ComfyUI</span>
      <span class="meta">
        <span v-if="item.itemType === 'SAFEBOORU'">#{{ item.externalId || item.id }}</span>
        <span v-else>{{ item.sourceTool || 'AIGC' }}</span>
        <span v-if="item.score != null">{{ item.score }}</span>
      </span>
    </button>
    <div class="tools">
      <button
        v-if="item.isOwner"
        class="tool"
        :class="{ loved: item.isFavorite }"
        type="button"
        :aria-pressed="item.isFavorite"
        aria-label="收藏"
        @click.stop="emit('favorite')"
      >
        {{ item.isFavorite ? '♥' : '♡' }}
      </button>
      <button
        class="tool"
        :class="{ picked: compared }"
        type="button"
        :aria-pressed="compared"
        aria-label="加入比較"
        @click.stop="emit('compare')"
      >
        +
      </button>
      <button class="tool" type="button" aria-label="複製正向提示詞" @click.stop="emit('copy')">
        ⎘
      </button>
      <button
        v-if="item.itemType === 'AIGC'"
        class="tool"
        type="button"
        aria-label="下載原始 PNG"
        @click.stop="emit('download')"
      >
        ↓
      </button>
    </div>
  </article>
</template>

<style scoped>
.card {
  position: relative;
  overflow: hidden;
  border: 1px solid var(--color-border);
  background: #111;
}

.open {
  display: block;
  width: 100%;
  padding: 0;
  border: 0;
  background: transparent;
  cursor: pointer;
}

.open img {
  display: block;
  width: 100%;
  aspect-ratio: 1;
  object-fit: cover;
  background: #090909;
}

.badge {
  position: absolute;
  top: 0.45rem;
  left: 0.45rem;
  padding: 0.2rem 0.45rem;
  border-radius: 999px;
  background: #e5b96b;
  color: #1e2420;
  font-size: 0.72rem;
  font-weight: 700;
}

.meta {
  position: absolute;
  right: 0.4rem;
  bottom: 0.4rem;
  left: 0.45rem;
  display: flex;
  justify-content: space-between;
  gap: 0.5rem;
  color: #f7f4ee;
  font-weight: 650;
  font-size: 0.84rem;
  text-shadow: 0 1px 2px rgba(0, 0, 0, 0.85);
}

.tools {
  position: absolute;
  top: 0.45rem;
  right: 0.45rem;
  display: grid;
  gap: 0.35rem;
  opacity: 0;
}

.card:hover .tools,
.card:focus-within .tools {
  opacity: 1;
}

.tool {
  width: 2rem;
  height: 2rem;
  border: 0;
  border-radius: 999px;
  background: rgba(16, 18, 16, 0.78);
  color: #f3efe6;
  cursor: pointer;
}

.tool.loved {
  background: #d64545;
  color: #fff;
}

.tool.picked {
  background: #e5b96b;
  color: #1e2420;
}

@media (hover: none) {
  .tools {
    opacity: 1;
  }
}
</style>
