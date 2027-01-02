<script setup lang="ts">
import { reactive, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { assistants, type AssistantGalleryItem } from '@/data/assistants'

const activePhotoIndex = reactive<Record<string, number>>(
  Object.fromEntries(assistants.map((item) => [item.id, 0])),
)

const lightboxItem = ref<AssistantGalleryItem | null>(null)

function currentPhoto(assistantId: string, gallery: AssistantGalleryItem[]): AssistantGalleryItem | null {
  const index = activePhotoIndex[assistantId] ?? 0
  return gallery[index] ?? gallery[0] ?? null
}

function selectPhoto(assistantId: string, index: number) {
  activePhotoIndex[assistantId] = index
}
</script>

<template>
  <article class="assistants-page page-width">
    <header class="page-head">
      <p class="section-kicker">Assistants</p>
      <h1 class="section-title">工作室助手</h1>
      <p class="section-copy">
        記錄陪伴 Genart Studio 運作的每一位 AI 小助手、專屬形象照，以及各自負責串接與協助的工作項目。
      </p>
    </header>

    <section class="assistant-list" aria-label="助手名單">
      <article
        v-for="assistant in assistants"
        :id="assistant.id"
        :key="assistant.id"
        class="assistant-card"
      >
        <div class="visual-col">
          <button
            v-if="currentPhoto(assistant.id, assistant.gallery)"
            class="portrait-frame"
            type="button"
            :aria-label="`放大檢視 ${assistant.name} ${currentPhoto(assistant.id, assistant.gallery)?.label}`"
            @click="lightboxItem = currentPhoto(assistant.id, assistant.gallery)"
          >
            <img
              :src="currentPhoto(assistant.id, assistant.gallery)?.src"
              :alt="currentPhoto(assistant.id, assistant.gallery)?.alt"
            >
            <span class="zoom-hint">點擊放大</span>
          </button>

          <div v-if="assistant.gallery.length > 1" class="thumb-strip" role="tablist" :aria-label="`${assistant.name} 形象照切換`">
            <button
              v-for="(photo, idx) in assistant.gallery"
              :key="photo.src"
              class="thumb-btn"
              :class="{ active: (activePhotoIndex[assistant.id] ?? 0) === idx }"
              type="button"
              role="tab"
              :aria-selected="(activePhotoIndex[assistant.id] ?? 0) === idx"
              @click="selectPhoto(assistant.id, idx)"
            >
              <img :src="photo.src" :alt="photo.alt">
              <span>{{ photo.label }}</span>
            </button>
          </div>
        </div>

        <div class="info-col">
          <div class="name-row">
            <div>
              <p class="codename">{{ assistant.codename }}</p>
              <h2>{{ assistant.name }}</h2>
            </div>
            <span class="status-pill" :class="assistant.status">
              {{ assistant.status === 'active' ? '運作中' : '籌備中' }}
            </span>
          </div>

          <p class="role-line">{{ assistant.role }}</p>
          <p class="tagline">{{ assistant.tagline }}</p>
          <p class="description">{{ assistant.description }}</p>

          <div class="detail-block">
            <h3>她幫我做什麼</h3>
            <ul class="task-list">
              <li v-for="task in assistant.responsibilities" :key="task">{{ task }}</li>
            </ul>
          </div>

          <div class="detail-block">
            <h3>已串接模組</h3>
            <ul class="tag-list">
              <li v-for="tag in assistant.integrations" :key="tag">{{ tag }}</li>
            </ul>
          </div>

          <div v-if="assistant.links.length" class="card-links">
            <RouterLink
              v-for="link in assistant.links"
              :key="link.to"
              class="button button-secondary"
              :to="link.to"
            >
              {{ link.label }} →
            </RouterLink>
          </div>
        </div>
      </article>

      <aside class="future-slot">
        <p class="codename">Next Assistant</p>
        <h2>更多小助手席位預留中</h2>
        <p>
          之後有新的專職小助手加入（例如開發紀錄整理、提示詞審查或書皮設計協作），只要補充形象照與職責設定就會自動顯示在這裡。
        </p>
      </aside>
    </section>

    <Teleport to="body">
      <div
        v-if="lightboxItem"
        class="lightbox"
        role="dialog"
        aria-modal="true"
        :aria-label="lightboxItem.alt"
        @click.self="lightboxItem = null"
      >
        <div class="lightbox-inner">
          <button class="lightbox-close" type="button" aria-label="關閉預覽" @click="lightboxItem = null">✕</button>
          <img :src="lightboxItem.src" :alt="lightboxItem.alt">
          <p>{{ lightboxItem.label }}</p>
        </div>
      </div>
    </Teleport>
  </article>
</template>

<style scoped>
.assistants-page {
  padding-top: 1.5rem;
  padding-bottom: 3.5rem;
}

.page-head h1 {
  font-size: clamp(2rem, 5vw, 3rem);
}

.assistant-list {
  display: grid;
  gap: 1.75rem;
  margin-top: 2rem;
}

.assistant-card {
  display: grid;
  grid-template-columns: minmax(17rem, 23rem) minmax(0, 1fr);
  gap: 1.75rem;
  padding: 1.5rem;
  border: 1px solid rgba(196, 146, 74, 0.34);
  background:
    linear-gradient(180deg, rgba(224, 181, 106, 0.045), transparent 36%),
    var(--color-background-soft);
}

.visual-col {
  display: grid;
  align-content: start;
  gap: 0.85rem;
}

.portrait-frame {
  position: relative;
  display: block;
  width: 100%;
  padding: 0;
  overflow: hidden;
  border: 1px solid rgba(196, 146, 74, 0.42);
  background: #0d0f13;
  cursor: zoom-in;
}

.portrait-frame img {
  display: block;
  width: 100%;
  aspect-ratio: 1 / 1;
  object-fit: cover;
  transition: transform 240ms ease;
}

.portrait-frame:hover img {
  transform: scale(1.03);
}

.zoom-hint {
  position: absolute;
  right: 0.65rem;
  bottom: 0.65rem;
  padding: 0.22rem 0.55rem;
  border: 1px solid rgba(196, 146, 74, 0.45);
  background: rgba(10, 12, 16, 0.78);
  color: var(--color-heading);
  font-size: 0.72rem;
  letter-spacing: 0.06em;
}

.thumb-strip {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.6rem;
}

.thumb-btn {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  padding: 0.38rem 0.5rem;
  border: 1px solid var(--color-border);
  background: rgba(255, 255, 255, 0.02);
  color: var(--color-text-muted);
  font: inherit;
  font-size: 0.82rem;
  cursor: pointer;
}

.thumb-btn img {
  width: 38px;
  height: 38px;
  object-fit: cover;
  border: 1px solid rgba(255, 255, 255, 0.08);
  flex: none;
}

.thumb-btn.active {
  border-color: var(--color-accent);
  background: rgba(196, 146, 74, 0.12);
  color: var(--color-heading);
}

.info-col {
  display: grid;
  align-content: start;
  gap: 0.95rem;
}

.name-row {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem;
}

.codename {
  margin: 0 0 0.2rem;
  color: var(--color-accent);
  font-size: 0.74rem;
  letter-spacing: 0.14em;
  text-transform: uppercase;
}

.info-col h2 {
  margin: 0;
  color: var(--color-heading);
  font-size: clamp(1.6rem, 3vw, 2.1rem);
}

.status-pill {
  padding: 0.22rem 0.65rem;
  border-radius: 999px;
  font-size: 0.76rem;
  font-weight: 600;
}

.status-pill.active {
  border: 1px solid rgba(88, 185, 157, 0.5);
  background: rgba(88, 185, 157, 0.14);
  color: #8ee0c6;
}

.status-pill.planned {
  border: 1px solid var(--color-border);
  color: var(--color-text-muted);
}

.role-line {
  margin: -0.35rem 0 0;
  color: #e5b96b;
  font-size: 0.96rem;
  font-weight: 600;
}

.tagline {
  margin: 0;
  color: var(--color-heading);
  font-size: 1rem;
}

.description {
  margin: 0;
  color: var(--color-text-muted);
  font-size: 0.92rem;
  line-height: 1.65;
}

.detail-block h3 {
  margin: 0 0 0.5rem;
  color: var(--color-heading);
  font-size: 0.92rem;
  letter-spacing: 0.06em;
}

.task-list {
  display: grid;
  gap: 0.45rem;
  margin: 0;
  padding-left: 1.15rem;
  color: var(--color-text);
  font-size: 0.9rem;
  line-height: 1.55;
}

.tag-list {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.tag-list li {
  padding: 0.26rem 0.65rem;
  border: 1px solid rgba(196, 146, 74, 0.34);
  background: rgba(196, 146, 74, 0.08);
  color: var(--color-heading);
  font-size: 0.8rem;
}

.card-links {
  display: flex;
  flex-wrap: wrap;
  gap: 0.7rem;
  margin-top: 0.25rem;
}

.future-slot {
  padding: 1.35rem 1.5rem;
  border: 1px dashed rgba(196, 146, 74, 0.34);
  background: rgba(255, 255, 255, 0.015);
}

.future-slot h2 {
  margin: 0 0 0.45rem;
  color: var(--color-heading);
  font-size: 1.15rem;
}

.future-slot p {
  margin: 0;
  color: var(--color-text-muted);
  font-size: 0.9rem;
}

.lightbox {
  position: fixed;
  inset: 0;
  z-index: 120;
  display: grid;
  place-items: center;
  padding: 1.5rem;
  background: rgba(6, 8, 10, 0.86);
  backdrop-filter: blur(6px);
}

.lightbox-inner {
  position: relative;
  display: grid;
  gap: 0.65rem;
  max-width: min(46rem, 94vw);
  text-align: center;
}

.lightbox-inner img {
  display: block;
  max-width: 100%;
  max-height: 82vh;
  border: 1px solid rgba(196, 146, 74, 0.48);
  object-fit: contain;
}

.lightbox-inner p {
  margin: 0;
  color: var(--color-heading);
  font-size: 0.9rem;
}

.lightbox-close {
  position: absolute;
  top: -0.75rem;
  right: -0.75rem;
  width: 34px;
  height: 34px;
  border: 1px solid rgba(196, 146, 74, 0.55);
  border-radius: 999px;
  background: #101216;
  color: var(--color-heading);
  cursor: pointer;
}

@media (max-width: 820px) {
  .assistant-card {
    grid-template-columns: 1fr;
  }
}
</style>
