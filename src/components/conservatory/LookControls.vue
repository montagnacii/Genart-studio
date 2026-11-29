<script setup lang="ts">
import { useEquirectLook } from '@/composables/useEquirectLook'

const { look, resetView, toggleAutoRotate } = useEquirectLook()
</script>

<template>
  <div class="look" role="group" aria-label="視角控制">
    <button type="button" class="brass" @click="resetView">
      <span class="en">Return to the window</span>
      <span class="zh">回到窗前</span>
    </button>
    <button
      type="button"
      class="brass"
      :aria-pressed="look.autoRotate"
      @click="toggleAutoRotate"
    >
      <span class="en">{{ look.autoRotate ? 'Slow orbit on' : 'Slow orbit off' }}</span>
      <span class="zh">{{ look.autoRotate ? '緩轉開' : '緩轉關' }}</span>
    </button>
  </div>
</template>

<style scoped>
.look {
  position: absolute;
  right: auto;
  bottom: 1.35rem;
  left: 5.75rem;
  z-index: 28;
  display: flex;
  flex-wrap: wrap;
  gap: 0.55rem;
  max-width: min(24rem, calc(100% - 2.4rem));
  transform: none;
  pointer-events: none;
}

.brass {
  pointer-events: auto;
  min-height: 2.4rem;
  padding: 0.28rem 0.85rem 0.34rem;
  border: 1px solid rgba(229, 185, 107, 0.45);
  background: linear-gradient(180deg, rgba(30, 36, 32, 0.35), rgba(15, 23, 19, 0.55));
  color: var(--paper-cream);
  text-align: center;
  cursor: pointer;
  box-shadow: 0 0 0 1px rgba(15, 23, 19, 0.35), 0 10px 28px rgba(15, 23, 19, 0.28);
  backdrop-filter: blur(6px);
}

.brass .en {
  display: block;
  font-family: 'Cormorant Garamond', 'Noto Serif TC', serif;
  font-size: 0.78rem;
  font-weight: 600;
  letter-spacing: 0.04em;
}

.brass .zh {
  display: block;
  color: var(--sunlight-gold);
  font-family: 'Noto Serif TC', serif;
  font-size: 0.62rem;
}

.brass[aria-pressed='true'] {
  border-color: var(--sunlight-gold);
  box-shadow: 0 0 18px rgba(229, 185, 107, 0.28);
}

.brass:focus-visible {
  outline: 2px solid var(--sunlight-gold);
  outline-offset: 3px;
}
</style>
