import { computed, reactive, ref } from 'vue'
import { fetchHallLight } from '@/api/hallLightApi'
import { lookTuning } from '@/composables/useEquirectLook'
import {
  clockFor,
  factoryDocument,
  localTimeUnit,
  migrateDocument,
  sampleHall,
  sunDirection,
  wrapUnit,
  type HallDocument,
} from '@/lighting/hallLightModel'

const DEG = 180 / Math.PI
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches

const documentState = reactive<HallDocument>(factoryDocument())
const time = ref(documentState.followLocalTime ? localTimeUnit() : 0.425)
const manual = ref(false)
const playing = ref(false)
const loaded = ref(false)
let loadPromise: Promise<void> | null = null

function applyCamera(camera: HallDocument['camera']) {
  lookTuning.homeYaw = camera.home.yaw
  lookTuning.homePitch = camera.home.pitch
  lookTuning.homeFov = camera.home.fov * DEG
  lookTuning.spinSpeed = camera.spinSpeed
  lookTuning.dragK = camera.dragK
  lookTuning.ease = camera.damping
  lookTuning.pitchMin = camera.pitchMin
  lookTuning.pitchMax = camera.pitchMax
  lookTuning.fovMin = camera.fovMin * DEG
  lookTuning.fovMax = camera.fovMax * DEG
  lookTuning.introMs = Math.round(camera.transDur * 1000)
}

applyCamera(documentState.camera)

const sample = computed(() => sampleHall(documentState.keyframes, time.value))
const clock = computed(() => clockFor(documentState.keyframes, time.value))
const sunDir = computed(() => sunDirection(sample.value.az, sample.value.el))

function setDocument(next: HallDocument, keepTime = true) {
  documentState.version = next.version
  documentState.followLocalTime = next.followLocalTime
  documentState.keyframes = next.keyframes
  documentState.global = next.global
  documentState.camera = next.camera
  applyCamera(documentState.camera)
  if (!keepTime && next.followLocalTime && !manual.value) {
    time.value = localTimeUnit()
  }
}

async function loadSettings() {
  if (!loadPromise) {
    loadPromise = fetchHallLight()
      .then((remote) => {
        if (remote) {
          setDocument(migrateDocument(remote))
          if (!manual.value && !playing.value) {
            time.value = documentState.followLocalTime ? localTimeUnit() : 0.425
          }
        }
      })
      .catch(() => {
        /* keep the factory look if the hall settings are unreachable */
      })
      .finally(() => {
        loaded.value = true
      })
  }
  await loadPromise
}

function setTime(next: number) {
  manual.value = true
  playing.value = false
  time.value = wrapUnit(next)
}

function tick(dt: number) {
  if (reducedMotion) {
    playing.value = false
    return
  }
  if (!playing.value) {
    return
  }
  const duration = Math.max(4, documentState.camera.playDur)
  time.value = wrapUnit(time.value + dt / duration)
}

function togglePlay() {
  if (reducedMotion) {
    playing.value = false
    return
  }
  manual.value = true
  playing.value = !playing.value
}

export function useHallLight() {
  return reactive({
    document: documentState,
    time,
    clock,
    sample,
    sunDir,
    manual,
    playing,
    loaded,
    reducedMotion,
    loadSettings,
    setDocument,
    setTime,
    tick,
    togglePlay,
  })
}
