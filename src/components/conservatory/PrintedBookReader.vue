<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { PageFlip } from 'page-flip'
import { useArchive } from '@/composables/useArchive'
import FolioPageSource from './FolioPageSource.vue'
import '@/assets/folioPrint.css'

const archive = useArchive()
const mountPoint = ref<HTMLElement | null>(null)
const source = ref<HTMLElement | null>(null)
const INNER_START_PAGE = 1
const folio = ref('')
const bound = ref(false)
let flipper: PageFlip | null = null

function folioLabel(index: number, count: number) {
  if (index <= 0) {
    return 'Cover'
  }
  if (index >= count - 1) {
    return 'Back'
  }
  return `${index} / ${count - 2}`
}

function bindFlipper() {
  const host = mountPoint.value
  const pagesRoot = source.value
  if (!host || !pagesRoot) {
    return
  }

  const book = document.createElement('div')
  book.className = 'printed-book'
  const pages = [...pagesRoot.children].map((node) => node.cloneNode(true) as HTMLElement)
  pages.forEach((page) => book.appendChild(page))
  host.appendChild(book)

  flipper = new PageFlip(book, {
    width: 430,
    height: 620,
    size: 'stretch',
    minWidth: 260,
    maxWidth: 500,
    minHeight: 380,
    maxHeight: 760,
    drawShadow: true,
    maxShadowOpacity: 0.55,
    flippingTime: 860,
    showCover: true,
    usePortrait: true,
    autoSize: true,
    startPage: INNER_START_PAGE,
    startZIndex: 4,
    mobileScrollSupport: false,
    useMouseEvents: true,
    showPageCorners: true,
    disableFlipByClick: false,
  })

  flipper.loadFromHTML(pages)
  const jumpTo = flipper as PageFlip & { turnToPage?: (page: number) => void }
  jumpTo.turnToPage?.(INNER_START_PAGE)
  folio.value = folioLabel(INNER_START_PAGE, flipper.getPageCount())
  flipper.on('flip', (event) => {
    const index = typeof event.data === 'number' ? event.data : Number(event.data)
    folio.value = folioLabel(index, flipper?.getPageCount() ?? 12)
  })
  bound.value = true
}

function onKey(event: KeyboardEvent) {
  const target = event.target
  if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) {
    return
  }
  if (event.key === 'Escape') {
    archive.closeOverlay()
    return
  }
  if (event.key === 'ArrowRight') {
    flipper?.flipNext('top')
    return
  }
  if (event.key === 'ArrowLeft') {
    flipper?.flipPrev('top')
  }
}

onMounted(async () => {
  await nextTick()
  bindFlipper()
  window.addEventListener('keydown', onKey)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey)
  try {
    flipper?.destroy()
  } catch {
    flipper = null
  }
  flipper = null
})
</script>

<template>
  <div
    class="scrim"
    :class="{ bound }"
    role="dialog"
    aria-modal="true"
    aria-label="典藏精裝書"
    @click.self="archive.closeOverlay()"
  >
    <div class="stage">
      <div ref="mountPoint" class="mount"></div>
      <p class="hint">
        <span>{{ folio }}</span>
        <span>拖頁角翻閱 · Esc 闔上</span>
      </p>
      <button class="shut" type="button" @click="archive.closeOverlay()">闔上</button>
    </div>

    <div ref="source" class="source" hidden aria-hidden="true">
      <article class="folio-page folio-cover" data-density="hard">
        <div class="cover-panel">
          <p class="cover-rule">Greenhouse Press · MMXXVI</p>
          <h1>典藏</h1>
          <p class="cover-en">An Almanac of the Overgrown Library</p>
          <div class="cover-device" aria-hidden="true"></div>
          <p class="cover-place">Printed among glass, oak, and fern</p>
        </div>
      </article>
      <FolioPageSource />

      <article class="folio-page folio-cover folio-back" data-density="hard">
        <div class="cover-panel">
          <div class="cover-device faint" aria-hidden="true"></div>
          <p class="cover-place">Greenhouse Press</p>
        </div>
      </article>
    </div>
  </div>
</template>

<style scoped>
.scrim {
  position: absolute;
  inset: 0;
  z-index: 48;
  display: grid;
  place-items: center;
  padding: 5.2rem 1rem 1.2rem;
  background:
    radial-gradient(ellipse at 50% 42%, rgba(58, 42, 34, 0.28), transparent 42%),
    rgba(15, 23, 19, 0.62);
  opacity: 0;
  pointer-events: none;
}

.scrim.bound {
  opacity: 1;
  pointer-events: auto;
}

.stage {
  position: relative;
  width: min(1040px, 96vw);
  max-height: calc(100svh - 6.4rem);
}

.mount {
  width: 100%;
  filter: drop-shadow(0 28px 48px rgba(0, 0, 0, 0.55));
}

.hint {
  display: flex;
  justify-content: center;
  gap: 1.4rem;
  margin: 0.85rem 0 0;
  color: var(--paper-aged);
  font-family: 'Cormorant Garamond', 'Noto Serif TC', serif;
  font-size: 0.92rem;
  letter-spacing: 0.08em;
  pointer-events: none;
}

.shut {
  position: absolute;
  top: -0.2rem;
  right: 0.1rem;
  padding: 0.28rem 0.7rem;
  border: 1px solid rgba(229, 185, 107, 0.45);
  background: rgba(42, 28, 22, 0.72);
  color: var(--sunlight-gold);
  font-family: 'Cormorant Garamond', 'Noto Serif TC', serif;
  letter-spacing: 0.18em;
  cursor: pointer;
}

.source {
  display: none;
}
</style>
