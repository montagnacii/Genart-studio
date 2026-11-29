import { computed, ref } from 'vue'

export const SEASONAL_BOOK_ID = 'seasonal-collection'

export type HardcoverPhase = 'idle' | 'presenting' | 'opening' | 'reading'

const phase = ref<HardcoverPhase>('idle')
const skipIntro = ref(false)

export function useHardcoverSession() {
  const isIdle = computed(() => phase.value === 'idle')
  const showsBookStage = computed(
    () => phase.value === 'presenting' || phase.value === 'opening',
  )
  const showsReader = computed(() => phase.value === 'reading')

  function start() {
    skipIntro.value = false
    phase.value = 'presenting'
  }

  function beginOpening() {
    if (phase.value !== 'presenting') {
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
    if (phase.value !== 'reading') {
      return
    }
    skipIntro.value = true
    phase.value = 'presenting'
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
    showsReader,
    start,
    beginOpening,
    finishOpening,
    closeReader,
    leaveHardcover,
  }
}
