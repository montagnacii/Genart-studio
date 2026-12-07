<script setup lang="ts">
import type { SafebooruRecord } from '@/api/imageApi'

defineProps<{
  record: SafebooruRecord
  compared: boolean
}>()

const emit = defineEmits<{
  open: []
  favorite: []
  compare: []
  copy: []
}>()
</script>

<template>
  <article class="card">
    <button class="open" type="button" @click="emit('open')">
      <img :src="record.imageUrl" alt="">
      <span class="meta">
        <span>#{{ record.externalId || record.id }}</span>
        <span v-if="record.score != null">{{ record.score }}</span>
      </span>
    </button>
    <div class="tools">
      <button
        class="tool"
        :class="{ loved: record.isFavorite }"
        type="button"
        :aria-pressed="record.isFavorite"
        aria-label="收藏"
        title="收藏"
        @click="emit('favorite')"
      >
        {{ record.isFavorite ? '♥' : '♡' }}
      </button>
      <button
        class="tool"
        :class="{ picked: compared }"
        type="button"
        :aria-pressed="compared"
        aria-label="加入比較"
        title="加入比較"
        @click="emit('compare')"
      >
        ⇄
      </button>
      <button class="tool" type="button" aria-label="複製提示詞" title="複製提示詞" @click="emit('copy')">
        ⎘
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
  transition: opacity 0.15s ease;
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
