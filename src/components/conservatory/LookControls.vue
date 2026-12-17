<script setup lang="ts">
import { computed } from 'vue'
import { useEquirectLook } from '@/composables/useEquirectLook'
import { useHallLight } from '@/composables/useHallLight'

const { look, resetView, toggleAutoRotate } = useEquirectLook()
const hall = useHallLight()

const sky = computed(() => {
  const t = ((hall.time % 1) + 1) % 1
  const theta = (t - 0.5) * Math.PI * 2
  const radius = 4.8
  const day = t >= 0.25 && t < 0.75
  let color = '#d7e6f8'
  if (day && t < 0.34) color = '#f0a56a'
  else if (day && t >= 0.66) color = '#e07a3d'
  else if (day) color = '#e5b96b'
  return {
    x: (12 + Math.sin(theta) * radius).toFixed(2),
    y: (12 - Math.cos(theta) * radius).toFixed(2),
    day,
    color,
  }
})

function onTime(event: Event) {
  const input = event.target
  if (!(input instanceof HTMLInputElement)) {
    return
  }
  hall.setTime(Number(input.value) / 1000)
}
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
    <label class="time">
      <span>{{ hall.clock }}</span>
      <input
        type="range"
        min="0"
        max="1000"
        step="1"
        :value="Math.round(hall.time * 1000)"
        aria-label="館廳時刻"
        @input="onTime"
      />
      <button
        type="button"
        class="play"
        :class="{ running: hall.playing }"
        :disabled="hall.reducedMotion"
        :aria-label="hall.playing ? '停止一日' : '播放一日'"
        :title="hall.playing ? '停止一日' : '播放一日'"
        @click="hall.togglePlay"
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <defs>
            <mask id="hall-moon" maskContentUnits="userSpaceOnUse">
              <circle r="3.15" fill="white" />
              <circle cx="1.7" cy="-0.55" r="2.45" fill="black" />
            </mask>
          </defs>
          <circle class="dial" cx="12" cy="12" r="9" />
          <path class="horizon" d="M3.2 12h17.6" />
          <g class="body" :transform="`translate(${sky.x} ${sky.y})`" :style="{ color: sky.color }">
            <template v-if="sky.day">
              <circle r="2.45" />
              <g class="rays">
                <path d="M0-4.15v1.35M0 2.8v1.35M-4.15 0h1.35M2.8 0h1.35M-2.9-2.9l.95.95M2-2l.95-.95M-2 2l-.95.95M2.9 2.9l-.95-.95" />
              </g>
            </template>
            <circle v-else r="3.15" mask="url(#hall-moon)" />
          </g>
        </svg>
      </button>
    </label>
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

.time {
  pointer-events: auto;
  display: flex;
  align-items: center;
  gap: 0.45rem;
  min-height: 2.4rem;
  padding: 0.2rem 0.7rem;
  border: 1px solid rgba(229, 185, 107, 0.45);
  background: linear-gradient(180deg, rgba(30, 36, 32, 0.35), rgba(15, 23, 19, 0.55));
  color: var(--sunlight-gold);
  font-family: 'Noto Serif TC', serif;
  font-size: 0.75rem;
}

.time input {
  width: 7.5rem;
  accent-color: var(--sunlight-gold);
}

.play {
  display: grid;
  place-items: center;
  width: 1.85rem;
  height: 1.85rem;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--sunlight-gold);
  cursor: pointer;
}

.play svg {
  display: block;
  width: 1.7rem;
  height: 1.7rem;
  overflow: visible;
}

.dial,
.horizon,
.rays {
  fill: none;
  stroke: currentColor;
  stroke-width: 1.15;
  stroke-linecap: round;
}

.horizon {
  opacity: 0.55;
}

.body {
  fill: currentColor;
  stroke: none;
}

.play.running .rays {
  transform-origin: 0 0;
  animation: day-spin 7s linear infinite;
}

.play:focus-visible {
  outline: 2px solid var(--sunlight-gold);
  outline-offset: 2px;
}

.play:disabled {
  cursor: default;
  opacity: 0.45;
}

@media (max-width: 700px) {
  .look {
    left: 0.8rem;
    max-width: calc(100% - 1.6rem);
  }

  .time input {
    width: 5.5rem;
  }
}

@media (prefers-reduced-motion: reduce) {
  .time input {
    scroll-behavior: auto;
  }

  .play.running .rays {
    animation: none;
  }
}

@keyframes day-spin {
  to { transform: rotate(360deg); }
}
</style>
