<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { PageFlip } from 'page-flip'
import { useArchive } from '@/composables/useArchive'

const archive = useArchive()
const mountPoint = ref<HTMLElement | null>(null)
const source = ref<HTMLElement | null>(null)
const folio = ref('Cover')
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
    startZIndex: 4,
    mobileScrollSupport: false,
    useMouseEvents: true,
    showPageCorners: true,
    disableFlipByClick: false,
  })

  flipper.loadFromHTML(pages)
  flipper.on('flip', (event) => {
    const index = typeof event.data === 'number' ? event.data : Number(event.data)
    folio.value = folioLabel(index, flipper?.getPageCount() ?? 12)
  })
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

      <article class="folio-page folio-paper">
        <div class="inner">
          <div class="bookplate">
            <p class="latin">Ex libris</p>
            <p class="owner">溫室圖書館</p>
            <p class="owner-en">The Overgrown Library</p>
            <p class="shelfmark">Shelf · Seasonal · 典藏</p>
          </div>
          <p class="folio-num">i</p>
        </div>
      </article>

      <article class="folio-page folio-paper">
        <div class="inner title-page">
          <p class="running">THE GREENHOUSE ALMANAC</p>
          <h2>依節氣裝訂的短篇</h2>
          <p class="subtitle">A short volume stitched to the year of the glasshouse.</p>
          <div class="ornament" aria-hidden="true"></div>
          <p class="imprint">
            溫室印坊<br>
            Greenhouse Press
          </p>
          <p class="folio-num">iii</p>
        </div>
      </article>

      <article class="folio-page folio-paper">
        <div class="inner">
          <p class="running">CONTENTS · 目錄</p>
          <ol class="contents">
            <li><span>前言 Preface</span><span>v</span></li>
            <li><span>春分 Equinox</span><span>1</span></li>
            <li><span>夏至 Solstice</span><span>3</span></li>
            <li><span>秋分 Harvest</span><span>5</span></li>
            <li><span>冬藏 Dormancy</span><span>7</span></li>
            <li><span>刊記 Colophon</span><span>9</span></li>
          </ol>
          <p class="note">銅版圖尚未鐫入。本冊先以線框留空。</p>
          <p class="folio-num">iv</p>
        </div>
      </article>

      <article class="folio-page folio-paper">
        <div class="inner">
          <p class="running">PREFACE · 前言</p>
          <p class="drop">
            This pamphlet is not a catalogue. It gathers seasons as they fall on the oak tables:
            dust, pollen, and the hour when the rose window turns the aisles gold.
          </p>
          <p>
            館廳不以螢光翻頁。紙有厚度，字有油墨，圖版尚在雕刻師案上。以下各葉先以排版立定，待圖至而補。
          </p>
          <p class="folio-num">v</p>
        </div>
      </article>

      <article class="folio-page folio-paper">
        <div class="inner">
          <p class="running">PLATE I · 春分</p>
          <figure class="plate">
            <div class="plate-frame">
              <span class="plate-mark">PLATE I</span>
              <span class="plate-caption">Equinox fern · 待鐫銅版</span>
            </div>
          </figure>
          <p class="folio-num">1</p>
        </div>
      </article>

      <article class="folio-page folio-paper">
        <div class="inner">
          <p class="running">EQUINOX · 春分</p>
          <p>
            The first heat is not heat. It is a thinning of the glass, a smell of wet oak, and the
            ferns leaning toward a door that has not yet opened.
          </p>
          <p>
            春分那週，書架最上層仍是冬天留下的冷。管理員只在頁邊寫一句：光回來了，先別急著開窗。
          </p>
          <p class="folio-num">2</p>
        </div>
      </article>

      <article class="folio-page folio-paper">
        <div class="inner">
          <p class="running">PLATE II · 夏至</p>
          <figure class="plate">
            <div class="plate-frame">
              <span class="plate-mark">PLATE II</span>
              <span class="plate-caption">Solstice dust · 待鐫銅版</span>
            </div>
          </figure>
          <p class="folio-num">3</p>
        </div>
      </article>

      <article class="folio-page folio-paper">
        <div class="inner">
          <p class="running">SOLSTICE · 夏至</p>
          <p>
            At noon the roof becomes a second sun. Motes hang so still they might be printed. One
            reads slowly, because the paper itself is warm.
          </p>
          <p>
            夏至不延長工作。館規寫著：過熱則闔書。藤蔓在鐵梁上休息，像它們也懂油墨會化。
          </p>
          <p class="folio-num">4</p>
        </div>
      </article>

      <article class="folio-page folio-paper">
        <div class="inner">
          <p class="running">PLATE III · 秋分</p>
          <figure class="plate">
            <div class="plate-frame">
              <span class="plate-mark">PLATE III</span>
              <span class="plate-caption">Harvest aisle · 待鐫銅版</span>
            </div>
          </figure>
          <p class="folio-num">5</p>
        </div>
      </article>

      <article class="folio-page folio-paper">
        <div class="inner">
          <p class="running">HARVEST · 秋分</p>
          <p>
            Leaves come in on the coats of visitors. They are pressed between unused sheets and
            labelled with the hour, not the name of the tree.
          </p>
          <p>
            秋分的典藏最短：三頁正文、一頁空框。空框留給尚未畫完的走廊。
          </p>
          <p class="folio-num">6</p>
        </div>
      </article>

      <article class="folio-page folio-paper">
        <div class="inner">
          <p class="running">DORMANCY · 冬藏</p>
          <figure class="plate plate-small">
            <div class="plate-frame">
              <span class="plate-mark">PLATE IV</span>
              <span class="plate-caption">Night glass · 待鐫銅版</span>
            </div>
          </figure>
          <p>
            Winter is the season of hard covers. The hall keeps its brown, the paper keeps its cream,
            and nothing in the book is asked to glow.
          </p>
          <p class="folio-num">7</p>
        </div>
      </article>

      <article class="folio-page folio-paper">
        <div class="inner colophon">
          <p class="running">COLOPHON · 刊記</p>
          <p>本冊以襯線活字試排。封面作深棕皮革，內文作老化米色。插圖從缺，故留線框。</p>
          <p>
            Set in Cormorant Garamond and Noto Serif TC. No lantern, no rune, no progress bar.
            The volume closes as a book closes.
          </p>
          <p class="fin">FINIS</p>
          <p class="folio-num">9</p>
        </div>
      </article>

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

<style>
.printed-book .folio-page {
  box-sizing: border-box;
  overflow: hidden;
  color: #1c1712;
  font-family: 'Cormorant Garamond', 'Noto Serif TC', 'Times New Roman', serif;
}

.printed-book .folio-paper h1,
.printed-book .folio-paper h2,
.printed-book .folio-paper h3,
.printed-book .folio-paper p,
.printed-book .folio-paper li,
.printed-book .folio-paper span {
  color: #1c1712;
}

.printed-book .folio-cover {
  background:
    radial-gradient(ellipse at 28% 18%, rgba(229, 185, 107, 0.16), transparent 42%),
    repeating-linear-gradient(
      90deg,
      rgba(0, 0, 0, 0.05) 0 1px,
      transparent 1px 3px
    ),
    linear-gradient(145deg, #5a3b2e 0%, #3a241c 46%, #241610 100%);
  color: #e5b96b;
}

.printed-book .cover-panel {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  height: 100%;
  padding: 12% 10%;
  border: 1px solid rgba(229, 185, 107, 0.28);
  margin: 7%;
  text-align: center;
}

.printed-book .cover-rule,
.printed-book .cover-place {
  margin: 0;
  font-size: 0.72rem;
  letter-spacing: 0.28em;
  text-transform: uppercase;
}

.printed-book .folio-cover h1 {
  margin: 1.2rem 0 0.4rem;
  font-size: clamp(2.4rem, 6vw, 3.6rem);
  font-weight: 600;
  letter-spacing: 0.42em;
}

.printed-book .cover-en {
  margin: 0;
  font-style: italic;
  letter-spacing: 0.04em;
}

.printed-book .cover-device {
  width: 4.2rem;
  height: 4.2rem;
  margin: 1.6rem 0;
  border: 1px solid rgba(229, 185, 107, 0.55);
  transform: rotate(45deg);
}

.printed-book .cover-device.faint {
  opacity: 0.45;
}

.printed-book .folio-paper {
  background:
    linear-gradient(90deg, rgba(90, 70, 48, 0.14), transparent 18px),
    linear-gradient(180deg, #efe6d4, #e7dcc6);
}

.printed-book .folio-page.--right.folio-paper {
  background:
    linear-gradient(270deg, rgba(90, 70, 48, 0.14), transparent 18px),
    linear-gradient(180deg, #efe6d4, #e7dcc6);
}

.printed-book .inner {
  position: relative;
  display: flex;
  flex-direction: column;
  height: 100%;
  padding: 9% 10% 11%;
  box-sizing: border-box;
}

.printed-book .inner::before {
  content: '';
  position: absolute;
  inset: 5.5% 6%;
  border: 1px solid rgba(58, 42, 34, 0.35);
  pointer-events: none;
}

.printed-book .inner::after {
  content: '';
  position: absolute;
  inset: 6.3% 6.8%;
  border: 1px solid rgba(58, 42, 34, 0.18);
  pointer-events: none;
}

.printed-book .running {
  margin: 0 0 1rem;
  color: #6a5a48 !important;
  font-size: 0.68rem;
  letter-spacing: 0.22em;
  text-align: center;
}

.printed-book .inner p {
  margin: 0 0 0.85rem;
  font-size: 0.98rem;
  line-height: 1.65;
}

.printed-book .drop::first-letter {
  float: left;
  padding-right: 0.12em;
  font-size: 2.6rem;
  line-height: 0.85;
}

.printed-book .folio-num {
  position: absolute;
  right: 10%;
  bottom: 6.5%;
  margin: 0;
  color: #6a5a48 !important;
  font-size: 0.78rem;
  letter-spacing: 0.12em;
}

.printed-book .folio-page.--left .folio-num {
  right: auto;
  left: 10%;
}

.printed-book .title-page {
  align-items: center;
  text-align: center;
}

.printed-book .title-page h2 {
  margin: 0.4rem 0;
  font-size: 1.7rem;
  font-weight: 600;
  letter-spacing: 0.18em;
}

.printed-book .subtitle,
.printed-book .imprint,
.printed-book .note {
  color: #5c4e3e !important;
  font-style: italic;
}

.printed-book .ornament {
  width: 3.4rem;
  height: 0;
  margin: 1.2rem 0;
  border-top: 1px solid #3a2a22;
}

.printed-book .bookplate {
  margin: auto;
  padding: 1.4rem 1.1rem;
  border: 1px solid rgba(58, 42, 34, 0.45);
  text-align: center;
}

.printed-book .latin {
  margin: 0;
  letter-spacing: 0.28em;
  text-transform: uppercase;
  font-size: 0.72rem;
}

.printed-book .owner {
  margin: 0.6rem 0 0.2rem;
  font-size: 1.35rem;
  letter-spacing: 0.2em;
}

.printed-book .contents {
  margin: 0;
  padding: 0;
  list-style: none;
}

.printed-book .contents li {
  display: flex;
  justify-content: space-between;
  gap: 0.8rem;
  margin: 0.55rem 0;
  border-bottom: 1px dotted rgba(58, 42, 34, 0.35);
}

.printed-book .plate {
  flex: 1;
  display: grid;
  margin: 0 0 0.4rem;
  min-height: 0;
}

.printed-book .plate-small {
  flex: 0 0 42%;
}

.printed-book .plate-frame {
  display: grid;
  place-items: center;
  height: 100%;
  border: 1px solid #3a2a22;
  background:
    linear-gradient(#3a2a22, #3a2a22) 12px 12px / calc(100% - 24px) 1px no-repeat,
    linear-gradient(#3a2a22, #3a2a22) 12px calc(100% - 12px) / calc(100% - 24px) 1px no-repeat,
    linear-gradient(#3a2a22, #3a2a22) 12px 12px / 1px calc(100% - 24px) no-repeat,
    linear-gradient(#3a2a22, #3a2a22) calc(100% - 12px) 12px / 1px calc(100% - 24px) no-repeat;
  text-align: center;
}

.printed-book .plate-mark {
  display: block;
  letter-spacing: 0.28em;
  font-size: 0.78rem;
}

.printed-book .plate-caption {
  display: block;
  margin-top: 0.4rem;
  color: #6a5a48;
  font-style: italic;
  font-size: 0.82rem;
}

.printed-book .fin {
  margin-top: auto;
  text-align: center;
  letter-spacing: 0.4em;
}

.printed-book .folio-back .cover-panel {
  justify-content: flex-end;
}
</style>
