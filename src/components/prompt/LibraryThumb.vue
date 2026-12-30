<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'

const props = defineProps<{
  src: string
  alt: string
  subtitle?: string
}>()

const emit = defineEmits<{
  error: [src: string]
}>()

const imageRef = ref<HTMLImageElement | null>(null)
const hasError = ref(false)
const loaded = ref(false)
let generation = 0

const showImage = computed(() => props.src.trim() !== '' && !hasError.value)
const subtitleText = computed(() => (props.subtitle ?? props.alt ?? '').trim())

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
    <slot>
      <div class="empty-thumb-placeholder">
        <div class="empty-art-frame" aria-hidden="true">
          <svg viewBox="0 0 64 64" fill="none">
            <rect x="8" y="10" width="48" height="44" rx="6" stroke="currentColor" stroke-width="2" stroke-dasharray="4 4" opacity="0.55" />
            <circle cx="32" cy="27" r="7.5" stroke="currentColor" stroke-width="2.2" />
            <path d="M19 46c2.6-6.2 7.4-9.5 13-9.5s10.4 3.3 13 9.5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" />
          </svg>
        </div>
        <span class="empty-badge">尚未有生成圖片</span>
        <span v-if="subtitleText" class="empty-sub">{{ subtitleText }}</span>
      </div>
    </slot>
  </div>
</template>

<style scoped>
.thumb-fallback {
  height: 100%;
  width: 100%;
}

.empty-thumb-placeholder {
  position: relative;
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  text-align: center;
  gap: 10px;
  box-sizing: border-box;
  width: 100%;
  height: 100%;
  padding: 20px 14px 48px;
  background:
    radial-gradient(circle at 50% 35%, rgba(212, 168, 83, 0.14), transparent 62%),
    repeating-linear-gradient(
      -45deg,
      rgba(41, 37, 36, 0.025) 0,
      rgba(41, 37, 36, 0.025) 8px,
      transparent 8px,
      transparent 16px
    ),
    linear-gradient(165deg, #f3efe7 0%, #e7e0d4 100%);
  color: #6b645c;
  font-family: 'Microsoft JhengHei', '微軟正黑體', 'Noto Sans TC', sans-serif;
}

.empty-thumb-placeholder::after {
  content: '';
  position: absolute;
  inset: 10px;
  border: 1px dashed rgba(120, 113, 108, 0.28);
  border-radius: 10px;
  pointer-events: none;
}

.empty-art-frame {
  width: 64px;
  height: 64px;
  display: grid;
  place-items: center;
  color: #8c8276;
}

.empty-art-frame svg {
  width: 56px;
  height: 56px;
}

.empty-badge {
  display: inline-flex;
  align-items: center;
  padding: 4px 12px;
  border-radius: 999px;
  background: rgba(41, 37, 36, 0.08);
  border: 1px solid rgba(41, 37, 36, 0.12);
  color: #57534e;
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.04em;
  white-space: nowrap;
}

.empty-sub {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12px;
  color: #8c8276;
}
</style>
