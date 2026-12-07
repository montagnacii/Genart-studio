<script setup lang="ts">
import { ref, watch } from 'vue'
import { shelfTestBooks } from '@/data/shelfTestBooks'
import ShelfLibraryStage from '@/components/book3d/ShelfLibraryStage.vue'

const sigils: Record<string, string> = {
  greenhouse: 'M12 21V10M12 14c-3.2-.4-5-2.4-5-5 2.6.2 4.4 1.6 5 3.2C13 10.6 14.8 9.2 17 9c0 2.6-1.8 4.6-5 5z',
  specimens: 'M12 3.5 19 7.5v9L12 20.5 5 16.5v-9L12 3.5z',
  night: 'M15.5 4.5a6.5 6.5 0 1 0 4 11.2 5.2 5.2 0 0 1-4-11.2z',
  fern: 'M5 19c4-1 6.2-3.4 7-7 .8 3.6 3 6 7 7M12 12V4M12 9c2.2-1.4 3.6-1.2 5-.2M12 12c2.4.2 3.8 1.2 5 2.6',
  pollen: 'M12 9.2 13.4 12l2.8.4-2 2 .5 2.8L12 15.8 9.3 17.2l.5-2.8-2-2 2.8-.4L12 9.2zM12 4v2.2M12 17.8V20M4.8 7.2l1.8 1.2M17.4 15.6l1.8 1.2M4.8 16.8l1.8-1.2M17.4 8.4l1.8-1.2',
  moss: 'M8 14.5a2.2 2.2 0 1 1 0-4.4 2.2 2.2 0 0 1 0 4.4zM14.2 11.2a2.5 2.5 0 1 1 0-5 2.5 2.5 0 0 1 0 5zM15.2 16.8a2 2 0 1 1 0-4 2 2 0 0 1 0 4z',
  seed: 'M12 20c-3.2-2.4-5-5.6-5-9.2C7 6.4 9.2 4 12 4s5 2.4 5 6.8c0 3.6-1.8 6.8-5 9.2z',
  glass: 'M7 20V8.5L12 4l5 4.5V20M7 12h10M12 8.5V20',
  dusk: 'M12 16a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4zM12 4.5v1.8M12 17.7v1.8M5.2 6.2l1.3 1.3M17.5 16.5l1.3 1.3M4.5 12h1.8M17.7 12h1.8M5.2 17.8l1.3-1.3M17.5 7.5l1.3-1.3',
  ink: 'M12 4s4.2 4.6 4.2 8.2A4.2 4.2 0 0 1 12 16.4 4.2 4.2 0 0 1 7.8 12.2C7.8 8.6 12 4 12 4zM9.2 19.2h5.6',
}

const catalogue = shelfTestBooks

const stage = ref<{ activate: (id: string | null) => void } | null>(null)
const active = ref<string | null>(null)
const rail = ref<HTMLElement | null>(null)
const dragging = ref(false)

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
      <ShelfLibraryStage ref="stage" class="books" @choose="active = $event" />
      <RouterLink class="leave" to="/">返回首頁</RouterLink>
    </div>
    <nav class="catalogue" aria-label="書架書名">
      <div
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
              <path :d="sigils[book.id]" />
            </svg>
            {{ book.volume }}
          </span>
          <strong>{{ book.title }}</strong>
        </button>
      </div>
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
</style>
