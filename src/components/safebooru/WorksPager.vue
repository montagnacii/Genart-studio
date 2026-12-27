<script setup lang="ts">
import { ref, watch } from 'vue'

const props = withDefaults(defineProps<{
  currentPage: number
  totalPages: number
  totalElements: number
  unit?: string
  tone?: 'ink' | 'archive'
}>(), {
  unit: 'images',
  tone: 'archive',
})

const emit = defineEmits<{
  prev: []
  next: []
  go: [page: number]
}>()

const draft = ref(String(props.currentPage))

watch(() => props.currentPage, (page) => {
  draft.value = String(page)
})

function submit() {
  const page = Number(draft.value)
  if (!Number.isInteger(page)) {
    return
  }
  emit('go', page)
}
</script>

<template>
  <form class="pager" :class="tone" @submit.prevent="submit">
    <button class="button button-secondary" type="button" :disabled="currentPage <= 1" @click="emit('prev')">
      ← Prev
    </button>
    <p>Page {{ currentPage }} of {{ totalPages }} · {{ totalElements }} {{ unit }}</p>
    <button
      class="button button-secondary"
      type="button"
      :disabled="totalPages === 0 || currentPage >= totalPages"
      @click="emit('next')"
    >
      Next →
    </button>
    <label>
      <span class="sr-only">頁碼</span>
      <input v-model="draft" type="number" min="1" :max="Math.max(totalPages, 1)" inputmode="numeric">
    </label>
    <button class="button" type="submit">Go</button>
  </form>
</template>

<style scoped>
.pager {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.65rem;
  margin: 1rem 0;
}

.pager p {
  margin: 0;
  color: var(--color-heading);
  font-variant-numeric: tabular-nums;
}

.pager input {
  width: 4.5rem;
  padding: 0.4rem 0.5rem;
  border: 1px solid var(--color-border);
  background: var(--color-background);
  color: var(--color-heading);
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
}

.pager.ink {
  width: max-content;
  max-width: 100%;
  gap: 8px;
  margin: 12px 0;
}

.pager.ink p {
  color: var(--ink-dark);
  font-size: 14px;
  font-weight: 560;
}

.pager.ink .button {
  min-height: 36px;
  border: 0;
  border-radius: 999px;
  background: var(--sunlight-gold);
  color: var(--ink-dark);
  padding: 0 14px;
  font-size: 13px;
}

.pager.ink .button:hover {
  background: #d6a45c;
  border-color: transparent;
}

.pager.ink .button-secondary {
  background: var(--paper-aged);
  color: var(--ink-dark);
}

.pager.ink .button-secondary:hover {
  background: #ddd4c4;
}

.pager.ink .button:disabled {
  background: var(--paper-aged);
  color: var(--ink-muted);
  cursor: default;
}

.pager.ink input {
  height: 36px;
  border: 0;
  border-radius: 999px;
  background: var(--paper-aged);
  color: var(--ink-dark);
  text-align: center;
}

@media (max-width: 767px) {
  .pager .button,
  .pager input,
  .pager.ink .button,
  .pager.ink input {
    min-height: 44px;
    height: 44px;
  }
}
</style>
