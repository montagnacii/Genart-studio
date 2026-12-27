<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'

const props = defineProps<{
  src: string
  alt: string
}>()

const emit = defineEmits<{
  error: [src: string]
}>()

const imageRef = ref<HTMLImageElement | null>(null)
const hasError = ref(false)
const loaded = ref(false)
let generation = 0

const showImage = computed(() => props.src.trim() !== '' && !hasError.value)

function revealIfCurrent(ticket: number) {
  const image = imageRef.value
  if (ticket !== generation || !image || !image.complete || image.naturalWidth === 0) {
    return
  }
  loaded.value = true
}

async function settle(ticket: number) {
  await nextTick()
  revealIfCurrent(ticket)
}

watch(
  () => props.src,
  () => {
    const ticket = ++generation
    hasError.value = false
    loaded.value = false
    void settle(ticket)
  },
  { immediate: true },
)

function onLoad() {
  revealIfCurrent(generation)
}

function onError() {
  hasError.value = true
  loaded.value = false
  emit('error', props.src)
}
</script>

<template>
  <img
    v-if="showImage"
    ref="imageRef"
    :src="src"
    :alt="alt"
    loading="lazy"
    decoding="async"
    :class="{ 'is-loaded': loaded }"
    @load="onLoad"
    @error="onError"
  >
  <div v-else class="thumb-fallback">
    <slot />
  </div>
</template>

<style scoped>
.thumb-fallback {
  height: 100%;
}
</style>
