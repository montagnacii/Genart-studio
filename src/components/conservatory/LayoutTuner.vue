<script setup lang="ts">
import { useConservatoryLayout, type LayoutPercents } from '@/composables/useConservatoryLayout'

const { layout, setField, reset, tunerOpen, toggleTuner, isDev } = useConservatoryLayout()

const fields: { key: keyof LayoutPercents; label: string }[] = [
  { key: 'shelfTop', label: '書架 top' },
  { key: 'shelfLeft', label: '書架 left' },
  { key: 'shelfWidth', label: '書架 width' },
  { key: 'shelfHeight', label: '書架 height' },
  { key: 'deskTop', label: '書桌 top' },
  { key: 'deskLeft', label: '書桌 left' },
  { key: 'deskWidth', label: '書桌 width' },
  { key: 'deskHeight', label: '書桌 height' },
]
</script>

<template>
  <div v-if="isDev" class="tuner">
    <button type="button" @click="toggleTuner">{{ tunerOpen.value ? '關閉座標' : '座標微調' }}</button>
    <form v-if="tunerOpen.value" class="panel" @submit.prevent>
      <p>開發模式：百分比對準真實底圖。會寫入 localStorage。</p>
      <label v-for="field in fields" :key="field.key">
        <span>{{ field.label }} {{ layout[field.key] }}%</span>
        <input
          :value="layout[field.key]"
          type="range"
          min="0"
          max="100"
          @input="setField(field.key, Number(($event.target as HTMLInputElement).value))"
        >
      </label>
      <button type="button" @click="reset">重設預設值</button>
    </form>
  </div>
</template>

<style scoped>
.tuner {
  position: absolute;
  right: 1rem;
  bottom: 1rem;
  z-index: 40;
  font-family: Inter, sans-serif;
  font-size: 0.75rem;
}

.tuner > button,
.panel button {
  padding: 0.35rem 0.6rem;
  border: 1px solid var(--sunlight-gold);
  background: var(--glass-tint);
  color: var(--ink-dark);
  cursor: pointer;
}

.panel {
  display: grid;
  gap: 0.4rem;
  width: 16rem;
  margin-top: 0.4rem;
  padding: 0.7rem;
  background: var(--paper-cream);
  color: var(--ink-dark);
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.2);
}

label {
  display: grid;
  gap: 0.15rem;
}

p {
  color: var(--ink-muted);
}
</style>
