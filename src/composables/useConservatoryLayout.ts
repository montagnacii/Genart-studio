import { computed, reactive } from 'vue'

export type LayoutPercents = {
  shelfTop: number
  shelfLeft: number
  shelfWidth: number
  shelfHeight: number
  deskTop: number
  deskLeft: number
  deskWidth: number
  deskHeight: number
}

const DEFAULT_LAYOUT: LayoutPercents = {
  shelfTop: 26,
  shelfLeft: 14,
  shelfWidth: 72,
  shelfHeight: 34,
  deskTop: 66,
  deskLeft: 16,
  deskWidth: 68,
  deskHeight: 30,
}

const STORAGE_KEY = 'conservatory-layout-v1'

function readStored(): LayoutPercents {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) {
      return { ...DEFAULT_LAYOUT }
    }
    return { ...DEFAULT_LAYOUT, ...(JSON.parse(raw) as Partial<LayoutPercents>) }
  } catch {
    return { ...DEFAULT_LAYOUT }
  }
}

const layout = reactive<LayoutPercents>(readStored())
const tunerOpen = reactive({ value: false })

function persist() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(layout))
}

export function useConservatoryLayout() {
  const cssVars = computed(() => ({
    '--shelf-top': `${layout.shelfTop}%`,
    '--shelf-left': `${layout.shelfLeft}%`,
    '--shelf-width': `${layout.shelfWidth}%`,
    '--shelf-height': `${layout.shelfHeight}%`,
    '--desk-top': `${layout.deskTop}%`,
    '--desk-left': `${layout.deskLeft}%`,
    '--desk-width': `${layout.deskWidth}%`,
    '--desk-height': `${layout.deskHeight}%`,
  }))

  function setField(key: keyof LayoutPercents, value: number) {
    layout[key] = value
    persist()
  }

  function reset() {
    Object.assign(layout, DEFAULT_LAYOUT)
    persist()
  }

  function toggleTuner() {
    tunerOpen.value = !tunerOpen.value
  }

  return {
    layout,
    cssVars,
    tunerOpen,
    setField,
    reset,
    toggleTuner,
    isDev: import.meta.env.DEV,
  }
}
