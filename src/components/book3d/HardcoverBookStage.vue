<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { hardcoverAssets } from '@/data/hardcoverAssets'
import { createHardcoverBook } from '@/lib/book3d/createHardcoverBook'

const props = withDefaults(defineProps<{ variant?: 'studio' | 'shelf' }>(), {
  variant: 'studio',
})

const canvasRef = ref<HTMLCanvasElement | null>(null)
const status = ref('裝訂中…')

let renderer: THREE.WebGLRenderer | null = null
let scene: THREE.Scene | null = null
let camera: THREE.PerspectiveCamera | null = null
let controls: OrbitControls | null = null
let frame = 0
let resizeObserver: ResizeObserver | null = null
let disposeBook: (() => void) | null = null
let book: THREE.Group | null = null
let reduced = false
let orbiting = false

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

function tick(time: number) {
  frame = window.requestAnimationFrame(tick)
  if (!renderer || !scene || !camera || !controls) {
    return
  }
  if (book && props.variant === 'studio' && !reduced && !orbiting) {
    book.rotation.y += 0.004
  }
  controls.update()
  renderer.render(scene, camera)
  void time
}

onMounted(async () => {
  const canvas = canvasRef.value
  if (!canvas) {
    return
  }
  reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches

  const shelf = props.variant === 'shelf'
  scene = new THREE.Scene()
  if (!shelf) {
    scene.background = new THREE.Color(0x16110d)
    scene.fog = new THREE.Fog(0x16110d, 4.5, 9)
  }

  camera = new THREE.PerspectiveCamera(shelf ? 32 : 36, 1, 0.05, 24)
  camera.position.set(shelf ? 1.55 : -2.25, shelf ? 0.42 : 0.52, shelf ? 2.85 : 1.45)

  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: shelf })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.05
  if (shelf) {
    renderer.setClearColor(0x000000, 0)
  }

  const hemi = new THREE.HemisphereLight(0xf3efe6, 0x2a1c14, 0.55)
  scene.add(hemi)
  const key = new THREE.DirectionalLight(0xffe6c4, 1.35)
  key.position.set(2.2, 3.1, 2.4)
  key.castShadow = true
  key.shadow.mapSize.set(1024, 1024)
  key.shadow.camera.near = 0.5
  key.shadow.camera.far = 10
  key.shadow.camera.left = -2
  key.shadow.camera.right = 2
  key.shadow.camera.top = 2
  key.shadow.camera.bottom = -2
  scene.add(key)
  const rim = new THREE.DirectionalLight(0xf0d4a0, 1.15)
  rim.position.set(-3.2, 1.6, 0.35)
  scene.add(rim)
  const bounce = new THREE.DirectionalLight(0x7a5a3a, 0.35)
  bounce.position.set(0.2, 2.4, -2.2)
  scene.add(bounce)

  const ground = shelf
    ? null
    : new THREE.Mesh(
    new THREE.CircleGeometry(2.4, 48),
    new THREE.MeshStandardMaterial({ color: 0x1c1510, roughness: 1, metalness: 0 }),
  )
  if (ground) {
    ground.rotation.x = -Math.PI / 2
    ground.position.y = -0.78
    ground.receiveShadow = true
    scene.add(ground)
  }

  controls = new OrbitControls(camera, canvas)
  controls.enableDamping = true
  controls.target.set(0, shelf ? 0 : 0.02, 0)
  controls.minDistance = shelf ? 2.4 : 1.2
  controls.maxDistance = shelf ? 4.2 : 5
  controls.enablePan = !shelf
  controls.maxPolarAngle = Math.PI * 0.58
  controls.addEventListener('start', () => {
    orbiting = true
  })
  controls.addEventListener('end', () => {
    orbiting = false
  })

  try {
    const anisotropy = renderer.capabilities.getMaxAnisotropy()
    const built = await createHardcoverBook(anisotropy, hardcoverAssets)
    book = built.group
    disposeBook = built.dispose
    book.position.y = shelf ? 0 : 0.02
    book.rotation.y = shelf ? -0.62 : 0.55
    scene.add(book)
    if (shelf) {
      const box = new THREE.Box3().setFromObject(book)
      const size = box.getSize(new THREE.Vector3())
      const center = box.getCenter(new THREE.Vector3())
      const fov = (camera.fov * Math.PI) / 180
      const dist = (size.y * 1.04) / (2 * Math.tan(fov / 2))
      const look = center.clone()
      look.y += size.y * 0.02
      camera.position.set(center.x + size.x * 0.46, look.y + size.y * 0.04, center.z + dist)
      camera.lookAt(look)
      controls.target.copy(look)
      controls.minDistance = dist * 0.82
      controls.maxDistance = dist * 1.25
    }
    status.value = shelf ? '' : '拖曳旋轉 · 滾輪拉近'
  } catch (error) {
    status.value = error instanceof Error ? error.message : '材質載入失敗'
  }

  fit()
  resizeObserver = new ResizeObserver(fit)
  resizeObserver.observe(canvas)
  frame = window.requestAnimationFrame(tick)
})

onUnmounted(() => {
  window.cancelAnimationFrame(frame)
  resizeObserver?.disconnect()
  controls?.dispose()
  disposeBook?.()
  renderer?.dispose()
  renderer = null
  scene = null
  camera = null
})
</script>

<template>
  <canvas ref="canvasRef" class="stage" aria-label="立體精裝書測試場景" />
  <p v-if="variant === 'studio' && status" class="status">{{ status }}</p>
</template>

<style scoped>
.stage {
  display: block;
  width: 100%;
  height: 100%;
}

.status {
  position: absolute;
  right: 1.2rem;
  bottom: 1.1rem;
  margin: 0;
  color: var(--paper-aged, #e6dfd1);
  font-family: 'Cormorant Garamond', 'Noto Serif TC', serif;
  letter-spacing: 0.08em;
  pointer-events: none;
}
</style>
