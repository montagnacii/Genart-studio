<script setup lang="ts">
import { computed } from 'vue'
import { useArchive } from '@/composables/useArchive'
import { archiveCopy } from '@/data/archive'

const archive = useArchive()
const kind = computed(() => archive.overlay.value)
</script>

<template>
  <div
    v-if="kind === 'about' || kind === 'contact' || kind === 'explore'"
    class="scrim"
    @click.self="archive.closeOverlay()"
  >
    <article class="plaque" role="dialog" aria-modal="true" :aria-labelledby="`plaque-title-${kind}`">
      <svg class="vine-frame" viewBox="0 0 640 300" preserveAspectRatio="none" aria-hidden="true">
        <path class="vine-stem vine-stem-left" pathLength="1" d="M42 274 C18 251 42 226 27 198 C12 171 39 143 27 113 C15 84 35 58 60 40 C91 18 122 35 161 28 C207 20 252 30 306 20" />
        <path class="vine-stem vine-stem-right" pathLength="1" d="M598 274 C622 251 598 226 613 198 C628 171 601 143 613 113 C625 84 605 58 580 40 C549 18 518 35 479 28 C433 20 388 30 334 20" />
        <g class="vine-leaves">
          <path d="M25 230 C4 221 5 204 25 208 C38 210 38 223 25 230Z" />
          <path d="M29 184 C49 174 49 158 29 164 C17 168 17 178 29 184Z" />
          <path d="M23 135 C2 126 5 110 24 116 C37 120 36 130 23 135Z" />
          <path d="M34 82 C53 71 49 56 31 65 C20 70 22 78 34 82Z" />
          <path d="M77 27 C72 7 87 1 91 20 C93 32 84 36 77 27Z" />
          <path d="M147 31 C153 10 169 9 164 29 C161 41 152 42 147 31Z" />
          <path d="M615 230 C636 221 635 204 615 208 C602 210 602 223 615 230Z" />
          <path d="M611 184 C591 174 591 158 611 164 C623 168 623 178 611 184Z" />
          <path d="M617 135 C638 126 635 110 616 116 C603 120 604 130 617 135Z" />
          <path d="M606 82 C587 71 591 56 609 65 C620 70 618 78 606 82Z" />
          <path d="M563 27 C568 7 553 1 549 20 C547 32 556 36 563 27Z" />
          <path d="M493 31 C487 10 471 9 476 29 C479 41 488 42 493 31Z" />
        </g>
      </svg>
      <div class="plaque-content">
      <button class="plaque-close" type="button" aria-label="闔上視窗" title="闔上" @click="archive.closeOverlay()">
        <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4 4 8 8M12 4l-8 8" /></svg>
      </button>
      <template v-if="kind === 'about'">
        <p class="kicker">About 關於</p>
        <h2 :id="`plaque-title-${kind}`">溫室圖書館扉頁</h2>
        <p>{{ archiveCopy.about }}</p>
        <p>書頁收藏故事，枝葉沿著邊框慢慢生長。</p>
      </template>
      <template v-else-if="kind === 'contact'">
        <p class="kicker">Contact 聯絡</p>
        <h2 :id="`plaque-title-${kind}`">黃銅銘牌</h2>
        <p>
          <a :href="archiveCopy.contactGithub" target="_blank" rel="noopener">GitHub：montagnacii/Genart-studio</a>
        </p>
        <p>
          <a :href="`mailto:${archiveCopy.contactEmail}`">Email：{{ archiveCopy.contactEmail }}</a>
        </p>
      </template>
      <template v-else>
        <p class="kicker">Explore 探索</p>
        <h2 :id="`plaque-title-${kind}`">外部索引</h2>
        <p>{{ archiveCopy.explore }}</p>
      </template>
      </div>
    </article>
  </div>
</template>

<style scoped>
.scrim {
  position: absolute;
  inset: 0;
  z-index: 47;
  display: grid;
  place-items: center;
  padding: 5.5rem 1.5rem 1.5rem;
  background: rgba(11, 22, 16, 0.52);
  backdrop-filter: blur(2px);
}

.plaque {
  position: relative;
  isolation: isolate;
  width: min(34rem, 100%);
  padding: 1px;
  border: 1px solid rgba(45, 90, 67, 0.72);
  border-radius: 38px 56px 42px 60px / 42px 34px 48px 38px;
  background: linear-gradient(145deg, #e7d7b3, #b7c2a6 48%, #d7bd82);
  color: var(--ink-dark);
  box-shadow: 0 22px 64px rgba(3, 13, 8, 0.48), 0 0 0 5px rgba(17, 43, 29, 0.28);
  animation: plaque-arrive 420ms var(--ease-organic, cubic-bezier(0.22, 1, 0.36, 1)) both;
}

.plaque::before {
  position: absolute;
  z-index: -1;
  inset: 6px;
  border: 1px solid rgba(45, 90, 67, 0.25);
  border-radius: 32px 49px 37px 52px / 36px 29px 41px 32px;
  content: '';
  pointer-events: none;
}

.plaque-content {
  position: relative;
  min-height: 12rem;
  padding: 1.7rem 1.8rem 1.5rem;
  border-radius: 36px 53px 39px 57px / 39px 32px 45px 35px;
  background: radial-gradient(ellipse at 12% 0%, rgba(255,255,255,.68), transparent 48%), linear-gradient(135deg, #f4eddb, #e5dcc5 72%, #eee4ce);
}

.vine-frame {
  position: absolute;
  z-index: 2;
  inset: -13px;
  width: calc(100% + 26px);
  height: calc(100% + 26px);
  overflow: visible;
  pointer-events: none;
}

.vine-stem {
  fill: none;
  stroke: var(--botanical-emerald);
  stroke-width: 2.2;
  stroke-linecap: round;
  stroke-dasharray: 1;
  stroke-dashoffset: 1;
  animation: vine-grow 1.25s 120ms var(--ease-organic, cubic-bezier(0.22, 1, 0.36, 1)) forwards;
}

.vine-stem-right { animation-delay: 240ms; }

.vine-leaves {
  fill: var(--botanical-emerald);
  opacity: 0;
  transform-box: fill-box;
  transform-origin: center;
  animation: leaves-arrive 360ms 1s ease-out forwards, leaves-breathe 5s 1.5s ease-in-out infinite alternate;
}

.plaque h2 {
  font-family: 'Cormorant Garamond', 'Noto Serif TC', serif;
  margin: 0.3rem 4.5rem 0.8rem 0;
  color: #193b2a;
  font-size: clamp(1.6rem, 4vw, 2rem);
  letter-spacing: 0.025em;
}

.plaque p { color: #35473b; line-height: 1.75; }

.plaque .kicker {
  margin: 0;
  color: #53705a;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  font-size: 0.75rem;
}

.plaque-close {
  position: absolute;
  top: 1.25rem;
  right: 1.25rem;
  z-index: 3;
  display: grid;
  width: 2.5rem;
  height: 2.5rem;
  place-items: center;
  padding: 0;
  border: 1px solid rgba(45, 90, 67, 0.55);
  border-radius: 50%;
  background: rgba(243, 239, 230, 0.72);
  color: #193b2a;
  cursor: pointer;
}

.plaque-close svg { width: 1rem; height: 1rem; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; }
.plaque-close:hover { background: #d8e0cf; transform: rotate(90deg); }
.plaque-close:focus-visible { outline: 2px solid var(--botanical-emerald); outline-offset: 3px; }

@keyframes vine-grow { to { stroke-dashoffset: 0; } }
@keyframes leaves-arrive { to { opacity: 1; } }
@keyframes leaves-breathe { from { transform: rotate(-1.2deg); } to { transform: rotate(1.2deg); } }
@keyframes plaque-arrive { from { opacity: 0; transform: translateY(10px) scale(.985); } to { opacity: 1; transform: translateY(0) scale(1); } }

@media (max-width: 520px) {
  .scrim { padding: 5rem 1.1rem 1.1rem; }
  .plaque-content { padding: 1.45rem 1.2rem 1.2rem; }
  .plaque h2 { margin-right: 3.9rem; }
  .plaque-close { top: 0.95rem; right: 0.95rem; }
}

@media (prefers-reduced-motion: reduce) {
  .plaque, .vine-stem, .vine-leaves { animation: none; }
  .vine-stem { stroke-dashoffset: 0; }
  .vine-leaves { opacity: 1; }
}
</style>
