import { computed, ref } from 'vue'

export const SEASONAL_BOOK_ID = 'seasonal-collection'

/** idle = hall. closed / opening / reading stay on the same 3D book. */
export type HardcoverPhase = 'idle' | 'closed' | 'opening' | 'reading'

const phase = ref<HardcoverPhase>('idle')
const skipIntro = ref(false)

export function useHardcoverSession() {
  const isIdle = computed(() => phase.value === 'idle')
  const showsBookStage = computed(() => phase.value !== 'idle')

  function start() {
    skipIntro.value = false
    phase.value = 'closed'
  }

  function beginOpening() {
    if (phase.value !== 'closed') {
      return
    }
    phase.value = 'opening'
  }

  function finishOpening() {
    if (phase.value !== 'opening') {
      return
    }
    phase.value = 'reading'
  }

  function closeReader() {
    if (phase.value !== 'reading' && phase.value !== 'opening') {
      return
    }
    skipIntro.value = true
    phase.value = 'closed'
  }

  function leaveHardcover() {
    skipIntro.value = false
    phase.value = 'idle'
  }

  return {
    phase,
    skipIntro,
    isIdle,
    showsBookStage,
    start,
    beginOpening,
    finishOpening,
    closeReader,
    leaveHardcover,
  }
}
