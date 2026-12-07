<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue'
import markCrest from '@/assets/mark-crest.png'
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
    <header class="mast">
      <div class="nav-row">
        <RouterLink class="mark" to="/" aria-label="回館廳">
          <img :src="markCrest" alt="">
        </RouterLink>
        <RouterLink class="pill" to="/prompts">提示詞庫</RouterLink>
        <RouterLink class="pill" to="/analyze">圖片解析</RouterLink>
      </div>
      <div class="intro">
        <p class="kicker">Studio demo</p>
        <h1>一筆一筆畫出來</h1>
        <p>
          右側先播離線完整版效果。上傳自己的圖後才會分析，播放長度依畫面複雜度自動增減。
        </p>
      </div>
    </header>

    <p v-if="errorMessage" class="error">{{ errorMessage }}</p>

    <div class="workspace">
      <aside class="source">
        <StrokeUploader :analyzing="analyzing" :file-name="fileName" @file="onFile" />
        <figure>
          <figcaption>原圖參考</figcaption>
          <img v-if="previewSrc" :src="previewSrc" alt="原圖參考">
          <p v-else>還沒有圖片</p>
        </figure>
      </aside>
      <div class="effect">
        <StrokeStage
          ref="stageRef"
          hide-source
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
      </div>
    </div>
  </section>
</template>

<style scoped>
.lab {
  display: flex;
  height: 100svh;
  min-height: 100svh;
  flex-direction: column;
  background: var(--paper-cream);
  color: var(--ink-dark);
  font-family: 'Cormorant Garamond', 'Noto Serif TC', serif;
}

.mast {
  flex: none;
  padding: 16px 20px 0;
}

.nav-row {
  display: flex;
  align-items: center;
  gap: 12px;
}

.mark {
  display: grid;
  width: 40px;
  height: 40px;
  place-items: center;
  background: transparent;
  text-decoration: none;
}

.mark img {
  display: block;
  width: 40px;
  height: 40px;
  object-fit: contain;
}

.pill {
  border-radius: 999px;
  background: var(--paper-aged);
  padding: 8px 14px;
  color: var(--ink-dark);
  font-family: 'Microsoft JhengHei', '微軟正黑體', sans-serif;
  font-size: 15px;
  text-decoration: none;
}

.pill:hover {
  background: var(--sunlight-gold);
}

.intro {
  max-width: 42rem;
  padding: 18px 0 4px;
}

.kicker {
  margin: 0 0 0.35rem;
  color: var(--ink-muted);
  font-size: 0.85rem;
  letter-spacing: 0.14em;
  text-transform: uppercase;
}

.intro h1 {
  margin: 0 0 0.4rem;
  font-size: clamp(1.8rem, 3vw, 2.4rem);
  font-weight: 600;
  line-height: 1.15;
}

.intro p {
  margin: 0;
  color: var(--ink-muted);
  font-size: 1.05rem;
  line-height: 1.5;
}

.error {
  margin: 8px 20px 0;
  color: #9a3412;
}

.workspace {
  display: grid;
  min-height: 0;
  flex: 1;
  grid-template-columns: minmax(240px, 320px) minmax(0, 1fr);
  gap: 16px;
  padding: 16px 20px 20px;
}

.source,
.effect {
  display: flex;
  min-height: 0;
  flex-direction: column;
  gap: 12px;
  border: 1px solid rgba(30, 36, 32, 0.16);
  border-radius: 12px;
  background: #fffdf8;
  padding: 14px;
}

.source {
  overflow: auto;
}

figure {
  display: flex;
  min-height: 0;
  flex: 1;
  flex-direction: column;
  gap: 8px;
  margin: 0;
}

figcaption {
  color: var(--ink-muted);
  font-size: 0.85rem;
  letter-spacing: 0.12em;
}

figure img {
  display: block;
  width: 100%;
  min-height: 0;
  flex: 1;
  object-fit: contain;
  border-radius: 8px;
  background: var(--paper-cream);
}

.effect {
  overflow: hidden;
}

.effect :deep(.stage) {
  min-height: 0;
}

@media (max-width: 800px) {
  .lab {
    height: auto;
    min-height: 100svh;
    overflow: auto;
  }

  .workspace {
    grid-template-columns: 1fr;
  }

  .source,
  .effect {
    min-height: 24rem;
  }
}
</style>
