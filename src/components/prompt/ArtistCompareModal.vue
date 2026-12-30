<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import type { PromptArtist } from '@/api/promptLibraryApi'
import LibraryThumb from '@/components/prompt/LibraryThumb.vue'

const props = defineProps<{
  artists: PromptArtist[]
  getPrimarySrc: (artist: PromptArtist) => string
  getSecondarySrc: (artist: PromptArtist) => string
  isSelected: (tag: string) => boolean
  isFavorite: (tag: string) => boolean
  copiedKey: string
}>()

const emit = defineEmits<{
  close: []
  clear: []
  remove: [tag: string]
  copy: [artist: PromptArtist]
  toggle: [artist: PromptArtist, event?: Event]
  favorite: [artist: PromptArtist]
  addAll: []
  imageError: [tag: string]
}>()

type ImageSlot = 'primary' | 'secondary'

const imageSlot = ref<ImageSlot>('primary')
const showOrigin = ref(false)
const zoomed = ref(false)
const focal = ref({ x: 50, y: 30 })

const columnCount = computed(() => {
  const total = props.artists.length + (showOrigin.value ? 1 : 0)
  return Math.max(1, Math.min(5, total))
})

const hasAnySecondary = computed(() =>
  props.artists.some((artist) => {
    const primary = props.getPrimarySrc(artist)
    const secondary = props.getSecondarySrc(artist)
    return Boolean(secondary && secondary !== primary)
  }),
)

function srcFor(artist: PromptArtist) {
  if (imageSlot.value === 'secondary') {
    const alt = props.getSecondarySrc(artist)
    if (alt) {
      return alt
    }
  }
  return props.getPrimarySrc(artist)
}

function toggleZoom() {
  zoomed.value = !zoomed.value
  if (!zoomed.value) {
    focal.value = { x: 50, y: 30 }
  }
}

function onStageMove(event: MouseEvent) {
  if (!zoomed.value) {
    return
  }
  const target = event.currentTarget as HTMLElement | null
  if (!target) {
    return
  }
  const rect = target.getBoundingClientRect()
  if (!rect.width || !rect.height) {
    return
  }
  const x = Math.max(0, Math.min(100, ((event.clientX - rect.left) / rect.width) * 100))
  const y = Math.max(0, Math.min(100, ((event.clientY - rect.top) / rect.height) * 100))
  focal.value = { x, y }
}

const zoomStyle = computed(() => {
  if (!zoomed.value) {
    return undefined
  }
  return {
    transformOrigin: `${focal.value.x.toFixed(1)}% ${focal.value.y.toFixed(1)}%`,
    transform: 'scale(2.15)',
  }
})

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    emit('close')
  }
}

onMounted(() => {
  window.addEventListener('keydown', onKeydown)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
})
</script>

<template>
  <div class="cmp-backdrop" role="dialog" aria-modal="true" aria-label="比較畫師" @click.self="emit('close')">
    <section class="cmp-modal">
      <header class="cmp-head">
        <div class="cmp-title">
          <h2>比較畫師</h2>
          <span class="cmp-count">{{ artists.length }}</span>
        </div>

        <div class="cmp-controls">
          <div v-if="hasAnySecondary" class="cmp-seg" role="group" aria-label="同步切換預覽圖">
            <span class="cmp-seg-label">同步圖源</span>
            <button
              type="button"
              :class="{ on: imageSlot === 'primary' }"
              @click="imageSlot = 'primary'"
            >
              1
            </button>
            <button
              type="button"
              :class="{ on: imageSlot === 'secondary' }"
              @click="imageSlot = 'secondary'"
            >
              2
            </button>
          </div>

          <button
            type="button"
            class="cmp-btn"
            :class="{ active: showOrigin }"
            @click="showOrigin = !showOrigin"
          >
            {{ showOrigin ? '✓ 含原圖' : '＋ 原圖對照' }}
          </button>

          <button
            type="button"
            class="cmp-btn"
            :class="{ active: zoomed }"
            @click="toggleZoom"
          >
            {{ zoomed ? '放大中（移動同步看細節）' : '放大對比' }}
          </button>

          <button
            type="button"
            class="cmp-btn gold"
            :disabled="artists.length === 0"
            @click="emit('addAll')"
          >
            ＋ 全部加入
          </button>

          <button
            type="button"
            class="cmp-btn subtle"
            :disabled="artists.length === 0"
            @click="emit('clear')"
          >
            清空
          </button>

          <button type="button" class="cmp-btn subtle" @click="emit('close')">
            關閉
          </button>
        </div>
      </header>

      <div
        class="cmp-grid"
        :style="{ '--cmp-cols': columnCount }"
      >
        <article v-if="showOrigin" class="cmp-card origin">
          <div
            class="cmp-stage"
            :class="{ zoomed }"
            @mousemove="onStageMove"
            @click="toggleZoom"
          >
            <span class="cmp-badge origin-badge">原圖</span>
            <img
              src="/origin_model.png?v=2"
              alt="原始圖像"
              :style="zoomStyle"
            >
          </div>
          <div class="cmp-meta">
            <strong>原始圖像</strong>
            <span>無畫師基準</span>
          </div>
          <div class="cmp-actions">
            <span class="cmp-origin-note">基準參考</span>
          </div>
        </article>

        <article
          v-for="(artist, index) in artists"
          :key="artist.tag"
          class="cmp-card"
          :class="{ picked: isSelected(artist.tag) }"
        >
          <div
            class="cmp-stage"
            :class="{ zoomed }"
            @mousemove="onStageMove"
            @click="toggleZoom"
          >
            <span class="cmp-badge">{{ index + 1 }}</span>
            <img
              v-if="srcFor(artist)"
              :src="srcFor(artist)"
              :alt="artist.name"
              :style="zoomStyle"
              loading="lazy"
              decoding="async"
              @error="emit('imageError', artist.tag)"
            >
            <div v-else class="cmp-ph">
              <LibraryThumb src="" :alt="artist.name" :subtitle="artist.name" />
            </div>
          </div>

          <div class="cmp-meta">
            <div class="cmp-meta-top">
              <strong :title="artist.tag">{{ artist.tag }}</strong>
              <span v-if="artist.count != null" class="cmp-posts">{{ artist.count.toLocaleString() }}</span>
            </div>
            <span class="cmp-sub">{{ artist.name }}</span>
          </div>

          <div class="cmp-actions">
            <button type="button" class="cmp-act" @click="emit('copy', artist)">
              {{ copiedKey === `${artist.tag}:artist` ? '已複製' : '複製' }}
            </button>
            <button
              type="button"
              class="cmp-act"
              :class="{ on: isSelected(artist.tag) }"
              @click="emit('toggle', artist, $event)"
            >
              {{ isSelected(artist.tag) ? '✓ 已加入' : '＋ 加入' }}
            </button>
            <button
              type="button"
              class="cmp-icon"
              :class="{ fav: isFavorite(artist.tag) }"
              :aria-label="isFavorite(artist.tag) ? '取消收藏' : '收藏'"
              @click="emit('favorite', artist)"
            >
              {{ isFavorite(artist.tag) ? '♥' : '♡' }}
            </button>
            <button
              type="button"
              class="cmp-icon remove"
              aria-label="從比較移除"
              @click="emit('remove', artist.tag)"
            >
              ×
            </button>
          </div>
        </article>
      </div>
    </section>
  </div>
</template>

<style scoped>
.cmp-backdrop {
  position: fixed;
  inset: 0;
  z-index: 45;
  display: grid;
  place-items: center;
  padding: 16px;
  background: rgba(18, 20, 18, 0.58);
  backdrop-filter: blur(4px);
}

.cmp-modal {
  width: min(1360px, 100%);
  max-height: calc(100vh - 32px);
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 16px 18px 18px;
  border: 1px solid #d6c4a8;
  border-radius: 18px;
  background: #fff8ee;
  color: #1e2420;
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.28);
  overflow: hidden;
}

.cmp-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px 14px;
  padding-bottom: 10px;
  border-bottom: 1px solid #e7dac5;
}

.cmp-title {
  display: flex;
  align-items: center;
  gap: 8px;
}

.cmp-title h2 {
  margin: 0;
  font-size: 18px;
  font-weight: 700;
  letter-spacing: 0.02em;
}

.cmp-count {
  display: inline-grid;
  place-items: center;
  min-width: 24px;
  height: 24px;
  padding: 0 7px;
  border-radius: 999px;
  background: #e5b96b;
  color: #1e2420;
  font-size: 12px;
  font-weight: 700;
}

.cmp-controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.cmp-seg {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 6px 3px 10px;
  border: 1px solid #d6c4a8;
  border-radius: 999px;
  background: #f6ecdc;
}

.cmp-seg-label {
  font-size: 12px;
  color: #6b6154;
  margin-right: 2px;
}

.cmp-seg button {
  min-width: 24px;
  height: 24px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: #4b4339;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
}

.cmp-seg button.on {
  background: #e5b96b;
  color: #1e2420;
}

.cmp-btn {
  height: 32px;
  padding: 0 12px;
  border: 1px solid #d6c4a8;
  border-radius: 999px;
  background: #fffdf9;
  color: #1e2420;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  transition: background 0.15s ease, border-color 0.15s ease;
}

.cmp-btn:hover:not(:disabled) {
  background: #f4ead9;
}

.cmp-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.cmp-btn.active {
  border-color: #c9963d;
  background: #f8e4bc;
  color: #2b2113;
}

.cmp-btn.gold {
  border-color: #d29f46;
  background: #e5b96b;
  color: #1e2420;
}

.cmp-btn.gold:hover:not(:disabled) {
  background: #d9aa56;
}

.cmp-btn.subtle {
  background: transparent;
  color: #5b5347;
}

.cmp-grid {
  display: grid;
  grid-template-columns: repeat(var(--cmp-cols, 4), minmax(0, 1fr));
  gap: 12px;
  overflow-y: auto;
  padding-right: 2px;
}

.cmp-card {
  display: flex;
  flex-direction: column;
  border: 1px solid #e3d5bf;
  border-radius: 14px;
  background: #fffdf8;
  overflow: hidden;
}

.cmp-card.picked {
  border-color: #d29f46;
  box-shadow: 0 0 0 1px rgba(210, 159, 70, 0.35);
}

.cmp-card.origin {
  border-style: dashed;
  border-color: #c5b49b;
}

.cmp-stage {
  position: relative;
  aspect-ratio: 2 / 3;
  max-height: 62vh;
  width: 100%;
  overflow: hidden;
  background: #efe6d6;
  cursor: zoom-in;
}

.cmp-stage.zoomed {
  cursor: zoom-out;
}

.cmp-stage img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: top center;
  transition: transform 0.08s ease-out;
  will-change: transform;
}

.cmp-ph {
  width: 100%;
  height: 100%;
}

.cmp-badge {
  position: absolute;
  top: 10px;
  left: 10px;
  z-index: 2;
  min-width: 24px;
  height: 24px;
  padding: 0 7px;
  display: inline-grid;
  place-items: center;
  border-radius: 999px;
  background: rgba(229, 185, 107, 0.94);
  color: #1e2420;
  font-size: 12px;
  font-weight: 700;
  pointer-events: none;
}

.cmp-badge.origin-badge {
  background: rgba(30, 36, 32, 0.8);
  color: #fff8ee;
}

.cmp-meta {
  padding: 10px 12px 8px;
  display: grid;
  gap: 2px;
}

.cmp-meta-top {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}

.cmp-meta strong {
  font-size: 14px;
  font-weight: 700;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cmp-posts {
  flex-shrink: 0;
  font-size: 12px;
  color: #7c7161;
}

.cmp-sub {
  font-size: 12px;
  color: #6b6154;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cmp-actions {
  margin-top: auto;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 8px 10px 10px;
  border-top: 1px solid #efe5d5;
}

.cmp-act {
  flex: 1;
  height: 30px;
  padding: 0 8px;
  border: 1px solid #d9c8ae;
  border-radius: 8px;
  background: #fff8ee;
  color: #1e2420;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}

.cmp-act:hover {
  background: #f3e6d0;
}

.cmp-act.on {
  border-color: #c9963d;
  background: #e5b96b;
}

.cmp-icon {
  width: 30px;
  height: 30px;
  flex-shrink: 0;
  border: 1px solid #d9c8ae;
  border-radius: 8px;
  background: #fff8ee;
  color: #4b4339;
  font-size: 14px;
  cursor: pointer;
}

.cmp-icon.fav {
  color: #d6456b;
  border-color: #e9b4c2;
  background: #fff0f4;
}

.cmp-icon.remove:hover {
  border-color: #d98282;
  color: #b42318;
  background: #fef2f2;
}

.cmp-origin-note {
  font-size: 12px;
  color: #7c7161;
}

@media (max-width: 900px) {
  .cmp-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 520px) {
  .cmp-modal {
    padding: 12px;
  }

  .cmp-grid {
    gap: 8px;
  }
}
</style>
