<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import * as THREE from 'three'
import { createHardcoverBook } from '@/lib/book3d/createHardcoverBook'

type Placement = {
  id: string
  /** Horizontal fraction of the shelf photo, from the left. */
  u: number
  /** Shelf surface, as a fraction of the photo from the top. */
  foot: number
  lean: number
  yaw: number
  /** Relative to the bay height. 1 fills the upper shelf. */
  scale: number
}

const placements: Placement[] = [
  { id: 'upper-a', u: 0.24, foot: 0.5, lean: 0.08, yaw: 0.18, scale: 1 },
  { id: 'upper-b', u: 0.33, foot: 0.5, lean: -0.05, yaw: -0.04, scale: 1.04 },
  { id: 'upper-c', u: 0.43, foot: 0.5, lean: 0.03, yaw: 0.1, scale: 0.97 },
  { id: 'upper-d', u: 0.61, foot: 0.5, lean: -0.09, yaw: -0.14, scale: 1.02 },
  { id: 'upper-e', u: 0.71, foot: 0.5, lean: 0.055, yaw: 0.2, scale: 0.98 },
  { id: 'mid-a', u: 0.32, foot: 0.689, lean: 0.1, yaw: -0.08, scale: 0.9 },
  { id: 'mid-b', u: 0.47, foot: 0.689, lean: -0.04, yaw: 0.08, scale: 0.94 },
  { id: 'mid-c', u: 0.6, foot: 0.689, lean: 0.07, yaw: 0.16, scale: 0.88 },
  { id: 'low-a', u: 0.28, foot: 0.865, lean: -0.06, yaw: 0.12, scale: 0.62 },
  { id: 'low-b', u: 0.45, foot: 0.865, lean: 0.045, yaw: -0.06, scale: 0.66 },
  { id: 'low-c', u: 0.66, foot: 0.865, lean: 0.08, yaw: 0.16, scale: 0.6 },
]

const IMAGE_ASPECT = 16 / 9
const REST_YAW = Math.PI / 2
const PRESENT_YAW = 0.38
const UPPER_FRACTION = 0.162

const canvasRef = ref<HTMLCanvasElement | null>(null)

let renderer: THREE.WebGLRenderer | null = null
let scene: THREE.Scene | null = null
let camera: THREE.PerspectiveCamera | null = null
let frame = 0
let disposeBook: (() => void) | null = null
let resizeObserver: ResizeObserver | null = null
let unitHeight = 1.5
const books: THREE.Group[] = []
const shown = new Map<string, number>()
const raycaster = new THREE.Raycaster()
const pointer = new THREE.Vector2()
let hovered: string | null = null
let pinned: string | null = null
let reduced = false
let lastTime = 0

function metrics() {
  const viewW = Math.max(1, canvasRef.value?.clientWidth ?? 1)
  const viewH = Math.max(1, canvasRef.value?.clientHeight ?? 1)
  const viewAspect = viewW / viewH
  const distance = camera?.position.z ?? 16
  const fov = ((camera?.fov ?? 30) * Math.PI) / 180
  const halfH = distance * Math.tan(fov / 2)
  const halfW = halfH * viewAspect
  let imgW = viewW
  let imgH = viewH
  let imgX = 0
  let imgY = 0
  if (viewAspect > IMAGE_ASPECT) {
    imgW = viewW
    imgH = viewW / IMAGE_ASPECT
    imgY = (viewH - imgH) / 2
  } else {
    imgH = viewH
    imgW = viewH * IMAGE_ASPECT
    imgX = (viewW - imgW) / 2
  }
  return {
    viewW,
    viewH,
    halfW,
    halfH,
    imgX,
    imgY,
    imgW,
    imgH,
    imageWorldH: 2 * halfH * (imgH / viewH),
  }
}

function imagePoint(u: number, v: number) {
  const frame = metrics()
  const px = frame.imgX + u * frame.imgW
  const py = frame.imgY + v * frame.imgH
  const ndcX = (px / frame.viewW) * 2 - 1
  const ndcY = -((py / frame.viewH) * 2 - 1)
  return { x: ndcX * frame.halfW, y: ndcY * frame.halfH, imageWorldH: frame.imageWorldH }
}

function seat(book: THREE.Group, present: number) {
  const place = book.userData.place as Placement
  const point = imagePoint(place.u, place.foot)
  const scale = (place.scale * UPPER_FRACTION * point.imageWorldH) / unitHeight
  book.scale.setScalar(scale)
  book.rotation.set(
    0,
    THREE.MathUtils.lerp(REST_YAW + place.yaw, PRESENT_YAW, present),
    place.lean * (1 - present),
  )
  book.position.set(point.x, 0, present * 1.15)
  book.updateMatrixWorld(true)
  const box = new THREE.Box3().setFromObject(book)
  const distance = camera?.position.z ?? 16
  const seatedFoot = (point.y * (distance - book.position.z)) / distance
  book.position.y += seatedFoot + present * 0.04 - box.min.y
}

function pick(event: PointerEvent) {
  if (!canvasRef.value || !camera) {
    return null
  }
  const rect = canvasRef.value.getBoundingClientRect()
  pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1
  pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1
  raycaster.setFromCamera(pointer, camera)
  const hits = raycaster.intersectObjects(books, true)
  for (const hit of hits) {
    let node: THREE.Object3D | null = hit.object
    while (node) {
      if (typeof node.userData.bookId === 'string') {
        return node.userData.bookId
      }
      node = node.parent
    }
  }
  return null
}

function onMove(event: PointerEvent) {
  hovered = pick(event)
  if (canvasRef.value) {
    canvasRef.value.style.cursor = hovered ? 'pointer' : 'default'
  }
}

function onClick(event: PointerEvent) {
  const id = pick(event)
  pinned = pinned === id ? null : id
}

function fit() {
  if (!renderer || !camera || !canvasRef.value) {
    return
  }
  const width = Math.max(1, canvasRef.value.clientWidth)
  const height = Math.max(1, canvasRef.value.clientHeight)
  renderer.setSize(width, height, false)
  camera.aspect = width / height
  camera.updateProjectionMatrix()
}

function tick(time: number) {
  frame = window.requestAnimationFrame(tick)
  if (!renderer || !scene || !camera) {
    return
  }
  const dt = Math.min(0.05, lastTime ? (time - lastTime) / 1000 : 0.016)
  lastTime = time
  const active = hovered ?? pinned
  for (const book of books) {
    const id = book.userData.bookId as string
    const current = shown.get(id) ?? 0
    const target = id === active ? 1 : 0
    const next = reduced ? target : THREE.MathUtils.damp(current, target, 7, dt)
    shown.set(id, next)
    seat(book, next)
  }
  renderer.render(scene, camera)
}

onMounted(async () => {
  const canvas = canvasRef.value
  if (!canvas) {
    return
  }
  reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  scene = new THREE.Scene()
  camera = new THREE.PerspectiveCamera(30, 1, 0.1, 40)
  camera.position.set(0, 0, 16)
  camera.lookAt(0, 0, 0)

  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.22
  renderer.setClearColor(0x000000, 0)

  scene.add(new THREE.HemisphereLight(0xfff3e2, 0x3a2618, 0.55))
  const key = new THREE.DirectionalLight(0xffd7a4, 2.8)
  key.position.set(6.5, 7.2, 5.4)
  scene.add(key)
  const face = new THREE.DirectionalLight(0xfff6e4, 2.4)
  face.position.set(0.2, 2.2, 10)
  scene.add(face)
  const rim = new THREE.DirectionalLight(0xffe7b0, 2.1)
  rim.position.set(-6.4, 3.2, -2.4)
  scene.add(rim)

  canvas.addEventListener('pointermove', onMove)
  canvas.addEventListener('click', onClick)
  fit()
  resizeObserver = new ResizeObserver(fit)
  resizeObserver.observe(canvas)

  try {
    const built = await createHardcoverBook(renderer.capabilities.getMaxAnisotropy())
    disposeBook = built.dispose
    const template = built.group
    template.rotation.y = REST_YAW
    template.updateMatrixWorld(true)
    unitHeight = new THREE.Box3().setFromObject(template).getSize(new THREE.Vector3()).y
    for (const place of placements) {
      const book = template.clone(true)
      book.traverse((node) => {
        node.userData = { bookId: place.id }
      })
      book.userData.place = place
      book.userData.bookId = place.id
      scene.add(book)
      books.push(book)
      shown.set(place.id, 0)
    }
  } catch (error) {
    console.error(error)
  }

  frame = window.requestAnimationFrame(tick)
})

onUnmounted(() => {
  window.cancelAnimationFrame(frame)
  resizeObserver?.disconnect()
  canvasRef.value?.removeEventListener('pointermove', onMove)
  canvasRef.value?.removeEventListener('click', onClick)
  disposeBook?.()
  renderer?.dispose()
  renderer = null
  scene = null
  camera = null
  books.length = 0
})
</script>

<template>
  <canvas ref="canvasRef" class="stage" aria-label="層板上的立體書，懸停或點擊可抽出封面" />
</template>

<style scoped>
.stage {
  display: block;
  width: 100%;
  height: 100%;
}
</style>
