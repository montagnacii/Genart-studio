<script setup lang="ts">
import { useSceneHotspots } from '@/composables/useSceneHotspots'

const { hovered, caption } = useSceneHotspots()
</script>

<template>
  <p
    v-if="hovered && caption.visible"
    class="caption"
    :style="{ left: `${caption.x}px`, top: `${caption.y}px` }"
  >
    <span class="en">{{ hovered.titleEn }}</span>
    <span class="zh">{{ hovered.titleZh }}</span>
  </p>
</template>

<style scoped>
.caption {
  position: absolute;
  z-index: 6;
  margin: 0;
  padding: 0.35rem 0.7rem 0.42rem;
  border: 1px solid rgba(229, 185, 107, 0.45);
  background: linear-gradient(180deg, rgba(30, 36, 32, 0.45), rgba(15, 23, 19, 0.72));
  color: var(--paper-cream);
  pointer-events: none;
  transform: translate(-50%, calc(-100% - 0.85rem));
  box-shadow: 0 10px 28px rgba(15, 23, 19, 0.35);
}

.en {
  display: block;
  font-family: 'Cormorant Garamond', 'Noto Serif TC', serif;
  font-size: 0.92rem;
  font-weight: 600;
  letter-spacing: 0.04em;
}

.zh {
  display: block;
  color: var(--sunlight-gold);
  font-family: 'Noto Serif TC', serif;
  font-size: 0.68rem;
}
</style>
