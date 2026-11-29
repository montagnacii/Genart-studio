<script setup lang="ts">
withDefaults(
  defineProps<{
    playing: boolean
    disabled: boolean
    canDownloadPng?: boolean
    canDownloadMp4?: boolean
    exportingMp4?: boolean
  }>(),
  { canDownloadPng: false, canDownloadMp4: false, exportingMp4: false },
)

const emit = defineEmits<{
  pause: []
  play: []
  downloadPng: []
  downloadMp4: []
}>()
</script>

<template>
  <div class="controls">
    <button
      v-if="playing"
      class="button button-secondary"
      type="button"
      :disabled="disabled"
      @click="emit('pause')"
    >
      暫停
    </button>
    <button
      v-else
      class="button"
      type="button"
      :disabled="disabled"
      @click="emit('play')"
    >
      播放
    </button>
    <button
      class="button button-secondary"
      type="button"
      :disabled="disabled || !canDownloadPng"
      @click="emit('downloadPng')"
    >
      下載 PNG
    </button>
    <button
      class="button button-secondary"
      type="button"
      :disabled="disabled || !canDownloadMp4 || exportingMp4"
      @click="emit('downloadMp4')"
    >
      {{ exportingMp4 ? '輸出 MP4…' : '下載 MP4' }}
    </button>
  </div>
</template>

<style scoped>
.controls {
  display: flex;
  flex-wrap: wrap;
  gap: 0.6rem;
  width: min(var(--content-width), calc(100% - 2rem));
  margin: 0 auto;
  padding: 1rem 0 1.5rem;
}

.button {
  min-height: 2.4rem;
  padding: 0.4rem 0.9rem;
  font-size: 0.9rem;
}

.button:focus-visible {
  outline: 2px solid var(--color-accent);
  outline-offset: 2px;
}
</style>
