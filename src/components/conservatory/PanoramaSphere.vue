<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import * as THREE from 'three'
import { ALIGN_YAW, useEquirectLook } from '@/composables/useEquirectLook'
import { useArchive } from '@/composables/useArchive'
import { useSceneHotspots } from '@/composables/useSceneHotspots'
import { sceneHotspots } from '@/data/hotspots'

const props = withDefaults(
  defineProps<{
    src?: string
  }>(),
  {
    src: '/conservatory/library-360.png',
  },
)

const canvasRef = ref<HTMLCanvasElement | null>(null)
const hovering = ref(false)
const { look, setReady, beginIntro, resetView, nudge, zoom, step, prefersReducedMotion } =
  useEquirectLook()
const archive = useArchive()
const hotspots = useSceneHotspots()

let renderer: THREE.WebGLRenderer | null = null
let scene: THREE.Scene | null = null
let camera: THREE.PerspectiveCamera | null = null
let panoGroup: THREE.Group | null = null
let mesh: THREE.Mesh | null = null
let texture: THREE.Texture | null = null
let frame = 0
let lastTime = 0
let resizeObserver: ResizeObserver | null = null
const pointers = new Map<number, { x: number; y: number }>()
let pinchDistance = 0
let dragTravel = 0
const raycaster = new THREE.Raycaster()
const pointerNdc = new THREE.Vector2()
const hotspotMeshes: THREE.Mesh[] = []
const glowMeshes = new Map<string, THREE.Mesh>()
const scratch = new THREE.Vector3()

function uvToLocal(u: number, v: number, radius: number) {
  const theta = v * Math.PI
  const phi = u * Math.PI * 2
  const ring = Math.sin(theta) * radius
  return new THREE.Vector3(ring * Math.cos(phi), Math.cos(theta) * radius, ring * Math.sin(phi))
}

function resizeToGpuLimit(image: HTMLImageElement, maxSize: number) {
  let width = image.naturalWidth
  let height = image.naturalHeight
  const cap = Math.min(maxSize, 4096)
  if (width > cap) {
    height = Math.round((height * cap) / width)
    width = cap
  }
  if (width !== height * 2) {
    height = Math.round(width / 2)
  }
  const sheet = document.createElement('canvas')
  sheet.width = width
  sheet.height = height
  const context = sheet.getContext('2d')
  if (!context) {
    throw new Error('Cannot create panorama canvas')
  }
  context.drawImage(image, 0, 0, width, height)
  return sheet
}

async function loadTexture(gl: WebGLRenderingContext, anisotropy: number) {
  const image = new Image()
  image.decoding = 'async'
  image.src = props.src
  await new Promise<void>((resolve, reject) => {
    image.onload = () => resolve()
    image.onerror = () => reject(new Error(`Panorama missing: ${props.src}`))
  })
  const maxSize = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number
  const source = resizeToGpuLimit(image, maxSize)
  const map = new THREE.CanvasTexture(source)
  map.colorSpace = THREE.SRGBColorSpace
  map.wrapS = THREE.RepeatWrapping
  map.wrapT = THREE.ClampToEdgeWrapping
  map.minFilter = THREE.LinearMipmapLinearFilter
  map.magFilter = THREE.LinearFilter
  map.generateMipmaps = true
  map.anisotropy = anisotropy
  map.needsUpdate = true
  return map
}

function buildHotspots(group: THREE.Group) {
  const hitMaterial = new THREE.MeshBasicMaterial({
    transparent: true,
    opacity: 0,
    depthWrite: false,
    side: THREE.DoubleSide,
  })
  const glowMaterial = new THREE.MeshBasicMaterial({
    color: 0xe5b96b,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    side: THREE.DoubleSide,
  })

  for (const spot of sceneHotspots) {
    const hit = new THREE.Mesh(new THREE.CircleGeometry(spot.hit, 28), hitMaterial)
    hit.position.copy(uvToLocal(spot.u, spot.v, 0.86))
    hit.userData.hotspotId = spot.id
    hit.lookAt(0, 0, 0)
    group.add(hit)
    hotspotMeshes.push(hit)

    const glow = new THREE.Mesh(new THREE.RingGeometry(spot.hit * 0.72, spot.hit, 32), glowMaterial.clone())
    glow.position.copy(hit.position)
    glow.lookAt(0, 0, 0)
    glow.renderOrder = 2
    group.add(glow)
    glowMeshes.set(spot.id, glow)
  }
}

function applyLook() {
  if (!camera) {
    return
  }
  camera.rotation.order = 'YXZ'
  camera.rotation.y = look.yaw
  camera.rotation.x = look.pitch
  if (Math.abs(camera.fov - look.fov) > 0.01) {
    camera.fov = look.fov
    camera.updateProjectionMatrix()
  }
}

function fitRenderer() {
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

function eventToNdc(event: { clientX: number; clientY: number }) {
  const canvas = canvasRef.value
  if (!canvas) {
    return
  }
  const box = canvas.getBoundingClientRect()
  pointerNdc.x = ((event.clientX - box.left) / box.width) * 2 - 1
  pointerNdc.y = -((event.clientY - box.top) / box.height) * 2 + 1
}

function pickHotspot(event: { clientX: number; clientY: number }) {
  if (!camera || archive.overlay.value !== 'none') {
    return null
  }
  eventToNdc(event)
  raycaster.setFromCamera(pointerNdc, camera)
  const hits = raycaster.intersectObjects(hotspotMeshes, false)
  const id = hits[0]?.object.userData.hotspotId
  return typeof id === 'string' ? id : null
}

function updateCaption(id: string | null) {
  const canvas = canvasRef.value
  const glowId = id
  if (!camera || !canvas || !glowId) {
    hotspots.placeCaption(0, 0, false)
    return
  }
  const meshHit = hotspotMeshes.find((entry) => entry.userData.hotspotId === glowId)
  if (!meshHit) {
    hotspots.placeCaption(0, 0, false)
    return
  }
  scratch.copy(meshHit.position)
  meshHit.parent?.localToWorld(scratch)
  scratch.project(camera)
  if (scratch.z > 1) {
    hotspots.placeCaption(0, 0, false)
    return
  }
  const x = (scratch.x * 0.5 + 0.5) * canvas.clientWidth
  const y = (-scratch.y * 0.5 + 0.5) * canvas.clientHeight
  hotspots.placeCaption(x, y, true)
}

function tick(now: number) {
  const dt = Math.min(0.05, (now - lastTime) / 1000 || 0.016)
  lastTime = now
  step(dt)
  applyLook()
  const pulse = 0.16 + Math.sin(now * 0.004) * 0.08
  for (const [id, glow] of glowMeshes) {
    const material = glow.material
    if (material instanceof THREE.MeshBasicMaterial) {
      material.opacity = id === hotspots.hoveredId.value ? pulse : 0
    }
    glow.lookAt(0, 0, 0)
  }
  if (renderer && scene && camera) {
    renderer.render(scene, camera)
  }
  frame = window.requestAnimationFrame(tick)
}

function pointerCount() {
  return pointers.size
}

function pinchGap() {
  const points = [...pointers.values()]
  const first = points[0]
  const second = points[1]
  if (!first || !second) {
    return 0
  }
  return Math.hypot(first.x - second.x, first.y - second.y)
}

function onPointerDown(event: PointerEvent) {
  if (!canvasRef.value) {
    return
  }
  try {
    canvasRef.value.setPointerCapture(event.pointerId)
  } catch {
    /* synthetic events may not allow capture */
  }
  pointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
  dragTravel = 0
  look.dragging = pointerCount() === 1
  if (pointerCount() === 2) {
    look.dragging = false
    pinchDistance = pinchGap()
  }
}

function onPointerMove(event: PointerEvent) {
  const previous = pointers.get(event.pointerId)
  if (!canvasRef.value) {
    return
  }

  if (!previous) {
    const id = pickHotspot(event)
    hotspots.setHovered(id)
    hovering.value = Boolean(id)
    updateCaption(id)
    return
  }

  pointers.set(event.pointerId, { x: event.clientX, y: event.clientY })

  if (pointerCount() === 2) {
    const nextGap = pinchGap()
    if (pinchDistance > 0) {
      const delta = pinchDistance - nextGap
      zoom((delta / canvasRef.value.clientHeight) * 42)
    }
    pinchDistance = nextGap
    return
  }

  if (!look.dragging) {
    return
  }
  const dx = event.clientX - previous.x
  const dy = event.clientY - previous.y
  dragTravel += Math.hypot(dx, dy)
  const width = Math.max(1, canvasRef.value.clientWidth)
  const yawScale = (look.fov * Math.PI) / 180
  nudge((-dx / width) * yawScale * 1.65, (dy / width) * yawScale * 1.15)
}

function onPointerUp(event: PointerEvent) {
  const wasClick = look.dragging && dragTravel < 8
  pointers.delete(event.pointerId)
  if (pointerCount() < 2) {
    pinchDistance = 0
  }
  look.dragging = pointerCount() === 1
  if (wasClick) {
    const id = pickHotspot(event)
    if (id) {
      hotspots.activate(id)
    }
  }
}

function onPointerLeave() {
  if (look.dragging) {
    return
  }
  hotspots.setHovered(null)
  hovering.value = false
  updateCaption(null)
}

function onWheel(event: WheelEvent) {
  event.preventDefault()
  const direction = event.deltaY > 0 ? 1 : -1
  zoom(direction * Math.min(4.5, Math.abs(event.deltaY) * 0.02 + 1.2))
}

function onDoubleClick(event: MouseEvent) {
  if (pickHotspot(event)) {
    return
  }
  resetView()
}

function onContextMenu(event: Event) {
  event.preventDefault()
}

onMounted(async () => {
  const canvas = canvasRef.value
  if (!canvas) {
    return
  }

  renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.setClearColor(0x0f1713, 1)

  scene = new THREE.Scene()
  camera = new THREE.PerspectiveCamera(look.fov, 1, 0.1, 10)
  camera.position.set(0, 0, 0)

  panoGroup = new THREE.Group()
  panoGroup.rotation.y = ALIGN_YAW
  scene.add(panoGroup)

  const geometry = new THREE.SphereGeometry(1, 64, 40)
  geometry.scale(-1, 1, 1)
  const material = new THREE.MeshBasicMaterial({ color: 0x0f1713 })
  mesh = new THREE.Mesh(geometry, material)
  panoGroup.add(mesh)
  buildHotspots(panoGroup)

  fitRenderer()
  resizeObserver = new ResizeObserver(fitRenderer)
  resizeObserver.observe(canvas)

  canvas.addEventListener('pointerdown', onPointerDown)
  canvas.addEventListener('pointermove', onPointerMove)
  canvas.addEventListener('pointerup', onPointerUp)
  canvas.addEventListener('pointercancel', onPointerUp)
  canvas.addEventListener('pointerleave', onPointerLeave)
  canvas.addEventListener('wheel', onWheel, { passive: false })
  canvas.addEventListener('dblclick', onDoubleClick)
  canvas.addEventListener('contextmenu', onContextMenu)

  lastTime = performance.now()
  frame = window.requestAnimationFrame(tick)
  fitRenderer()
  requestAnimationFrame(fitRenderer)

  try {
    const gl = renderer.getContext()
    texture = await loadTexture(gl, renderer.capabilities.getMaxAnisotropy())
    if (!renderer || !mesh) {
      texture.dispose()
      return
    }
    material.map = texture
    material.color.set(0xffffff)
    material.needsUpdate = true
    renderer.initTexture(texture)
    setReady(true)
    beginIntro()
  } catch {
    setReady(false)
  }

  if (prefersReducedMotion()) {
    look.autoRotate = false
  }
})

onUnmounted(() => {
  window.cancelAnimationFrame(frame)
  setReady(false)
  look.dragging = false
  pointers.clear()
  hotspots.setHovered(null)
  resizeObserver?.disconnect()
  const canvas = canvasRef.value
  canvas?.removeEventListener('pointerdown', onPointerDown)
  canvas?.removeEventListener('pointermove', onPointerMove)
  canvas?.removeEventListener('pointerup', onPointerUp)
  canvas?.removeEventListener('pointercancel', onPointerUp)
  canvas?.removeEventListener('pointerleave', onPointerLeave)
  canvas?.removeEventListener('wheel', onWheel)
  canvas?.removeEventListener('dblclick', onDoubleClick)
  canvas?.removeEventListener('contextmenu', onContextMenu)

  for (const hit of hotspotMeshes) {
    hit.geometry.dispose()
  }
  hotspotMeshes.length = 0
  for (const glow of glowMeshes.values()) {
    glow.geometry.dispose()
    if (glow.material instanceof THREE.Material) {
      glow.material.dispose()
    }
  }
  glowMeshes.clear()

  if (mesh) {
    mesh.geometry.dispose()
    const material = mesh.material
    if (material instanceof THREE.Material) {
      material.dispose()
    }
  }
  texture?.dispose()
  renderer?.dispose()
  renderer = null
  scene = null
  camera = null
  mesh = null
  panoGroup = null
  texture = null
})
</script>

<template>
  <canvas
    ref="canvasRef"
    class="sphere"
    :class="{ hovering }"
    tabindex="0"
    aria-label="藤生圖書館 360 度環視"
  ></canvas>
</template>

<style scoped>
.sphere {
  position: absolute;
  inset: 0;
  z-index: 1;
  display: block;
  width: 100%;
  height: 100%;
  touch-action: none;
  cursor: grab;
}

.sphere:active {
  cursor: grabbing;
}

.sphere.hovering:not(:active) {
  cursor: pointer;
}
</style>
