<script setup lang="ts">
import { useArchive } from '@/composables/useArchive'

const archive = useArchive()
</script>

<template>
  <div v-if="archive.overlay.value === 'prompt-index'" class="scrim" @click.self="archive.closeOverlay()">
    <article class="panel" role="dialog" aria-modal="true">
      <header>
        <h2>提示詞搜尋</h2>
        <button type="button" @click="archive.closeOverlay()">關閉</button>
      </header>
      <p>點選標籤或 LoRA，會打開全部作品並套用篩選。</p>
      <div class="pills">
        <button v-for="tag in archive.allTags.value" :key="tag" type="button" @click="archive.applyTag(tag)">
          {{ tag }}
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
  width: min(720px, 100%);
  padding: 1.3rem;
  background: var(--paper-cream);
  color: var(--ink-dark);
}

header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

h2 {
  font-family: 'Cormorant Garamond', 'Noto Serif TC', serif;
}

.pills {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  margin-top: 1rem;
}

button {
  padding: 0.3rem 0.55rem;
  border: 1px solid var(--botanical-sage);
  background: rgba(122, 154, 130, 0.12);
  color: inherit;
  cursor: pointer;
}
</style>
