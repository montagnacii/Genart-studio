<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { downloadBlob, transcodeToMp4 } from '@/composables/useStrokePaintApi'
import { useStrokePlayer } from '@/composables/useStrokePlayer'
import type { StrokePaintResponse } from '@/types/strokePaint'

const props = defineProps<{
  job: StrokePaintResponse | null
  previewSrc: string
  analyzing: boolean
  analyzingSeconds: number
  showDemoVideo: boolean
  demoVideoSrc: string
  hideSource?: boolean
}>()

const canvasEl = ref<HTMLCanvasElement | null>(null)
const brushEl = ref<HTMLCanvasElement | null>(null)
const videoEl = ref<HTMLVideoElement | null>(null)
const demoPlaying = ref(true)
const demoProgress = ref(0)

const {
  status,
  stage,
  progress,
  playing,
  done,
  speed,
  load,
  pause: pauseCanvas,
  resume: resumeCanvas,
  restart: restartCanvas,
  setSpeed,
  downloadPng,
  recordPlayback,
} = useStrokePlayer(canvasEl, brushEl)

watch(
  () => props.job,
  async (job) => {
    if (!job) {
      return
    }
    await nextTick()
    load(job)
  },
)

watch(
  () => props.showDemoVideo,
  (show) => {
    if (!show) {
      videoEl.value?.pause()
      demoPlaying.value = false
      return
    }
    void nextTick().then(() => {
      const video = videoEl.value
      if (!video) {
        return
      }
      video.currentTime = 0
      void video.play().then(() => {
        demoPlaying.value = true
      })
    })
  },
)

const livePlaying = computed(() => (props.showDemoVideo ? demoPlaying.value : playing.value))
const liveProgress = computed(() => (props.showDemoVideo ? demoProgress.value : progress.value))
const exposedPlaying = ref(true)

watch(
  livePlaying,
  (value) => {
    exposedPlaying.value = value
  },
  { immediate: true },
)
const liveStatus = computed(() => {
  if (props.analyzing) {
    return '分析中…'
  }
  if (props.showDemoVideo) {
    return '完整離線示範'
  }
  return status.value
})
const caption = computed(() => {
  if (props.showDemoVideo) {
    return '完整效果'
  }
  return stage.value || '逐筆繪製'
})

function onDemoTime() {
  const video = videoEl.value
  if (!video || !video.duration) {
    demoProgress.value = 0
    return
  }
  demoProgress.value = video.currentTime / video.duration
}

function pause() {
  if (props.showDemoVideo) {
    videoEl.value?.pause()
    demoPlaying.value = false
    return
  }
  pauseCanvas()
}

function resume() {
  if (props.showDemoVideo) {
    void videoEl.value?.play().then(() => {
      demoPlaying.value = true
    })
    return
  }
  resumeCanvas()
}

async function downloadMp4() {
  const recorded = await recordPlayback()
  let blob = recorded.blob
  if (!recorded.mime.includes('mp4')) {
    blob = await transcodeToMp4(blob)
  }
  downloadBlob(blob, 'stroke-paint.mp4')
}

function restart() {
  if (props.showDemoVideo) {
    const video = videoEl.value
    if (!video) {
      return
    }
    video.currentTime = 0
    void video.play().then(() => {
      demoPlaying.value = true
    })
    return
  }
  restartCanvas()
}

defineExpose({
  pause,
  resume,
  restart,
  setSpeed,
  downloadPng,
  downloadMp4,
  playing: exposedPlaying,
  done,
  speed,
})
</script>

<template>
  <div class="stage">
    <section v-if="!hideSource" class="pane">
      <div class="caption">原圖參考</div>
      <img v-if="previewSrc" class="preview" :src="previewSrc" alt="原圖參考">
      <p v-else class="empty">還沒有圖片</p>
    </section>
    <section class="pane">
      <div class="caption">{{ caption }}</div>
      <div
        class="board"
        :style="job ? { '--canvas-w': job.width, '--canvas-h': job.height } : undefined"
      >
        <div v-if="showDemoVideo" class="video-crop">
          <video
            ref="videoEl"
            class="demo"
            :src="demoVideoSrc"
            muted
            autoplay
            loop
            playsinline
            preload="auto"
            @play="demoPlaying = true"
            @pause="demoPlaying = false"
            @timeupdate="onDemoTime"
          ></video>
        </div>
        <template v-else>
          <canvas ref="canvasEl" class="paint"></canvas>
          <canvas ref="brushEl" class="brush"></canvas>
        </template>
        <div v-if="analyzing" class="wait">
          正在把圖片拆成筆觸，已過 {{ analyzingSeconds }} 秒。
          圖越複雜越久，完成後才會開始畫，左欄可先看你的圖。
        </div>
      </div>
      <div class="bar"><div :style="{ width: `${Math.round(liveProgress * 100)}%` }"></div></div>
      <div class="status">{{ liveStatus }}</div>
    </section>
  </div>
</template>

<style scoped>
.stage {
  display: flex;
  min-height: 0;
  flex: 1;
  background: transparent;
}

.pane {
  position: relative;
  display: flex;
  flex: 1;
  min-width: 0;
  align-items: center;
  justify-content: center;
}

.pane + .pane {
  box-shadow: inset 1px 0 0 rgba(30, 36, 32, 0.12);
}

.caption {
  position: absolute;
  top: 1rem;
  left: 1.25rem;
  z-index: 1;
  color: var(--ink-muted);
  font-size: 0.8rem;
  letter-spacing: 0.16em;
}

.preview {
  display: block;
  width: auto;
  height: auto;
  max-width: calc(100% - 4rem);
  max-height: min(70vh, calc(100% - 5.5rem));
  object-fit: contain;
  box-shadow: 0 18px 50px rgba(0, 0, 0, 0.35);
}

.board {
  --canvas-w: 1024;
  --canvas-h: 682;
  position: relative;
  width: min(calc(100% - 4rem), calc(min(70vh, 100% - 5.5rem) * var(--canvas-w) / var(--canvas-h)));
  aspect-ratio: var(--canvas-w) / var(--canvas-h);
  line-height: 0;
}

.paint,
.brush,
.video-crop {
  position: absolute;
  inset: 0;
  display: block;
  width: 100%;
  height: 100%;
}

.paint,
.video-crop {
  background: #1e2420;
  box-shadow: 0 12px 32px rgba(30, 36, 32, 0.12);
}

.video-crop {
  overflow: hidden;
}

.demo {
  /* 錄影是 1920×1080 雙欄頁，只裁出右側畫布，避開錄進去的標題與狀態列。 */
  position: absolute;
  top: -40.3%;
  left: -111%;
  width: 214.6%;
  height: 180.8%;
  max-width: none;
  object-fit: fill;
}

.brush {
  pointer-events: none;
}

.wait {
  position: absolute;
  inset: 0;
  z-index: 2;
  display: grid;
  place-items: center;
  padding: 1.5rem;
  background: rgba(20, 19, 17, 0.72);
  color: #efeae2;
  font-size: 0.95rem;
  line-height: 1.5;
  text-align: center;
}

.bar {
  position: absolute;
  right: 1.25rem;
  bottom: 2.6rem;
  left: 1.25rem;
  height: 2px;
  background: var(--paper-aged);
}

.bar > div {
  height: 100%;
  background: var(--sunlight-gold);
}

.status {
  position: absolute;
  bottom: 1rem;
  left: 1.25rem;
  color: var(--ink-muted);
  font-size: 0.8rem;
  font-variant-numeric: tabular-nums;
}

.empty {
  color: var(--color-text-muted);
}

@media (max-width: 719px) {
  .stage {
    flex-direction: column;
    min-height: auto;
  }

  .pane {
    min-height: 16rem;
    padding: 2.75rem 0.75rem 3.25rem;
  }

  .preview {
    max-width: calc(100% - 1.5rem);
    max-height: 42vh;
  }

  .board {
    width: min(calc(100% - 1.5rem), calc(42vh * var(--canvas-w) / var(--canvas-h)));
  }

  .pane + .pane {
    box-shadow: inset 0 1px 0 rgba(30, 36, 32, 0.12);
  }
}
</style>
