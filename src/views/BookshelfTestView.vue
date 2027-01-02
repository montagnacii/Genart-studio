<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { listPublicCollections, type ArtworkCollection } from '@/api/collectionApi'
import ShelfLibraryStage, { type ShelfBookSpec } from '@/components/book3d/ShelfLibraryStage.vue'
import type { ActiveSpreadInfo } from '@/lib/book3d/collectionBookCache'
import { resolveThumbnailUrl } from '@/lib/resolveThumbnailUrl'

const sigilList = [
  'M12 21V10M12 14c-3.2-.4-5-2.4-5-5 2.6.2 4.4 1.6 5 3.2C13 10.6 14.8 9.2 17 9c0 2.6-1.8 4.6-5 5z',
  'M12 3.5 19 7.5v9L12 20.5 5 16.5v-9L12 3.5z',
  'M15.5 4.5a6.5 6.5 0 1 0 4 11.2 5.2 5.2 0 0 1-4-11.2z',
  'M5 19c4-1 6.2-3.4 7-7 .8 3.6 3 6 7 7M12 12V4M12 9c2.2-1.4 3.6-1.2 5-.2M12 12c2.4.2 3.8 1.2 5 2.6',
  'M12 20c-3.2-2.4-5-5.6-5-9.2C7 6.4 9.2 4 12 4s5 2.4 5 6.8c0 3.6-1.8 6.8-5 9.2z',
]

function parseHexTint(hex: string | null | undefined): number {
  const cleaned = (hex ?? '').trim().replace(/^#/, '')
  const parsed = Number.parseInt(cleaned, 16)
  return Number.isFinite(parsed) ? parsed : 0x2d5a43
}

function yearOf(dateStr: string): string {
  const d = new Date(dateStr)
  return Number.isNaN(d.getTime()) ? '' : String(d.getFullYear())
}

const collections = ref<ArtworkCollection[]>([])
const isLoading = ref(true)

const shelfBooks = computed<ShelfBookSpec[]>(() =>
  collections.value.map((col) => ({
    id: String(col.id),
    shelf: col.shelfRow === 0 ? 0 : 1,
    width: Math.max(0.45, Math.min(1.3, col.spineWidth || 0.85)),
    height: 1,
    tint: parseHexTint(col.spineColor),
    frontCoverUrl: resolveThumbnailUrl(col.frontCoverUrl) || null,
    spineImageUrl: resolveThumbnailUrl(col.spineImageUrl) || null,
    backCoverUrl: resolveThumbnailUrl(col.backCoverUrl || col.frontCoverUrl) || null,
  })),
)

const catalogue = computed(() =>
  collections.value.map((col, idx) => ({
    id: String(col.id),
    title: col.title,
    volume: col.volumeLabel || `Vol. ${String(idx + 1).padStart(2, '0')}`,
    year: yearOf(col.createdAt),
    sigil: sigilList[idx % sigilList.length]!,
  })),
)

onMounted(async () => {
  try {
    collections.value = await listPublicCollections()
  } catch {
    collections.value = []
  } finally {
    isLoading.value = false
  }
})

const stage = ref<{
  activate: (id: string | null) => void
  flipPrev: () => void
  flipNext: () => void
} | null>(null)
const active = ref<string | null>(null)
const spreadInfo = ref<ActiveSpreadInfo | null>(null)
const copiedPrompt = ref(false)
let copiedTimer: number | null = null
const rail = ref<HTMLElement | null>(null)
const dragging = ref(false)

const showWorkToolbar = computed(
  () => Boolean(active.value && spreadInfo.value && !spreadInfo.value.isIntro && spreadInfo.value.workId),
)

async function copyCurrentPrompt() {
  const prompt = spreadInfo.value?.positivePrompt
  if (!prompt) {
    return
  }
  try {
    await navigator.clipboard.writeText(prompt)
    copiedPrompt.value = true
    if (copiedTimer !== null) {
      window.clearTimeout(copiedTimer)
    }
    copiedTimer = window.setTimeout(() => {
      copiedPrompt.value = false
      copiedTimer = null
    }, 1600)
  } catch {
    // 瀏覽器不支援或拒絕剪貼簿權限時安靜忽略
  }
}

function onKeyDown(event: KeyboardEvent) {
  if (!active.value) {
    return
  }
  if (event.key === 'ArrowRight') {
    stage.value?.flipNext()
  } else if (event.key === 'ArrowLeft') {
    stage.value?.flipPrev()
  } else if (event.key === 'Escape') {
    stage.value?.activate(null)
  }
}

onMounted(() => {
  window.addEventListener('keydown', onKeyDown)
})

onUnmounted(() => {
  window.removeEventListener('keydown', onKeyDown)
  if (copiedTimer !== null) {
    window.clearTimeout(copiedTimer)
  }
})

watch(
  () => spreadInfo.value?.workId,
  () => {
    copiedPrompt.value = false
  },
)

let drag: { x: number; left: number } | null = null
let dragged = false
let ignoreClick = false

function choose(id: string) {
  if (ignoreClick) {
    return
  }
  stage.value?.activate(id)
}

function onPointerMove(event: PointerEvent) {
  if (!drag || !rail.value) {
    return
  }
  const delta = event.clientX - drag.x
  if (Math.abs(delta) > 5) {
    dragged = true
  }
  rail.value.scrollLeft = drag.left - delta
}

function onPointerUp() {
  drag = null
  dragging.value = false
  window.removeEventListener('pointermove', onPointerMove)
  window.removeEventListener('pointerup', onPointerUp)
  if (!dragged) {
    return
  }
  ignoreClick = true
  requestAnimationFrame(() => {
    ignoreClick = false
  })
}

function onPointerDown(event: PointerEvent) {
  if (!rail.value || event.button !== 0) {
    return
  }
  drag = { x: event.clientX, left: rail.value.scrollLeft }
  dragged = false
  dragging.value = true
  window.addEventListener('pointermove', onPointerMove)
  window.addEventListener('pointerup', onPointerUp)
}

function onWheel(event: WheelEvent) {
  if (!rail.value || rail.value.scrollWidth <= rail.value.clientWidth) {
    return
  }
  const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY
  rail.value.scrollLeft += delta
  event.preventDefault()
}

watch(active, (id) => {
  if (!id || !rail.value || drag) {
    return
  }
  rail.value.querySelector<HTMLElement>(`[data-book="${id}"]`)?.scrollIntoView({
    inline: 'center',
    block: 'nearest',
    behavior: 'smooth',
  })
})
</script>

<template>
  <section class="scene" aria-label="書櫃測試區域">
    <div class="stage">
      <ShelfLibraryStage
        ref="stage"
        class="books"
        :books="shelfBooks"
        @choose="active = $event"
        @spread-change="spreadInfo = $event"
      />
      <RouterLink class="leave" to="/">返回首頁</RouterLink>
    </div>

    <Transition name="bar-fade">
      <div v-if="showWorkToolbar && spreadInfo" class="reader-bar" role="toolbar" aria-label="作品頁工具列">
        <button
          type="button"
          class="reader-arrow"
          :disabled="spreadInfo.spread <= 0"
          aria-label="上一頁"
          @click="stage?.flipPrev()"
        >
          ‹
        </button>
        <span class="reader-page">
          作品 {{ spreadInfo.workIndex + 1 }} / {{ spreadInfo.totalWorks }}
        </span>
        <button
          type="button"
          class="reader-arrow"
          :disabled="spreadInfo.spread >= spreadInfo.totalSpreads - 1"
          aria-label="下一頁"
          @click="stage?.flipNext()"
        >
          ›
        </button>
        <span class="reader-sep" aria-hidden="true" />
        <button
          type="button"
          class="reader-action"
          :class="{ copied: copiedPrompt }"
          :disabled="!spreadInfo.positivePrompt"
          @click="copyCurrentPrompt"
        >
          複製提示詞
        </button>
      </div>
    </Transition>
    <nav class="catalogue" aria-label="書架書名">
      <div
        v-if="catalogue.length > 0"
        ref="rail"
        class="rail"
        :class="{ dragging }"
        @pointerdown="onPointerDown"
        @pointercancel="onPointerUp"
        @wheel="onWheel"
      >
        <button
          v-for="book in catalogue"
          :key="book.id"
          type="button"
          :data-book="book.id"
          :class="{ on: active === book.id }"
          :aria-pressed="active === book.id"
          @click="choose(book.id)"
        >
          <span class="year">{{ book.year }}</span>
          <span class="mark">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path :d="book.sigil" />
            </svg>
            {{ book.volume }}
          </span>
          <strong>{{ book.title }}</strong>
        </button>
      </div>
      <p v-else-if="!isLoading" class="shelf-empty-note">目前尚無公開作品集，書架為空</p>
    </nav>
  </section>
</template>

<style scoped>
.scene {
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
  background: #d8c4a8;
  color: #3a2a1c;
  font-family: 'Cormorant Garamond', 'Noto Serif TC', 'Microsoft JhengHei', serif;
}

.stage {
  position: absolute;
  inset: 0;
}

.books {
  position: absolute;
  inset: 0;
}

.leave {
  position: absolute;
  top: 18px;
  left: 18px;
  z-index: 3;
  border: 1px solid rgba(58, 42, 28, 0.35);
  border-radius: 999px;
  background: rgba(255, 250, 242, 0.72);
  padding: 8px 14px;
  color: #3a2a1c;
  font-size: 15px;
  line-height: 1.2;
  text-decoration: none;
}

.shelf-empty-note {
  margin: 0;
  padding: 3.4rem 1.5rem 1.1rem;
  color: rgba(58, 42, 28, 0.65);
  font-size: 0.92rem;
  letter-spacing: 0.08em;
  text-align: center;
}

.catalogue {
  position: absolute;
  right: 0;
  bottom: 0;
  left: 0;
  z-index: 4;
  height: 148px;
  background:
    linear-gradient(90deg, rgba(90, 66, 42, 0.16), transparent 14%, transparent 86%, rgba(90, 66, 42, 0.16)),
    linear-gradient(to top, rgba(216, 196, 168, 0.96) 40%, rgba(216, 196, 168, 0.62) 70%, rgba(216, 196, 168, 0));
}

.catalogue::before,
.catalogue::after {
  content: '';
  position: absolute;
  top: 0;
  bottom: 0;
  z-index: 2;
  width: 56px;
  pointer-events: none;
}

.catalogue::before {
  left: 0;
  background: linear-gradient(90deg, #d8c4a8, transparent);
}

.catalogue::after {
  right: 0;
  background: linear-gradient(270deg, #d8c4a8, transparent);
}

.rail {
  display: flex;
  align-items: stretch;
  height: 100%;
  gap: 18px;
  overflow-x: auto;
  overflow-y: hidden;
  padding: 10px 36px 14px;
  scrollbar-width: none;
  cursor: grab;
  user-select: none;
  touch-action: none;
}

.rail::-webkit-scrollbar {
  display: none;
}

.rail.dragging {
  cursor: grabbing;
}

.rail button {
  display: flex;
  flex: 0 0 196px;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 3px;
  border: 0;
  background: transparent;
  color: rgba(58, 42, 28, 0.72);
  cursor: grab;
  font: inherit;
}

.rail.dragging button {
  cursor: grabbing;
}

.year {
  font-size: 12px;
  letter-spacing: 0.16em;
}

.mark {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 13px;
  letter-spacing: 0.04em;
}

.mark svg {
  width: 18px;
  height: 18px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.4;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.rail strong {
  font-size: 22px;
  font-weight: 500;
  letter-spacing: 0.03em;
  line-height: 1.1;
}

.rail button.on,
.rail button:hover {
  color: #2b1c12;
}

.rail button.on strong {
  box-shadow: inset 0 -1px 0 #9a7342;
}

.reader-bar {
  position: absolute;
  bottom: 142px;
  left: 50%;
  z-index: 5;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  transform: translateX(-50%);
  padding: 6px 14px;
  border: 1px solid rgba(58, 42, 28, 0.24);
  border-radius: 999px;
  background: rgba(252, 247, 238, 0.88);
  backdrop-filter: blur(8px);
  box-shadow: 0 8px 24px rgba(42, 28, 16, 0.14);
  color: #2f2318;
  font-size: 14px;
  white-space: nowrap;
}

.reader-arrow {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: #3a2a1c;
  font-size: 19px;
  line-height: 1;
  cursor: pointer;
  transition: background-color 0.16s ease, color 0.16s ease;
}

.reader-arrow:hover:not(:disabled) {
  background: rgba(58, 42, 28, 0.1);
}

.reader-arrow:disabled {
  opacity: 0.3;
  cursor: default;
}

.reader-page {
  min-width: 72px;
  text-align: center;
  font-size: 13.5px;
  letter-spacing: 0.06em;
  color: #4d3b2a;
}

.reader-sep {
  width: 1px;
  height: 16px;
  background: rgba(58, 42, 28, 0.2);
  margin: 0 2px;
}

.reader-action {
  border: 0;
  background: transparent;
  padding: 4px 8px;
  border-radius: 999px;
  color: #2f2318;
  font: inherit;
  font-size: 13.5px;
  letter-spacing: 0.03em;
  cursor: pointer;
  transition: color 0.16s ease, background-color 0.16s ease;
}

.reader-action:hover:not(:disabled) {
  background: rgba(58, 42, 28, 0.08);
  color: #1c130b;
}

.reader-action:disabled {
  opacity: 0.38;
  cursor: default;
}

.reader-action.copied {
  color: #2d6a4f;
  font-weight: 600;
}

.bar-fade-enter-active,
.bar-fade-leave-active {
  transition: opacity 0.22s ease, transform 0.22s ease;
}

.bar-fade-enter-from,
.bar-fade-leave-to {
  opacity: 0;
  transform: translate(-50%, 8px);
}
</style>
