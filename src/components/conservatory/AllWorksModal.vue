<script setup lang="ts">
import { useArchive } from '@/composables/useArchive'

const archive = useArchive()
</script>

<template>
  <div v-if="archive.overlay.value === 'all-works'" class="scrim" @click.self="archive.closeOverlay()">
    <article class="panel" role="dialog" aria-modal="true">
      <header>
        <div>
          <p>All Works 全部作品</p>
          <h2 v-if="archive.tagFilter.value">篩選：{{ archive.tagFilter.value }}</h2>
          <h2 v-else>溫室圖鑑總覽</h2>
        </div>
        <button type="button" @click="archive.tagFilter.value = ''; archive.closeOverlay()">關閉</button>
      </header>
      <div class="grid">
        <button
          v-for="item in archive.filteredArtworks.value"
          :key="item.id"
          type="button"
          @click="archive.openArtwork(item.id)"
        >
          <img :src="item.thumbnailUrl" :alt="item.title">
          <span>{{ item.title }}</span>
        </button>
      </div>
    </article>
  </div>
</template>

<style scoped>
.scrim {
  position: absolute;
  inset: 0;
  z-index: 46;
  display: grid;
  place-items: center;
  padding: 5.5rem 1rem 1rem;
  background: rgba(15, 23, 19, 0.42);
}

.panel {
  width: min(1100px, 100%);
  max-height: 82svh;
  overflow: auto;
  padding: 1.2rem;
  background: var(--paper-cream);
  color: var(--ink-dark);
}

header {
  display: flex;
  justify-content: space-between;
  gap: 1rem;
  margin-bottom: 1rem;
}

h2 {
  font-family: 'Cormorant Garamond', 'Noto Serif TC', serif;
}

.grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(10rem, 1fr));
  gap: 0.7rem;
}

button {
  padding: 0.4rem;
  border: 1px solid transparent;
  background: var(--paper-aged);
  color: inherit;
  text-align: left;
  cursor: pointer;
}

img {
  display: block;
  width: 100%;
  height: 8rem;
  margin-bottom: 0.35rem;
  object-fit: cover;
}
</style>
