<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue'
import StrokeControls from '../components/stroke-paint/StrokeControls.vue'
import StrokeStage from '../components/stroke-paint/StrokeStage.vue'
import StrokeUploader from '../components/stroke-paint/StrokeUploader.vue'
import {
  DEFAULT_DEMO_IMAGE,
  DEFAULT_DEMO_VIDEO,
  downloadDemoMp4,
  requestStrokePaint,
} from '../composables/useStrokePaintApi'
import type { StrokePaintResponse } from '../types/strokePaint'

const analyzing = ref(false)
const analyzingSeconds = ref(0)
const errorMessage = ref('')
const fileName = ref('預設範例')
const previewSrc = ref(DEFAULT_DEMO_IMAGE)
const job = ref<StrokePaintResponse | null>(null)
const liveSession = ref(false)
const exportingMp4 = ref(false)
let elapsedTimer = 0

const stageRef = ref<{
  pause: () => void
  resume: () => void
  restart: () => void
  downloadPng: () => void
  downloadMp4: () => Promise<void>
  playing: { value: boolean }
  done: { value: boolean }
} | null>(null)

const playing = computed(() => {
  const state = stageRef.value?.playing as boolean | { value: boolean } | undefined
  if (typeof state === 'boolean') {
    return state
  }
  return Boolean(state?.value)
})
const showDemoVideo = computed(() => !liveSession.value && !analyzing.value && !job.value)

function startElapsed() {
  analyzingSeconds.value = 0
  window.clearInterval(elapsedTimer)
  elapsedTimer = window.setInterval(() => {
    analyzingSeconds.value += 1
  }, 1000)
}

function stopElapsed() {
  window.clearInterval(elapsedTimer)
}

async function analyze(file: File) {
  analyzing.value = true
  errorMessage.value = ''
  stageRef.value?.pause()
  startElapsed()
  try {
    job.value = await requestStrokePaint(file)
    if (job.value.image) {
      previewSrc.value = `data:image/jpeg;base64,${job.value.image}`
    }
  } catch (error) {
    errorMessage.value =
      error instanceof Error
        ? error.message
        : '分析失敗。請確認 FastAPI 已在 8000 埠啟動。'
  } finally {
    stopElapsed()
    analyzing.value = false
  }
}

function onFile(file: File) {
  liveSession.value = true
  job.value = null
  fileName.value = file.name
  previewSrc.value = URL.createObjectURL(file)
  void analyze(file)
}

function onPlay() {
  if (exportingMp4.value) {
    return
  }
  if (!showDemoVideo.value && stageRef.value?.done.value) {
    stageRef.value.restart()
    return
  }
  stageRef.value?.resume()
}

async function onDownloadMp4() {
  errorMessage.value = ''
  if (showDemoVideo.value) {
    downloadDemoMp4()
    return
  }
  exportingMp4.value = true
  try {
    await stageRef.value?.downloadMp4()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '無法輸出 MP4'
  } finally {
    exportingMp4.value = false
  }
}

onUnmounted(() => {
  stopElapsed()
  if (previewSrc.value.startsWith('blob:')) {
    URL.revokeObjectURL(previewSrc.value)
  }
})
</script>

<template>
  <section class="lab">
    <div class="lab-bar">
      <div>
        <p class="section-kicker">Studio demo</p>
        <h1>一筆一筆畫出來</h1>
        <p class="section-copy">
          右側先播離線完整版效果。上傳自己的圖後才會分析，播放長度依畫面複雜度自動增減。
        </p>
      </div>
      <RouterLink class="button button-secondary" to="/gallery">回到作品庫</RouterLink>
    </div>

    <StrokeUploader :analyzing="analyzing" :file-name="fileName" @file="onFile" />

    <p v-if="errorMessage" class="error">{{ errorMessage }}</p>

    <StrokeStage
      ref="stageRef"
      :job="job"
      :preview-src="previewSrc"
      :analyzing="analyzing"
      :analyzing-seconds="analyzingSeconds"
      :show-demo-video="showDemoVideo"
      :demo-video-src="DEFAULT_DEMO_VIDEO"
    />

    <StrokeControls
      :playing="playing"
      :disabled="analyzing || exportingMp4"
      :can-download-png="Boolean(job)"
      :can-download-mp4="showDemoVideo || Boolean(job)"
      :exporting-mp4="exportingMp4"
      @pause="stageRef?.pause()"
      @play="onPlay"
      @download-png="stageRef?.downloadPng()"
      @download-mp4="onDownloadMp4"
    />
  </section>
</template>

<style scoped>
.lab {
  display: flex;
  min-height: calc(100svh - 4.5rem);
  flex-direction: column;
}

.lab-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 1rem;
  width: min(var(--content-width), calc(100% - 2rem));
  margin: 0 auto;
  padding: 1.25rem 0 1rem;
}

.lab-bar h1 {
  margin-bottom: 0.5rem;
  font-size: clamp(1.6rem, 4vw, 2.2rem);
}

.error {
  width: min(var(--content-width), calc(100% - 2rem));
  margin: 0 auto 0.75rem;
  color: #e8b4b4;
}
</style>
