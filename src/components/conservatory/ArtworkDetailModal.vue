<script setup lang="ts">
import { useArchive } from '@/composables/useArchive'

const archive = useArchive()
</script>

<template>
  <div v-if="archive.overlay.value === 'artwork' && archive.selectedArtwork.value" class="scrim" @click.self="archive.closeOverlay()">
    <article class="folio" role="dialog" aria-modal="true">
      <button class="close" type="button" @click="archive.closeOverlay()">關閉</button>
      <div class="preview">
        <img :src="archive.selectedArtwork.value.imageUrl" :alt="archive.selectedArtwork.value.title">
      </div>
      <aside class="card">
        <p class="kicker">Botanical Specimen & AI Recipe</p>
        <h2>{{ archive.selectedArtwork.value.title }}</h2>
        <p class="meta">
          {{ archive.selectedArtwork.value.createdAt }}
          ·
          {{ archive.selectedArtwork.value.bookId ? '系列頁' : '書桌單張' }}
        </p>
        <dl>
          <div>
            <dt>Model</dt>
            <dd>{{ archive.selectedArtwork.value.meta.model }}</dd>
          </div>
          <div>
            <dt>Resolution</dt>
            <dd>{{ archive.selectedArtwork.value.meta.resolution }}</dd>
          </div>
          <div>
            <dt>Sampler / CFG / Seed</dt>
            <dd>
              {{ archive.selectedArtwork.value.meta.sampler }} ·
              {{ archive.selectedArtwork.value.meta.cfgScale }} ·
              {{ archive.selectedArtwork.value.meta.seed }}
            </dd>
          </div>
        </dl>
        <div class="prompt">
          <div class="prompt-bar">
            <span>Positive prompt</span>
            <button type="button" @click="archive.copyPrompt(archive.selectedArtwork.value!.meta.positivePrompt)">
              Copy Prompt
            </button>
          </div>
          <pre>{{ archive.selectedArtwork.value.meta.positivePrompt }}</pre>
          <p v-if="archive.selectedArtwork.value.meta.negativePrompt" class="neg">
            Negative: {{ archive.selectedArtwork.value.meta.negativePrompt }}
          </p>
        </div>
        <div class="pills">
          <button
            v-for="lora in archive.selectedArtwork.value.meta.loras"
            :key="lora.name"
            type="button"
            @click="archive.applyTag(lora.name)"
          >
            LoRA {{ lora.name }} {{ lora.weight }}
          </button>
          <button v-for="tag in archive.selectedArtwork.value.tags" :key="tag" type="button" @click="archive.applyTag(tag)">
            {{ tag }}
          </button>
        </div>
        <div class="actions">
          <a
            v-if="archive.selectedArtwork.value.externalLinks?.pixiv"
            :href="archive.selectedArtwork.value.externalLinks.pixiv"
            target="_blank"
            rel="noopener"
          >Pixiv</a>
          <a
            v-if="archive.selectedArtwork.value.externalLinks?.twitter"
            :href="archive.selectedArtwork.value.externalLinks.twitter"
            target="_blank"
            rel="noopener"
          >X</a>
          <button type="button" @click="archive.toggleFavorite(archive.selectedArtwork.value.id)">
            {{ archive.selectedArtwork.value.isFavorite ? '已收藏' : 'Collect / Bookmark' }}
          </button>
        </div>
      </aside>
    </article>
  </div>
</template>

<style scoped>
.scrim {
  position: absolute;
  inset: 0;
  z-index: 50;
  display: grid;
  place-items: center;
  padding: 5.5rem 1rem 1rem;
  background: rgba(15, 23, 19, 0.45);
}

.folio {
  position: relative;
  display: grid;
  grid-template-columns: minmax(0, 1.1fr) minmax(18rem, 0.9fr);
  gap: 0;
  width: min(1180px, 100%);
  max-height: 82svh;
  overflow: auto;
  background: var(--paper-cream);
  color: var(--ink-dark);
  box-shadow: 0 30px 80px rgba(0, 0, 0, 0.35);
}

.preview {
  background: #1e2420;
}

.preview img {
  display: block;
  width: 100%;
  height: 100%;
  max-height: 82svh;
  object-fit: contain;
}

.card {
  padding: 1.4rem 1.3rem 1.6rem;
}

.kicker,
.meta,
dt {
  color: var(--ink-muted);
  font-size: 0.75rem;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

h2 {
  margin: 0.35rem 0 0.5rem;
  font-family: 'Cormorant Garamond', 'Noto Serif TC', serif;
  font-size: 1.8rem;
}

dl {
  display: grid;
  gap: 0.45rem;
  margin: 1rem 0;
}

dd {
  font-family: 'JetBrains Mono', monospace;
  font-size: 0.82rem;
}

.prompt-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 0.35rem;
}

pre,
.neg {
  padding: 0.7rem;
  background: var(--paper-aged);
  font-family: 'JetBrains Mono', monospace;
  font-size: 0.75rem;
  white-space: pre-wrap;
}

.pills,
.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  margin-top: 0.8rem;
}

.pills button,
.actions a,
.actions button,
.close,
.prompt-bar button {
  padding: 0.3rem 0.55rem;
  border: 1px solid var(--botanical-sage);
  background: rgba(122, 154, 130, 0.12);
  color: var(--ink-dark);
  cursor: pointer;
}

.close {
  position: absolute;
  top: 0.7rem;
  right: 0.7rem;
  z-index: 1;
}

@media (max-width: 800px) {
  .folio {
    grid-template-columns: 1fr;
  }
}
</style>
