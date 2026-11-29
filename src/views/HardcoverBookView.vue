<script setup lang="ts">
import HardcoverBookStage from '@/components/book3d/HardcoverBookStage.vue'
</script>

<template>
  <section class="lab">
    <header class="plaque">
      <p class="kicker">Lab · independent scene</p>
      <h1>立體精裝</h1>
      <p>Three.js 單書測試。未改動 360° 全景。</p>
      <RouterLink to="/">回圖書館</RouterLink>
    </header>
    <HardcoverBookStage />
  </section>
</template>

<style scoped>
.lab {
  position: relative;
  width: 100%;
  height: calc(100svh - 4.25rem);
  overflow: hidden;
  background: #16110d;
}

.plaque {
  position: absolute;
  top: 1.1rem;
  left: 1.2rem;
  z-index: 2;
  max-width: 16rem;
  color: var(--paper-cream, #f3efe6);
  pointer-events: none;
}

.kicker {
  margin: 0;
  color: var(--sunlight-gold, #e5b96b);
  font-size: 0.72rem;
  letter-spacing: 0.2em;
  text-transform: uppercase;
}

h1 {
  margin: 0.2rem 0 0.35rem;
  font-family: 'Cormorant Garamond', 'Noto Serif TC', serif;
  font-size: 1.8rem;
  font-weight: 600;
  letter-spacing: 0.18em;
}

.plaque p,
.plaque a {
  margin: 0;
  color: var(--paper-aged, #e6dfd1);
  font-family: 'Noto Serif TC', serif;
  font-size: 0.82rem;
  line-height: 1.5;
}

.plaque a {
  pointer-events: auto;
  display: inline-block;
  margin-top: 0.55rem;
  letter-spacing: 0.12em;
  border-bottom: 1px solid rgba(229, 185, 107, 0.45);
}
</style>
