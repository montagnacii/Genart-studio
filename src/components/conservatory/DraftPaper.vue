<script setup lang="ts">
import type { Artwork, DraftSheet } from '@/types/artwork'

defineProps<{
  sheet: DraftSheet
  artwork?: Artwork
}>()

const emit = defineEmits<{
  open: []
  lab: []
}>()
</script>

<template>
  <button
    class="paper"
    type="button"
    :style="{
      transform: `translate(${sheet.offsetX}%, ${sheet.offsetY}%) rotate(${sheet.rotation}deg)`,
      zIndex: sheet.zIndex,
    }"
    @click="sheet.kind === 'lab' ? emit('lab') : emit('open')"
  >
    <span class="seal">{{ sheet.kind === 'lab' ? 'LAB' : 'WIP' }}</span>
    <template v-if="sheet.kind === 'lab'">
      <strong>Brush Kit / 畫筆工具盒</strong>
      <em>進入逐筆繪製實驗室</em>
    </template>
    <template v-else-if="artwork">
      <img :src="artwork.thumbnailUrl" :alt="artwork.title">
      <strong>{{ artwork.title }}</strong>
      <time>{{ artwork.createdAt }}</time>
    </template>
  </button>
</template>

<style scoped>
.paper {
  position: absolute;
  top: 8%;
  left: 0;
  width: 28%;
  min-height: 70%;
  padding: 0.7rem;
  border: 0;
  background: var(--paper-cream);
  box-shadow: 8px 14px 24px rgba(15, 23, 19, 0.28);
  color: var(--ink-dark);
  text-align: left;
  cursor: pointer;
  transition: transform 0.35s var(--ease-organic), box-shadow 0.35s var(--ease-organic);
}

.paper:hover {
  box-shadow: 10px 22px 30px rgba(15, 23, 19, 0.38);
  transform: translateY(-8px) scale(1.03) !important;
}

.paper img {
  display: block;
  width: 100%;
  height: 7rem;
  margin-bottom: 0.45rem;
  object-fit: cover;
}

.seal {
  display: inline-block;
  margin-bottom: 0.35rem;
  padding: 0.1rem 0.35rem;
  border-radius: 99px;
  background: #7a2f2a;
  color: var(--paper-cream);
  font-size: 0.65rem;
  letter-spacing: 0.08em;
}

strong,
em,
time {
  display: block;
}

strong {
  font-family: 'Cormorant Garamond', 'Noto Serif TC', serif;
  font-size: 0.95rem;
}

em,
time {
  color: var(--ink-muted);
  font-size: 0.75rem;
  font-style: normal;
}

@media (max-width: 719px) {
  .paper {
    width: 42%;
    min-height: 58%;
  }
}
</style>
