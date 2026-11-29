<script setup lang="ts">
import { ref } from 'vue'
import { useArchive } from '@/composables/useArchive'

const archive = useArchive()
const flipping = ref(false)

function flip(direction: 'prev' | 'next') {
  flipping.value = true
  window.setTimeout(() => {
    if (direction === 'next') {
      archive.nextPage()
    } else {
      archive.prevPage()
    }
    flipping.value = false
  }, 420)
}
</script>

<template>
  <div
    v-if="archive.overlay.value === 'book' && archive.selectedBook.value && archive.selectedBookId.value !== 'seasonal-collection'"
    class="scrim"
    @click.self="archive.closeOverlay()"
  >
    <article class="spread" role="dialog" aria-modal="true">
      <button class="close" type="button" @click="archive.closeOverlay()">關閉圖鑑</button>
      <section class="page left">
        <p
          v-if="archive.selectedBook.value.title !== archive.selectedBook.value.subtitle"
          class="kicker"
        >
          {{ archive.selectedBook.value.title }}
        </p>
        <h2>{{ archive.selectedBook.value.subtitle }}</h2>
        <p class="note">{{ archive.selectedBook.value.description }}</p>
        <div class="grid">
          <button
            v-for="item in archive.bookPages.value[archive.bookPage.value] ?? []"
            :key="item.id"
            type="button"
            :class="{ active: item.id === archive.selectedArtworkId.value }"
            @click="archive.selectInBook(item.id)"
          >
            <img :src="item.thumbnailUrl" :alt="item.title">
            <span>{{ item.title }}</span>
          </button>
        </div>
        <div class="pager">
          <button type="button" :disabled="archive.bookPage.value === 0" @click="flip('prev')">Prev 上一頁</button>
          <span>{{ archive.bookPage.value + 1 }} / {{ archive.bookPages.value.length }}</span>
          <button
            type="button"
            :disabled="archive.bookPage.value >= archive.bookPages.value.length - 1"
            @click="flip('next')"
          >
            Next 下一頁
          </button>
        </div>
      </section>
      <section class="page right" :class="{ flipping }">
        <template v-if="archive.selectedArtwork.value">
          <img :src="archive.selectedArtwork.value.imageUrl" :alt="archive.selectedArtwork.value.title">
          <div class="caption">
            <strong>{{ archive.selectedArtwork.value.title }}</strong>
            <button type="button" @click="archive.openArtwork(archive.selectedArtwork.value.id)">
              打開標本卡
            </button>
          </div>
        </template>
      </section>
    </article>
  </div>
</template>

<style scoped>
.scrim {
  position: absolute;
  inset: 0;
  z-index: 48;
  display: grid;
  place-items: center;
  padding: 5.5rem 1rem 1rem;
  background: rgba(15, 23, 19, 0.42);
  perspective: 1400px;
}

.spread {
  display: grid;
  grid-template-columns: 1fr 1fr;
  width: min(1180px, 100%);
  height: min(82svh, 860px);
  overflow: hidden;
  background: var(--paper-cream);
  box-shadow: 0 40px 80px rgba(0, 0, 0, 0.4);
  color: var(--ink-dark);
  transform-style: preserve-3d;
}

.page {
  padding: 1.4rem;
}

.left {
  border-right: 1px solid rgba(30, 36, 32, 0.1);
  background: linear-gradient(90deg, var(--paper-aged), var(--paper-cream) 18%);
}

.right {
  position: relative;
  transform-origin: left center;
  transition: transform 0.42s var(--ease-organic);
}

.right.flipping {
  transform: rotateY(-160deg);
}

.right img {
  width: 100%;
  height: calc(100% - 3.4rem);
  object-fit: contain;
  background: #1e2420;
}

h2 {
  font-family: 'Cormorant Garamond', 'Noto Serif TC', serif;
  font-size: 2rem;
}

.note,
.kicker {
  color: var(--ink-muted);
}

.grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.5rem;
  margin-top: 1rem;
}

.grid button {
  padding: 0.35rem;
  border: 1px solid transparent;
  background: var(--paper-aged);
  color: inherit;
  text-align: left;
  cursor: pointer;
}

.grid button.active,
.grid button:hover {
  border-color: var(--sunlight-gold);
}

.grid img {
  display: block;
  width: 100%;
  height: 5.5rem;
  margin-bottom: 0.3rem;
  object-fit: cover;
}

.pager,
.caption {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.5rem;
  margin-top: 0.8rem;
}

button,
.close {
  padding: 0.3rem 0.55rem;
  border: 1px solid var(--botanical-sage);
  background: transparent;
  color: var(--ink-dark);
  cursor: pointer;
}

.close {
  position: absolute;
  top: 5.6rem;
  right: 1.2rem;
  z-index: 2;
}

@media (max-width: 800px) {
  .spread {
    grid-template-columns: 1fr;
    height: auto;
    max-height: 82svh;
    overflow: auto;
  }

  .right.flipping {
    transform: none;
  }
}
</style>
