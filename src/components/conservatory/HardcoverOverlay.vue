<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { useHardcoverSession } from '@/composables/useHardcoverSession'
import { hardcoverAssets } from '@/data/hardcoverAssets'
import { createHardcoverBook } from '@/lib/book3d/createHardcoverBook'
import {
  OPEN_COVER_Y,
  applyPose,
  attachCoverHinge,
  easeOutQuart,
  lerpPose,
  presentPose,
  shelfPose,
  tween,
  type CoverRig,
  type TweenHandle,
} from '@/lib/book3d/hardcoverPresentation'

const hardcover = useHardcoverSession()
const canvasRef = ref<HTMLCanvasElement | null>(null)
const status = ref('自書架取書…')
const handoff = ref(false)
const readyToOpen = ref(false)

let renderer: THREE.WebGLRenderer | null = null
let scene: THREE.Scene | null = null
let camera: THREE.PerspectiveCamera | null = null
let orbit: OrbitControls | null = null
let frame = 0
let resizeObserver: ResizeObserver | null = null
let disposeBook: (() => void) | null = null
let book: THREE.Group | null = null
let rig: CoverRig | null = null
let tweens: TweenHandle[] = []
let pointerDown: { x: number; y: number } | null = null
let disposed = false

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
  orbit?.update()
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

function setControlsEnabled(enabled: boolean) {
  if (!orbit) {
    return
  }
  orbit.enabled = enabled
}

function wait(ms: number) {
  return new Promise<void>((resolve) => {
    window.setTimeout(resolve, ms)
  })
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
    readyToOpen.value = true
    status.value = '點擊封面開啟'
    setControlsEnabled(true)
    return
  }

  applyPose(book, shelfPose)
  setControlsEnabled(false)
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
  if (disposed || hardcover.phase.value !== 'presenting') {
    return
  }
  readyToOpen.value = true
  status.value = '點擊封面開啟'
  setControlsEnabled(true)
}

async function openCover() {
  if (!book || !rig || hardcover.phase.value !== 'presenting' || !readyToOpen.value) {
    return
  }
  readyToOpen.value = false
  setControlsEnabled(false)
  hardcover.beginOpening()
  status.value = '掀開封面'
  const hinge = rig.hinge
  const from = hinge.rotation.y
  await new Promise<void>((resolve) => {
    play(
      tween({
        duration: 920,
        ease: easeOutQuart,
        onUpdate: (unit) => {
          hinge.rotation.y = THREE.MathUtils.lerp(from, OPEN_COVER_Y, unit)
        },
        onComplete: resolve,
      }),
    )
  })
  if (disposed || hardcover.phase.value !== 'opening') {
    return
  }
  status.value = ''
  handoff.value = true
  await wait(480)
  if (disposed || hardcover.phase.value !== 'opening') {
    return
  }
  hardcover.finishOpening()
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
  if (!start || !camera || !book || !rig || !canvasRef.value) {
    return
  }
  if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > 6) {
    return
  }
  const rect = canvasRef.value.getBoundingClientRect()
  const pointer = new THREE.Vector2(
    ((event.clientX - rect.left) / rect.width) * 2 - 1,
    -((event.clientY - rect.top) / rect.height) * 2 + 1,
  )
  const raycaster = new THREE.Raycaster()
  raycaster.setFromCamera(pointer, camera)
  const hits = raycaster.intersectObject(rig.front, true)
  if (hits.length) {
    void openCover()
  }
}

function onKey(event: KeyboardEvent) {
  const target = event.target
  if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) {
    return
  }
  if (event.key !== 'Escape') {
    return
  }
  if (hardcover.phase.value === 'opening') {
    return
  }
  hardcover.leaveHardcover()
}

function disposeSceneGraph(root: THREE.Scene) {
  root.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) {
      return
    }
    node.geometry.dispose()
    const materials = Array.isArray(node.material) ? node.material : [node.material]
    for (const material of materials) {
      material.dispose()
    }
  })
}

onMounted(async () => {
  const canvas = canvasRef.value
  if (!canvas) {
    return
  }

  scene = new THREE.Scene()
  scene.background = new THREE.Color(0x12100e)
  scene.fog = new THREE.Fog(0x12100e, 3.8, 8.5)

  camera = new THREE.PerspectiveCamera(32, 1, 0.05, 24)
  camera.position.set(0.55, 0.38, 3.55)

  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.02

  const hemi = new THREE.HemisphereLight(0xf3efe6, 0x2a1c14, 0.52)
  scene.add(hemi)
  const key = new THREE.DirectionalLight(0xffe6c4, 1.28)
  key.position.set(2.1, 3.0, 2.6)
  key.castShadow = true
  key.shadow.mapSize.set(1024, 1024)
  key.shadow.camera.near = 0.5
  key.shadow.camera.far = 10
  key.shadow.camera.left = -2
  key.shadow.camera.right = 2
  key.shadow.camera.top = 2
  key.shadow.camera.bottom = -2
  scene.add(key)
  const rim = new THREE.DirectionalLight(0xead2a4, 0.95)
  rim.position.set(-2.8, 1.4, 0.4)
  scene.add(rim)
  const bounce = new THREE.DirectionalLight(0x6a4c32, 0.32)
  bounce.position.set(0.15, 2.2, -2.1)
  scene.add(bounce)

  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(2.6, 48),
    new THREE.MeshStandardMaterial({ color: 0x1a1410, roughness: 1, metalness: 0 }),
  )
  ground.rotation.x = -Math.PI / 2
  ground.position.y = -0.82
  ground.receiveShadow = true
  scene.add(ground)

  orbit = new OrbitControls(camera, canvas)
  orbit.enableDamping = true
  orbit.enablePan = false
  orbit.target.set(0.05, 0.04, 0)
  orbit.minDistance = 2.4
  orbit.maxDistance = 5.2
  orbit.maxPolarAngle = Math.PI * 0.56
  orbit.minPolarAngle = Math.PI * 0.32
  orbit.minAzimuthAngle = -0.55
  orbit.maxAzimuthAngle = 0.55
  orbit.enabled = false

  window.addEventListener('keydown', onKey)
  canvas.addEventListener('pointerdown', onPointerDown)
  canvas.addEventListener('pointerup', onPointerUp)

  try {
    const anisotropy = renderer.capabilities.getMaxAnisotropy()
    const built = await createHardcoverBook(anisotropy, hardcoverAssets)
    if (disposed) {
      built.dispose()
      return
    }
    book = built.group
    disposeBook = built.dispose
    rig = attachCoverHinge(book)
    scene.add(book)
  } catch (error) {
    status.value = error instanceof Error ? error.message : '材質載入失敗'
    return
  }

  fit()
  resizeObserver = new ResizeObserver(fit)
  resizeObserver.observe(canvas)
  frame = window.requestAnimationFrame(tick)
  await nextTick()
  await runIntro()
})

onBeforeUnmount(() => {
  disposed = true
  stopTweens()
  window.cancelAnimationFrame(frame)
  window.removeEventListener('keydown', onKey)
  canvasRef.value?.removeEventListener('pointerdown', onPointerDown)
  canvasRef.value?.removeEventListener('pointerup', onPointerUp)
  resizeObserver?.disconnect()
  orbit?.dispose()
  if (scene && book) {
    scene.remove(book)
  }
  disposeBook?.()
  if (scene) {
    disposeSceneGraph(scene)
  }
  renderer?.dispose()
  renderer = null
  scene = null
  camera = null
  orbit = null
  book = null
  rig = null
})
</script>

<template>
  <div
    class="overlay"
    :class="{ handoff }"
    role="dialog"
    aria-modal="true"
    aria-label="典藏精裝書"
  >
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
    </div>
    <p v-if="status" class="status">{{ status }}</p>
  </div>
</template>

<style scoped>
.overlay {
  position: absolute;
  inset: 0;
  z-index: 40;
  background: #12100e;
  opacity: 1;
  transition: opacity 0.48s var(--ease-organic);
}

.overlay.handoff {
  opacity: 0;
  pointer-events: none;
}

.stage {
  display: block;
  width: 100%;
  height: 100%;
  cursor: grab;
}

.stage:active {
  cursor: grabbing;
}

.chrome {
  position: absolute;
  inset: 1.25rem 1.4rem auto 1.4rem;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1rem;
  pointer-events: none;
}

.status {
  position: absolute;
  left: 1.4rem;
  bottom: 1.2rem;
  margin: 0;
  color: var(--paper-aged);
  font-family: 'Cormorant Garamond', 'Noto Serif TC', serif;
  font-size: 1.05rem;
  letter-spacing: 0.16em;
  text-shadow: 0 6px 18px rgba(8, 6, 4, 0.55);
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
</style>
