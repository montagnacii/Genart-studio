<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import * as THREE from 'three'

import { useHardcoverSession } from '@/composables/useHardcoverSession'
import { type CatalogWork } from '@/data/demoCatalog'
import { hardcoverAssets } from '@/data/hardcoverAssets'
import { createHardcoverBook } from '@/lib/book3d/createHardcoverBook'
import { createFolioRig, type FolioRig } from '@/lib/book3d/createFolioRig'
import { folioPageCache } from '@/lib/book3d/folioPageCache'
import { folioMark } from '@/lib/book3d/folioPerf'
import {
  OPEN_COVER_Y,
  applyPose,
  attachCoverHinge,
  easeOutQuart,
  lerpPose,
  openSpreadPose,
  presentPose,
  shelfPose,
  tween,
  type CoverRig,
  type TweenHandle,
} from '@/lib/book3d/hardcoverPresentation'
import FolioPageSource from './FolioPageSource.vue'

const hardcover = useHardcoverSession()
const canvasRef = ref<HTMLCanvasElement | null>(null)
const rasterRoot = ref<HTMLElement | null>(null)
const status = ref('自書架取書…')
const folioText = ref('')
const readyToOpen = ref(false)
const catalogWorks = ref<CatalogWork[]>([])

let renderer: THREE.WebGLRenderer | null = null
let scene: THREE.Scene | null = null
let camera: THREE.PerspectiveCamera | null = null
let frame = 0
let resizeObserver: ResizeObserver | null = null
let disposeBook: (() => void) | null = null
let book: THREE.Group | null = null
let previewPivot: THREE.Group | null = null
let rig: CoverRig | null = null
let folio: FolioRig | null = null
let tweens: TweenHandle[] = []
let pointerDown: { x: number; y: number } | null = null
let disposed = false
let busy = false
const lookClock = new THREE.Clock()
const lookTarget = { x: 0, y: 0 }
const lookCurrent = { x: 0, y: 0 }
const LOOK_YAW = 0.2
const LOOK_PITCH = 0.11
const LOOK_SMOOTH = 7.2

function lookEnabled() {
  if (busy || disposed) {
    return false
  }
  return hardcover.phase.value === 'closed'
}

function reducedLook() {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function setLookFromEvent(event: PointerEvent) {
  if (!lookEnabled() || !canvasRef.value || reducedLook()) {
    lookTarget.x = 0
    lookTarget.y = 0
    return
  }
  const rect = canvasRef.value.getBoundingClientRect()
  if (rect.width < 1 || rect.height < 1) {
    return
  }
  const nx = THREE.MathUtils.clamp(((event.clientX - rect.left) / rect.width) * 2 - 1, -1, 1)
  const ny = THREE.MathUtils.clamp(-((event.clientY - rect.top) / rect.height) * 2 + 1, -1, 1)
  lookTarget.x = nx
  lookTarget.y = ny
}

function resetLookTarget() {
  lookTarget.x = 0
  lookTarget.y = 0
}

function applyLook(dt: number) {
  if (!previewPivot) {
    return
  }
  if (!lookEnabled()) {
    resetLookTarget()
  }
  const follow = 1 - Math.exp(-LOOK_SMOOTH * dt)
  lookCurrent.x = THREE.MathUtils.lerp(lookCurrent.x, lookTarget.x, follow)
  lookCurrent.y = THREE.MathUtils.lerp(lookCurrent.y, lookTarget.y, follow)
  previewPivot.rotation.y = lookCurrent.x * LOOK_YAW
  previewPivot.rotation.x = lookCurrent.y * LOOK_PITCH
}

function fit() {
  if (!renderer || !camera || !canvasRef.value) {
    return
  }
  const node = canvasRef.value
  const width = Math.max(1, node.clientWidth)
  const height = Math.max(1, node.clientHeight)
  renderer.setSize(width, height, false)
  camera.aspect = width / height
  camera.updateProjectionMatrix()
}

function tick() {
  if (disposed) {
    return
  }
  frame = window.requestAnimationFrame(tick)
  if (!renderer || !scene || !camera) {
    return
  }
  applyLook(Math.min(0.05, lookClock.getDelta()))
  renderer.render(scene, camera)
}

function stopTweens() {
  tweens.forEach((item) => item.cancel())
  tweens = []
}

function play(handle: TweenHandle) {
  tweens.push(handle)
  return handle
}

function syncFolio() {
  folioText.value = folio?.label() ?? ''
}

async function runIntro() {
  if (!book) {
    return
  }
  if (hardcover.skipIntro.value) {
    applyPose(book, presentPose)
    if (rig) {
      rig.hinge.rotation.y = 0
    }
    folio?.setOpen(false)
    readyToOpen.value = true
    status.value = '點擊書本開啟'
    return
  }

  applyPose(book, shelfPose)
  status.value = '自書架抽出'
  await new Promise<void>((resolve) => {
    play(
      tween({
        duration: 1280,
        ease: easeOutQuart,
        onUpdate: (unit) => {
          if (book) {
            lerpPose(book, shelfPose, presentPose, unit)
          }
        },
        onComplete: resolve,
      }),
    )
  })
}

async function openCover() {
  const volume = book
  if (!volume || hardcover.phase.value !== 'closed' || busy || !folio) {
    return
  }
  busy = true
  resetLookTarget()
  readyToOpen.value = false
  hardcover.beginOpening()
  status.value = '開啟書本'
  folio.showSpread(0)
  folioPageCache.warmupSpread(0)
  folioPageCache.warmupSpread(1)

  const fromPose = { ...presentPose }
  const hinge = rig?.hinge
  const hingeFrom = hinge?.rotation.y ?? 0
  let revealed = false

  await new Promise<void>((resolve) => {
    play(
      tween({
        duration: 1180,
        ease: easeOutQuart,
        onUpdate: (unit) => {
          lerpPose(volume, fromPose, openSpreadPose, unit)
          if (hinge) {
            hinge.rotation.y = THREE.MathUtils.lerp(hingeFrom, OPEN_COVER_Y, unit)
          }
          if (!revealed && unit > 0.55) {
            revealed = true
            folio?.setOpen(true)
          }
        },
        onComplete: resolve,
      }),
    )
  })
  if (disposed) {
    return
  }
  folio?.setOpen(true)
  syncFolio()
  hardcover.finishOpening()
  status.value = '點擊頁面或使用方向鍵翻閱'
  busy = false
}

async function closeCover() {
  const volume = book
  if (!volume || busy) {
    return
  }
  busy = true
  resetLookTarget()
  folio?.setOpen(false)
  status.value = '闔上書本'
  const hinge = rig?.hinge
  const hingeFrom = hinge?.rotation.y ?? OPEN_COVER_Y
  const fromPose = { ...openSpreadPose }

  await new Promise<void>((resolve) => {
    play(
      tween({
        duration: 920,
        ease: easeOutQuart,
        onUpdate: (unit) => {
          lerpPose(volume, fromPose, presentPose, unit)
          if (hinge) {
            hinge.rotation.y = THREE.MathUtils.lerp(hingeFrom, 0, unit)
          }
        },
        onComplete: resolve,
      }),
    )
  })
  if (disposed) {
    return
  }
  folio?.showSpread(0)
  readyToOpen.value = true
  status.value = '點擊書本開啟'
  busy = false
}

function onPointerMove(event: PointerEvent) {
  setLookFromEvent(event)
}

function onPointerLeave() {
  resetLookTarget()
}

function onPointerDown(event: PointerEvent) {
  if (event.button !== 0) {
    return
  }
  pointerDown = { x: event.clientX, y: event.clientY }
}

function onPointerUp(event: PointerEvent) {
  const start = pointerDown
  pointerDown = null
  if (!start || !camera || !book || !canvasRef.value || busy) {
    return
  }
  if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > 8) {
    return
  }
  const rect = canvasRef.value.getBoundingClientRect()
  const pointer = new THREE.Vector2(
    ((event.clientX - rect.left) / rect.width) * 2 - 1,
    -((event.clientY - rect.top) / rect.height) * 2 + 1,
  )
  const raycaster = new THREE.Raycaster()
  raycaster.setFromCamera(pointer, camera)
  const hits = raycaster.intersectObject(book, true)
  if (!hits.length) {
    return
  }
  if (hardcover.phase.value === 'closed') {
    void openCover()
    return
  }
  if (hardcover.phase.value !== 'reading' || !folio || folio.flipping) {
    return
  }
  const hit = hits[0]
  if (!hit) {
    return
  }
  const side = folio.hitSide(hit.point.clone())
  if (side === 'right') {
    void folio.flipNext().then(syncFolio)
    return
  }
  if (side === 'left') {
    void folio.flipPrev().then(syncFolio)
  }
}

function onKey(event: KeyboardEvent) {
  const target = event.target
  if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) {
    return
  }
  if (event.key === 'Escape') {
    if (hardcover.phase.value === 'opening' || busy) {
      return
    }
    if (hardcover.phase.value === 'reading') {
      hardcover.closeReader()
      return
    }
    hardcover.leaveHardcover()
    return
  }
  if (hardcover.phase.value !== 'reading' || !folio || folio.flipping) {
    return
  }
  if (event.key === 'ArrowRight') {
    void folio.flipNext().then(syncFolio)
    return
  }
  if (event.key === 'ArrowLeft') {
    void folio.flipPrev().then(syncFolio)
  }
}

watch(
  () => hardcover.phase.value,
  (next, prev) => {
    if ((prev === 'reading' || prev === 'opening') && next === 'closed') {
      void closeCover()
    }
  },
)

onMounted(async () => {
  const canvas = canvasRef.value
  if (!canvas) {
    return
  }

  scene = new THREE.Scene()
  scene.background = null

  camera = new THREE.PerspectiveCamera(32, 1, 0.05, 24)
  camera.position.set(0.55, 0.38, 3.55)
  camera.lookAt(0.05, 0.04, 0)

  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true })
  renderer.setClearColor(0x000000, 0)
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.02

  const hemi = new THREE.HemisphereLight(0xf3efe6, 0x2a1c14, 0.7)
  scene.add(hemi)
  const key = new THREE.DirectionalLight(0xffe6c4, 1.35)
  key.position.set(2.1, 3.0, 2.6)
  key.castShadow = true
  key.shadow.mapSize.set(1024, 1024)
  scene.add(key)
  const rim = new THREE.DirectionalLight(0xead2a4, 0.95)
  rim.position.set(-2.8, 1.4, 0.4)
  scene.add(rim)

  window.addEventListener('keydown', onKey)
  canvas.addEventListener('pointerdown', onPointerDown)
  canvas.addEventListener('pointerup', onPointerUp)
  canvas.addEventListener('pointermove', onPointerMove)
  canvas.addEventListener('pointerleave', onPointerLeave)

  try {
    const anisotropy = renderer.capabilities.getMaxAnisotropy()
    folioPageCache.attachRenderer(renderer, anisotropy)
    const indexTask = folioPageCache.ensureIndex().then((works) => {
      catalogWorks.value = works
      folioPageCache.beginDecodeAll()
      folioMark('catalog works ready', { count: works.length })
    })

    const built = await createHardcoverBook(anisotropy, hardcoverAssets)
    if (disposed) {
      built.dispose()
      return
    }
    book = built.group
    disposeBook = built.dispose
    folioPageCache.bindEndpaper(built.pageFace)
    renderer.initTexture(built.pageFace)
    rig = attachCoverHinge(book)
    previewPivot = new THREE.Group()
    previewPivot.name = 'book-preview-pivot'
    previewPivot.add(book)
    scene.add(previewPivot)

    fit()
    resizeObserver = new ResizeObserver(fit)
    resizeObserver.observe(canvas)
    frame = window.requestAnimationFrame(tick)

    const motion = runIntro()

    await indexTask
    await nextTick()
    await folioPageCache.rasterIntro()
    if (!disposed && !folio && book) {
      folio = createFolioRig(book, folioPageCache.textures, play, {
        onSpread: (spread) => folioPageCache.onSpread(spread),
        beforeFlip: (from, to) => folioPageCache.beforeFlip(from, to),
      })
      folioPageCache.initTexture(folioPageCache.textures[1])
      folio.showSpread(0)
      folio.setOpen(false)
      syncFolio()
    }

    const firstWork = folioPageCache.ensureFirstWork()
    folioPageCache.fillRemaining(1)
    await Promise.all([motion, firstWork])
    folioPageCache.warmupSpread(0)
    folioPageCache.warmupSpread(1)
  } catch (error) {
    status.value = error instanceof Error ? error.message : '材質載入失敗'
    return
  }

  if (disposed || hardcover.phase.value !== 'closed') {
    return
  }
  readyToOpen.value = Boolean(folio)
  status.value = folio ? '點擊書本開啟' : '內頁尚未就緒'
})

onBeforeUnmount(() => {
  disposed = true
  stopTweens()
  window.cancelAnimationFrame(frame)
  window.removeEventListener('keydown', onKey)
  canvasRef.value?.removeEventListener('pointerdown', onPointerDown)
  canvasRef.value?.removeEventListener('pointerup', onPointerUp)
  canvasRef.value?.removeEventListener('pointermove', onPointerMove)
  canvasRef.value?.removeEventListener('pointerleave', onPointerLeave)
  resizeObserver?.disconnect()
  folio?.dispose()
  if (scene && previewPivot) {
    scene.remove(previewPivot)
  }
  disposeBook?.()
  folioPageCache.detachRenderer()
  renderer?.dispose()
  renderer = null
  scene = null
  camera = null
  book = null
  previewPivot = null
  rig = null
  folio = null
})
</script>

<template>
  <div class="overlay" role="dialog" aria-modal="true" aria-label="典藏精裝書">
    <canvas ref="canvasRef" class="stage" aria-label="立體精裝書" />
    <div class="chrome">
      <button
        class="leave"
        type="button"
        :disabled="hardcover.phase.value === 'opening'"
        @click="hardcover.leaveHardcover()"
      >
        返回圖書館
      </button>
      <button
        v-if="readyToOpen"
        class="leave"
        type="button"
        @click="openCover()"
      >
        開啟書本
      </button>
      <button
        v-if="hardcover.phase.value === 'reading'"
        class="leave"
        type="button"
        @click="hardcover.closeReader()"
      >
        闔上
      </button>
    </div>
    <p v-if="status" class="status">{{ status }}</p>
    <p v-if="hardcover.phase.value === 'reading' && folioText" class="folio">{{ folioText }}</p>
    <div ref="rasterRoot" class="folio-raster folio-print" aria-hidden="true">
      <FolioPageSource :works="catalogWorks" />
    </div>
  </div>
</template>

<style scoped>
.overlay {
  position: absolute;
  inset: 0;
  z-index: 24;
  background: transparent;
  pointer-events: none;
}

.stage {
  display: block;
  width: 100%;
  height: 100%;
  pointer-events: auto;
  cursor: pointer;
}

.chrome {
  position: absolute;
  inset: 5.6rem 1.4rem auto 1.4rem;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1rem;
  pointer-events: none;
}

.status,
.folio {
  position: absolute;
  margin: 0;
  color: var(--paper-aged);
  font-family: 'Cormorant Garamond', 'Noto Serif TC', serif;
  font-size: 1.05rem;
  letter-spacing: 0.16em;
  text-shadow: 0 6px 18px rgba(8, 6, 4, 0.55);
  pointer-events: none;
}

.status {
  left: 1.4rem;
  bottom: 1.2rem;
}

.folio {
  right: 1.4rem;
  bottom: 1.2rem;
}

.leave {
  pointer-events: auto;
  padding: 0.35rem 0.15rem;
  border: 0;
  border-bottom: 1px solid rgba(229, 185, 107, 0.45);
  background: transparent;
  color: var(--sunlight-gold);
  font-family: 'Noto Serif TC', serif;
  font-size: 0.82rem;
  letter-spacing: 0.28em;
  cursor: pointer;
}

.leave:disabled {
  opacity: 0.35;
  cursor: default;
}

.leave:hover:not(:disabled) {
  color: var(--paper-cream);
}

.folio-raster {
  position: fixed;
  left: -14000px;
  top: 0;
  width: 430px;
  pointer-events: none;
}

.folio-raster :deep(.folio-page) {
  width: 430px;
  height: 620px;
}
</style>
