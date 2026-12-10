<script setup lang="ts">
import { onMounted, onUnmounted } from 'vue'
import { useArchive } from '@/composables/useArchive'
import { useConservatoryLayout } from '@/composables/useConservatoryLayout'
import { useEquirectLook } from '@/composables/useEquirectLook'
import { useHardcoverSession } from '@/composables/useHardcoverSession'
import { usePanoramaSrc } from '@/composables/usePanoramaSrc'
import AllWorksModal from './AllWorksModal.vue'
import ArtworkDetailModal from './ArtworkDetailModal.vue'
import BookReaderModal from './BookReaderModal.vue'
import HardcoverOverlay from './HardcoverOverlay.vue'
import GlassNavbar from './GlassNavbar.vue'
import HotspotCaption from './HotspotCaption.vue'
import LookControls from './LookControls.vue'
import PanoramaSphere from './PanoramaSphere.vue'
import PlaqueModal from './PlaqueModal.vue'
import PromptIndexModal from './PromptIndexModal.vue'

const archive = useArchive()
const hardcover = useHardcoverSession()
const { cssVars } = useConservatoryLayout()
const { look, resetView, resetLookSession } = useEquirectLook()
const { src: panoramaSrc } = usePanoramaSrc()

function onKey(event: KeyboardEvent) {
  const target = event.target
  if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) {
    return
  }
  if (event.key === 'Home' || event.key === '0') {
    resetView()
  }
}

onMounted(() => {
  document.body.classList.add('is-conservatory')
  window.addEventListener('keydown', onKey)
})

onUnmounted(() => {
  document.body.classList.remove('is-conservatory')
  window.removeEventListener('keydown', onKey)
  hardcover.leaveHardcover()
  resetLookSession()
})
</script>

<template>
  <div
    id="conservatory-world"
    class="world"
    :class="{ still: !archive.ambientMotion.value }"
    :style="cssVars"
  >
    <PanoramaSphere :key="panoramaSrc" :src="panoramaSrc" />
    <HotspotCaption v-if="hardcover.phase.value === 'idle'" />
    <div class="veil" aria-hidden="true">
      <div class="grain"></div>
      <div class="motes"></div>
    </div>

    <p class="arrival" :class="{ gone: look.introDone || !look.ready }">
      <span class="en">The Overgrown Library</span>
      <span class="zh">藤生圖書館</span>
    </p>

    <GlassNavbar />
    <LookControls v-if="hardcover.phase.value === 'idle'" />
    <HardcoverOverlay v-if="hardcover.showsBookStage.value" />
    <BookReaderModal />
    <ArtworkDetailModal />
    <AllWorksModal />
    <PromptIndexModal />
    <PlaqueModal />
    <button class="about-corner" type="button" @click="archive.openOverlay('about')">關於</button>
    <p v-if="archive.toast.value" class="toast">{{ archive.toast.value }}</p>
  </div>
</template>

<style scoped>
.world {
  position: relative;
  width: 100vw;
  height: 100svh;
  overflow: hidden;
  background: var(--bg-void);
  color: var(--paper-cream);
}

.veil {
  position: absolute;
  inset: 0;
  z-index: 2;
  pointer-events: none;
}

.grain,
.motes {
  position: absolute;
  inset: 0;
}

.grain {
  opacity: 0.18;
  mix-blend-mode: multiply;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='140' height='140'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='3'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='.55'/%3E%3C/svg%3E");
}

.motes {
  background:
    radial-gradient(circle at 48% 38%, rgba(229, 185, 107, 0.16), transparent 16%),
    radial-gradient(circle at 62% 44%, rgba(243, 239, 230, 0.08), transparent 12%);
  animation: drift 14s var(--ease-organic) infinite alternate;
}

.still .motes {
  animation: none;
}

.arrival {
  position: absolute;
  top: 22%;
  left: 50%;
  z-index: 8;
  margin: 0;
  transform: translateX(-50%);
  text-align: center;
  pointer-events: none;
  transition: opacity 1.1s var(--ease-organic), filter 1.1s var(--ease-organic);
}

.arrival.gone {
  opacity: 0;
  filter: blur(8px);
}

.arrival .en {
  display: block;
  color: var(--sunlight-gold);
  font-family: 'Cormorant Garamond', 'Noto Serif TC', serif;
  font-size: clamp(1.8rem, 4vw, 3.1rem);
  font-weight: 600;
  letter-spacing: 0.08em;
  text-shadow: 0 8px 28px rgba(15, 23, 19, 0.55);
}

.arrival .zh {
  display: block;
  margin-top: 0.35rem;
  color: var(--paper-cream);
  font-family: 'Noto Serif TC', serif;
  font-size: 0.95rem;
  letter-spacing: 0.42em;
}

.about-corner {
  position: absolute;
  right: 1rem;
  bottom: 1rem;
  z-index: 40;
  padding: 0.35rem 0.6rem;
  border: 1px solid var(--sunlight-gold);
  background: var(--glass-tint);
  color: var(--ink-dark);
  font-family: Inter, sans-serif;
  font-size: 0.75rem;
  cursor: pointer;
}

.toast {
  position: absolute;
  bottom: 4.6rem;
  left: 50%;
  z-index: 60;
  padding: 0.45rem 0.8rem;
  background: var(--ink-dark);
  color: var(--paper-cream);
  transform: translateX(-50%);
}

@keyframes drift {
  from {
    transform: translateY(0);
  }
  to {
    transform: translateY(-18px);
  }
}
</style>
