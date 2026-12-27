<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { resolvePanoramaSrc } from '@/composables/usePanoramaSrc'

type DeskItem = { id: string; label: string; title: string; description: string; action: string; to: string }

const DEG = Math.PI / 180
const EYE_Y = 1.56
const CAM_Z = 0.62
const TABLE_TOP = 0.78
const TABLE_W = 4.6
const TABLE_D = 1.7
const TABLE_Z = -0.62
const PLANK_COUNT = 6
const PLANK_GAP = 0.0045
const INITIAL_PITCH = -24 * DEG
const PANO_YAW = -72 * Math.PI / 180
const AWAY_ANGLE = 60 * DEG
const PITCH_LIMIT = 70 * DEG

const router = useRouter()
const canvasRef = ref<HTMLCanvasElement | null>(null)
const selected = ref<DeskItem | null>(null)
const hovered = ref('')
const ready = ref(false)
const failed = ref('')
const progress = ref(0)
const titleAway = ref(false)
const away = ref(false)
const items: DeskItem[] = [
  { id: 'portfolio', label: '作品集', title: '作品集', description: '翻開收錄在 Genart Studio 的生成藝術作品。', action: '瀏覽作品', to: '/profile' },
  { id: 'sketchbook', label: '草稿本', title: '草稿本', description: '看看創作過程，或從逐筆繪製開始自己的練習。', action: '進入逐筆繪製', to: '/lab/stroke-paint' },
  { id: 'letter', label: '手寫信', title: '關於這座工作室', description: '這裡收藏作品、創作筆記，以及一些正在進行的實驗。', action: '認識工作室', to: '/about' },
  { id: 'ink', label: '墨水瓶', title: '圖片解析', description: '從一張圖片裡，讀出它使用的生成提示詞。', action: '開始解析', to: '/analyze' },
]

let renderer: THREE.WebGLRenderer | null = null
let scene: THREE.Scene | null = null
let camera: THREE.PerspectiveCamera | null = null
let pano: THREE.Mesh | null = null
let frame = 0
let observer: ResizeObserver | null = null
let disposed = false
let narrow = false
let yaw = 0
let pitch = INITIAL_PITCH
let titleTimer = 0
let returnAnim: { fromYaw: number; fromPitch: number; start: number } | null = null
const abort = new AbortController()
const disposables: { dispose: () => void }[] = []
const pickables: THREE.Mesh[] = []
const emissiveState = new Map<THREE.MeshStandardMaterial, { color: THREE.Color; intensity: number }>()
const raycaster = new THREE.Raycaster()
const pointer = new THREE.Vector2()
const drag = { active: false, x: 0, y: 0, yaw: 0, pitch: 0, moved: 0 }
const homeForward = new THREE.Vector3()
const viewForward = new THREE.Vector3()

function track<T extends { dispose: () => void }>(value: T) {
  disposables.push(value)
  return value
}

function reducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function canvas2d(width: number, height: number) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) {
    throw new Error('無法建立木紋畫布')
  }
  return context
}

function makeMap(canvas: HTMLCanvasElement, colorSpace: THREE.ColorSpace, anisotropy: number) {
  const map = track(new THREE.CanvasTexture(canvas))
  map.colorSpace = colorSpace
  map.wrapS = THREE.ClampToEdgeWrapping
  map.wrapT = THREE.ClampToEdgeWrapping
  map.anisotropy = anisotropy
  map.needsUpdate = true
  return map
}

function woodTextures(anisotropy: number) {
  const width = 4096
  const height = 2048
  const albedoCtx = canvas2d(width, height)
  const roughCtx = canvas2d(width, height)
  const bumpCtx = canvas2d(width, height)
  const bands = ['#6e4b34', '#7b5640', '#65462f', '#74523c', '#6a4832', '#7e5a42']
  const bandH = height / PLANK_COUNT
  roughCtx.fillStyle = '#8c8c8c'
  roughCtx.fillRect(0, 0, width, height)
  bumpCtx.fillStyle = '#808080'
  bumpCtx.fillRect(0, 0, width, height)
  for (let band = 0; band < PLANK_COUNT; band += 1) {
    albedoCtx.fillStyle = bands[band] ?? '#6e4b34'
    albedoCtx.fillRect(0, band * bandH, width, bandH + 1)
  }
  for (let line = 0; line < 520; line += 1) {
    const y0 = Math.random() * height
    const amp = 1.5 + Math.random() * 7
    const freq = 0.0012 + Math.random() * 0.0035
    const phase = Math.random() * Math.PI * 2
    const dark = Math.random() > 0.45
    albedoCtx.beginPath()
    albedoCtx.strokeStyle = dark ? 'rgba(48,28,16,0.22)' : 'rgba(196,154,112,0.16)'
    albedoCtx.lineWidth = Math.random() * 2.4 + 0.35
    for (let x = 0; x <= width; x += 12) {
      const y = y0 + Math.sin(x * freq + phase) * amp + Math.sin(x * freq * 0.31 + phase) * amp * 0.35
      if (x === 0) {
        albedoCtx.moveTo(x, y)
      } else {
        albedoCtx.lineTo(x, y)
      }
    }
    albedoCtx.stroke()
    bumpCtx.beginPath()
    bumpCtx.strokeStyle = dark ? 'rgba(0,0,0,0.16)' : 'rgba(255,255,255,0.1)'
    bumpCtx.lineWidth = albedoCtx.lineWidth
    bumpCtx.stroke()
  }
  for (let knot = 0; knot < 8; knot += 1) {
    const x = width * (0.08 + Math.random() * 0.84)
    const y = height * (0.08 + Math.random() * 0.84)
    const radius = 14 + Math.random() * 28
    const shade = albedoCtx.createRadialGradient(x, y, radius * 0.15, x, y, radius * 1.7)
    shade.addColorStop(0, 'rgba(52,30,16,0.72)')
    shade.addColorStop(0.45, 'rgba(92,58,34,0.28)')
    shade.addColorStop(1, 'rgba(92,58,34,0)')
    albedoCtx.fillStyle = shade
    albedoCtx.beginPath()
    albedoCtx.ellipse(x, y, radius * 1.7, radius, Math.random() * Math.PI, 0, Math.PI * 2)
    albedoCtx.fill()
    bumpCtx.fillStyle = 'rgba(0,0,0,0.28)'
    bumpCtx.beginPath()
    bumpCtx.ellipse(x, y, radius * 1.2, radius * 0.7, 0, 0, Math.PI * 2)
    bumpCtx.fill()
  }
  for (let seam = 1; seam < PLANK_COUNT; seam += 1) {
    const y = seam * bandH
    albedoCtx.fillStyle = 'rgba(32,18,10,0.72)'
    albedoCtx.fillRect(0, y - 2, width, 4)
    albedoCtx.fillStyle = 'rgba(214,176,136,0.22)'
    albedoCtx.fillRect(0, y + 2, width, 1.5)
    roughCtx.fillStyle = 'rgba(255,255,255,0.55)'
    roughCtx.fillRect(0, y - 3, width, 7)
    bumpCtx.fillStyle = 'rgba(0,0,0,0.85)'
    bumpCtx.fillRect(0, y - 2, width, 4)
  }
  const endCtx = canvas2d(1024, 1024)
  endCtx.fillStyle = '#6a4832'
  endCtx.fillRect(0, 0, 1024, 1024)
  for (let ring = 0; ring < 46; ring += 1) {
    endCtx.strokeStyle = ring % 2 ? 'rgba(46,26,14,0.28)' : 'rgba(168,124,86,0.18)'
    endCtx.lineWidth = 2 + (ring % 5)
    endCtx.beginPath()
    endCtx.ellipse(512, 512, 18 + ring * 16, 14 + ring * 13, 0.2, 0, Math.PI * 2)
    endCtx.stroke()
  }
  const albedo = makeMap(albedoCtx.canvas, THREE.SRGBColorSpace, anisotropy)
  const rough = makeMap(roughCtx.canvas, THREE.NoColorSpace, anisotropy)
  const bump = makeMap(bumpCtx.canvas, THREE.NoColorSpace, anisotropy)
  const end = makeMap(endCtx.canvas, THREE.SRGBColorSpace, anisotropy)
  return { albedo, rough, bump, end }
}

function sliceMap(source: THREE.Texture, index: number) {
  const map = track(source.clone())
  map.repeat.set(1, 1 / PLANK_COUNT)
  map.offset.set(0, index / PLANK_COUNT)
  map.needsUpdate = true
  return map
}

function tagPick(object: THREE.Object3D, id: string) {
  object.traverse((child) => {
    child.userData.itemId = id
    if (child instanceof THREE.Mesh) {
      pickables.push(child)
    }
  })
}

function contactShadow(texture: THREE.Texture, parent: THREE.Object3D, x: number, z: number, width: number, depth: number) {
  const mesh = new THREE.Mesh(
    track(new THREE.PlaneGeometry(width, depth)),
    track(new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, toneMapped: false })),
  )
  mesh.rotation.x = -Math.PI / 2
  mesh.position.set(x, TABLE_TOP + 0.003, z)
  mesh.renderOrder = 2
  parent.add(mesh)
}

function coverTexture(title: string, subtitle: string, background: string, ink: string) {
  const context = canvas2d(1024, 1024)
  context.fillStyle = background
  context.fillRect(0, 0, 1024, 1024)
  context.strokeStyle = ink
  context.globalAlpha = 0.35
  context.lineWidth = 3
  context.strokeRect(64, 64, 896, 896)
  context.globalAlpha = 1
  context.fillStyle = ink
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.font = '600 132px "Noto Serif TC", Georgia, serif'
  context.fillText(title, 512, 430)
  context.font = '500 42px "Noto Serif TC", Georgia, serif'
  context.fillText(subtitle, 512, 560)
  return context.canvas
}

function addBook(
  parent: THREE.Object3D,
  shadow: THREE.Texture,
  id: string,
  x: number,
  z: number,
  rotation: number,
  width: number,
  depth: number,
  height: number,
  color: string,
  title: string,
  subtitle: string,
  ink: string,
) {
  const group = new THREE.Group()
  group.position.set(x, TABLE_TOP + height / 2, z)
  group.rotation.y = rotation
  const pages = new THREE.Mesh(
    track(new THREE.BoxGeometry(width * 0.9, height * 0.72, depth * 0.9)),
    track(new THREE.MeshStandardMaterial({ color: '#efe2cc', roughness: 0.9 })),
  )
  pages.castShadow = true
  pages.receiveShadow = true
  const cover = new THREE.Mesh(
    track(new RoundedBoxGeometry(width, height, depth, 2, 0.008)),
    track(new THREE.MeshStandardMaterial({ color, roughness: 0.72 })),
  )
  cover.castShadow = true
  cover.receiveShadow = true
  const face = new THREE.Mesh(
    track(new THREE.PlaneGeometry(width * 0.84, depth * 0.68)),
    track(new THREE.MeshStandardMaterial({
      map: makeMap(coverTexture(title, subtitle, color, ink), THREE.SRGBColorSpace, 8),
      roughness: 0.68,
    })),
  )
  face.rotation.x = -Math.PI / 2
  face.position.y = height / 2 + 0.0015
  const spine = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.014, height * 0.98, depth * 0.98)),
    track(new THREE.MeshStandardMaterial({ color, roughness: 0.64 })),
  )
  spine.position.x = -width / 2
  spine.castShadow = true
  group.add(pages, cover, face, spine)
  tagPick(group, id)
  parent.add(group)
  contactShadow(shadow, parent, x, z, width * 1.15, depth * 1.15)
}

function buildDesk(anisotropy: number) {
  const wood = woodTextures(anisotropy)
  const desk = new THREE.Group()
  desk.position.set(0, 0, TABLE_Z)
  const plankDepth = (TABLE_D - (PLANK_COUNT - 1) * PLANK_GAP) / PLANK_COUNT
  const plankGeo = track(new RoundedBoxGeometry(TABLE_W - 0.04, 0.09, plankDepth, 2, 0.016))
  const lifts = [0.0018, 0, 0.0022, 0.0004, 0.0016, 0.0002]
  const roughness = [0.52, 0.58, 0.48, 0.61, 0.54, 0.57]
  const tint = ['#ffffff', '#f6e7d6', '#fff9f3', '#ead9c6', '#fff4e8', '#f3e2d0']
  for (let index = 0; index < PLANK_COUNT; index += 1) {
    const material = track(new THREE.MeshStandardMaterial({
      map: sliceMap(wood.albedo, index),
      roughnessMap: sliceMap(wood.rough, index),
      bumpMap: sliceMap(wood.bump, index),
      bumpScale: 0.012,
      color: tint[index] ?? '#ffffff',
      roughness: roughness[index] ?? 0.55,
    }))
    const plank = new THREE.Mesh(plankGeo, material)
    const z = -TABLE_D / 2 + plankDepth / 2 + index * (plankDepth + PLANK_GAP)
    plank.position.set(0, TABLE_TOP - 0.045 + (lifts[index] ?? 0), z)
    plank.castShadow = true
    plank.receiveShadow = true
    desk.add(plank)
  }
  const endMat = track(new THREE.MeshStandardMaterial({ map: wood.end, roughness: 0.6, color: '#6d4c36' }))
  for (const side of [-1, 1]) {
    const cap = new THREE.Mesh(track(new THREE.PlaneGeometry(TABLE_D * 0.96, 0.078)), endMat)
    cap.position.set(side * (TABLE_W / 2 + 0.001), TABLE_TOP - 0.045, 0)
    cap.rotation.y = side * Math.PI / 2
    cap.receiveShadow = true
    desk.add(cap)
  }
  const apron = new THREE.Mesh(
    track(new THREE.BoxGeometry(TABLE_W - 0.18, 0.12, TABLE_D - 0.16)),
    track(new THREE.MeshStandardMaterial({ color: '#5c4030', roughness: 0.68 })),
  )
  apron.position.y = TABLE_TOP - 0.15
  apron.castShadow = true
  apron.receiveShadow = true
  desk.add(apron)
  const legPoints = [
    new THREE.Vector2(0.055, 0),
    new THREE.Vector2(0.07, 0.04),
    new THREE.Vector2(0.042, 0.1),
    new THREE.Vector2(0.074, 0.16),
    new THREE.Vector2(0.036, 0.28),
    new THREE.Vector2(0.031, 0.48),
    new THREE.Vector2(0.052, 0.54),
  ]
  const legGeo = track(new THREE.LatheGeometry(legPoints, 18))
  const legMat = track(new THREE.MeshStandardMaterial({ color: '#5a3e2e', roughness: 0.62 }))
  const legTop = TABLE_TOP - 0.2
  legGeo.scale(1, legTop / 0.54, 1)
  for (const x of [-1, 1]) {
    for (const z of [-1, 1]) {
      const leg = new THREE.Mesh(legGeo, legMat)
      leg.position.set(x * (TABLE_W / 2 - 0.22), 0, z * (TABLE_D / 2 - 0.16))
      leg.castShadow = true
      desk.add(leg)
    }
  }
  return desk
}

function addProps(desk: THREE.Object3D, anisotropy: number) {
  const shadowCtx = canvas2d(256, 256)
  const gradient = shadowCtx.createRadialGradient(128, 128, 16, 128, 128, 120)
  gradient.addColorStop(0, 'rgba(40,24,12,0.48)')
  gradient.addColorStop(1, 'rgba(40,24,12,0)')
  shadowCtx.fillStyle = gradient
  shadowCtx.fillRect(0, 0, 256, 256)
  const shadow = makeMap(shadowCtx.canvas, THREE.SRGBColorSpace, anisotropy)
  addBook(desk, shadow, 'portfolio', -0.22, 0.08, -0.14, 0.46, 0.58, 0.07, '#1f3d36', 'GENART', 'SELECTED WORKS', '#f4ead8')
  addBook(desk, shadow, 'sketchbook', 0.2, 0.02, 0.16, 0.5, 0.38, 0.062, '#8d4030', '草稿與練習', 'STUDIO NOTES', '#f7efe4')
  addBook(desk, shadow, 'letter', 0.46, 0.1, -0.08, 0.4, 0.5, 0.058, '#c8b48f', '給讀者的一封信', 'A NOTE', '#3c2c1e')
  const ink = new THREE.Group()
  ink.position.set(0.7, TABLE_TOP, 0.16)
  const glass = track(new THREE.MeshPhysicalMaterial({
    color: '#1d3533',
    roughness: 0.18,
    metalness: 0.04,
    transmission: 0.25,
    thickness: 0.08,
    transparent: true,
    opacity: 0.94,
  }))
  const bottle = new THREE.Mesh(track(new THREE.CylinderGeometry(0.055, 0.072, 0.16, 28)), glass)
  bottle.position.y = 0.08
  bottle.castShadow = true
  const neck = new THREE.Mesh(track(new THREE.CylinderGeometry(0.03, 0.038, 0.05, 24)), glass)
  neck.position.y = 0.18
  const stopper = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.04, 0.04, 0.028, 24)),
    track(new THREE.MeshStandardMaterial({ color: '#b08a52', metalness: 0.55, roughness: 0.34 })),
  )
  stopper.position.y = 0.214
  ink.add(bottle, neck, stopper)
  tagPick(ink, 'ink')
  desk.add(ink)
  contactShadow(shadow, desk, 0.7, 0.16, 0.24, 0.24)

  const brass = track(new THREE.MeshStandardMaterial({ color: '#b08a56', metalness: 0.72, roughness: 0.32 }))
  const lamp = new THREE.Group()
  lamp.position.set(-0.5, TABLE_TOP, 0.04)
  const base = new THREE.Mesh(track(new THREE.CylinderGeometry(0.13, 0.16, 0.03, 28)), brass)
  base.position.y = 0.015
  base.castShadow = true
  const stem = new THREE.Mesh(track(new THREE.CylinderGeometry(0.018, 0.022, 0.42, 16)), brass)
  stem.position.y = 0.24
  stem.castShadow = true
  const shadeMat = track(new THREE.MeshStandardMaterial({ color: '#3a322c', roughness: 0.74, side: THREE.DoubleSide }))
  const shade = new THREE.Mesh(track(new THREE.CylinderGeometry(0.13, 0.2, 0.16, 32, 1, true)), shadeMat)
  shade.position.y = 0.54
  shade.castShadow = true
  const shadeTop = new THREE.Mesh(track(new THREE.RingGeometry(0.02, 0.13, 28)), shadeMat)
  shadeTop.rotation.x = -Math.PI / 2
  shadeTop.position.y = 0.62
  const bulb = new THREE.Mesh(
    track(new THREE.SphereGeometry(0.05, 18, 14)),
    track(new THREE.MeshStandardMaterial({ color: '#ffe1b8', emissive: '#ffb15c', emissiveIntensity: 1.6, roughness: 0.35 })),
  )
  bulb.position.y = 0.44
  const glow = new THREE.PointLight('#ffc48a', 4.5, 2.6, 2)
  glow.position.copy(bulb.position)
  lamp.add(base, stem, shade, shadeTop, bulb, glow)
  desk.add(lamp)
  contactShadow(shadow, desk, -0.5, 0.04, 0.38, 0.34)

  const pencil = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.008, 0.008, 0.28, 12)),
    track(new THREE.MeshStandardMaterial({ color: '#2d3a38', roughness: 0.45, metalness: 0.2 })),
  )
  pencil.position.set(0.34, TABLE_TOP + 0.012, 0.32)
  pencil.rotation.z = Math.PI / 2
  pencil.rotation.y = 0.4
  pencil.castShadow = true
  const tip = new THREE.Mesh(
    track(new THREE.ConeGeometry(0.008, 0.03, 12)),
    track(new THREE.MeshStandardMaterial({ color: '#d9b07a', roughness: 0.4 })),
  )
  tip.position.set(0.49, TABLE_TOP + 0.012, 0.38)
  tip.rotation.z = -Math.PI / 2
  tip.rotation.y = 0.4
  desk.add(pencil, tip)
  const cup = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.055, 0.048, 0.07, 28)),
    track(new THREE.MeshStandardMaterial({ color: '#e4d5c0', roughness: 0.42 })),
  )
  cup.position.set(-0.4, TABLE_TOP + 0.04, 0.3)
  cup.castShadow = true
  cup.receiveShadow = true
  const coffee = new THREE.Mesh(
    track(new THREE.CircleGeometry(0.046, 24)),
    track(new THREE.MeshStandardMaterial({ color: '#4a301c', roughness: 0.35 })),
  )
  coffee.rotation.x = -Math.PI / 2
  coffee.position.set(-0.4, TABLE_TOP + 0.078, 0.3)
  desk.add(cup, coffee)
  contactShadow(shadow, desk, -0.4, 0.3, 0.16, 0.16)
}

function placeForward(out: THREE.Vector3, nextYaw: number, nextPitch: number) {
  const cp = Math.cos(nextPitch)
  const sp = Math.sin(nextPitch)
  const cy = Math.cos(nextYaw)
  const sy = Math.sin(nextYaw)
  out.set(-cp * sy, sp, -cp * cy)
}

function applyView() {
  if (!camera || !pano || !canvasRef.value) {
    return
  }
  narrow = canvasRef.value.clientWidth < 760
  camera.fov = narrow ? 108 : 88
  camera.position.set(0, EYE_Y, narrow ? 0.16 : CAM_Z)
  camera.rotation.order = 'YXZ'
  camera.rotation.y = yaw
  camera.rotation.x = pitch
  camera.updateProjectionMatrix()
  pano.position.copy(camera.position)
  placeForward(viewForward, yaw, pitch)
  placeForward(homeForward, 0, INITIAL_PITCH)
  const gap = Math.acos(THREE.MathUtils.clamp(viewForward.dot(homeForward), -1, 1))
  if ((gap > AWAY_ANGLE) !== away.value) {
    away.value = gap > AWAY_ANGLE
  }
}

function resize() {
  if (!renderer || !camera || !canvasRef.value) {
    return
  }
  const width = Math.max(1, canvasRef.value.clientWidth)
  const height = Math.max(1, canvasRef.value.clientHeight)
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.setSize(width, height, false)
  camera.aspect = width / height
  applyView()
}

function pick(event: PointerEvent) {
  if (!camera || !canvasRef.value) {
    return null
  }
  const bounds = canvasRef.value.getBoundingClientRect()
  pointer.set(((event.clientX - bounds.left) / bounds.width) * 2 - 1, -((event.clientY - bounds.top) / bounds.height) * 2 + 1)
  raycaster.setFromCamera(pointer, camera)
  const hit = raycaster.intersectObjects(pickables, false)[0]?.object
  return typeof hit?.userData.itemId === 'string' ? hit.userData.itemId : null
}

function paintHover(id: string) {
  for (const mesh of pickables) {
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
    const on = mesh.userData.itemId === id
    for (const material of materials) {
      if (!(material instanceof THREE.MeshStandardMaterial)) {
        continue
      }
      let saved = emissiveState.get(material)
      if (!saved) {
        saved = { color: material.emissive.clone(), intensity: material.emissiveIntensity }
        emissiveState.set(material, saved)
      }
      if (on) {
        material.emissive.set(0x8a5a32)
        material.emissiveIntensity = Math.max(saved.intensity, 0.28)
      } else {
        material.emissive.copy(saved.color)
        material.emissiveIntensity = saved.intensity
      }
    }
  }
}

function onDown(event: PointerEvent) {
  drag.active = true
  drag.x = event.clientX
  drag.y = event.clientY
  drag.yaw = yaw
  drag.pitch = pitch
  drag.moved = 0
  returnAnim = null
  try {
    canvasRef.value?.setPointerCapture(event.pointerId)
  } catch {
    // Pointer capture is unavailable for a synthetic event.
  }
}

function onMove(event: PointerEvent) {
  if (!camera || !canvasRef.value) {
    return
  }
  if (drag.active) {
    const dx = event.clientX - drag.x
    const dy = event.clientY - drag.y
    drag.moved = Math.hypot(dx, dy)
    const width = Math.max(1, canvasRef.value.clientWidth)
    const scale = camera.fov * DEG
    yaw = drag.yaw - (dx / width) * scale
    pitch = THREE.MathUtils.clamp(drag.pitch - (dy / width) * scale * 0.85, -PITCH_LIMIT, PITCH_LIMIT)
    return
  }
  const id = pick(event) || ''
  if (id !== hovered.value) {
    hovered.value = id
    paintHover(id)
  }
}

function onUp(event: PointerEvent) {
  const click = drag.active && drag.moved < 6
  drag.active = false
  if (!click) {
    return
  }
  const id = pick(event)
  selected.value = items.find((item) => item.id === id) || null
}

function returnToDesk() {
  if (reducedMotion()) {
    yaw = 0
    pitch = INITIAL_PITCH
    returnAnim = null
    return
  }
  returnAnim = { fromYaw: yaw, fromPitch: pitch, start: performance.now() }
}

function stepReturn(now: number) {
  if (!returnAnim) {
    return
  }
  const t = Math.min(1, (now - returnAnim.start) / 800)
  const eased = 1 - (1 - t) ** 3
  let delta = -returnAnim.fromYaw
  while (delta > Math.PI) {
    delta -= Math.PI * 2
  }
  while (delta < -Math.PI) {
    delta += Math.PI * 2
  }
  yaw = returnAnim.fromYaw + delta * eased
  pitch = returnAnim.fromPitch + (INITIAL_PITCH - returnAnim.fromPitch) * eased
  if (t >= 1) {
    returnAnim = null
  }
}

function openItem() {
  if (selected.value) {
    void router.push(selected.value.to)
  }
}

async function loadImage(url: string) {
  const response = await fetch(url, { signal: abort.signal })
  if (!response.ok || !response.body) {
    throw new Error('環景圖沒有載入')
  }
  const total = Number(response.headers.get('content-length') || 0)
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let loaded = 0
  while (!disposed) {
    const step = await reader.read()
    if (step.done) {
      break
    }
    chunks.push(step.value)
    loaded += step.value.length
    progress.value = total > 0 ? Math.min(0.92, loaded / total) : Math.min(0.92, progress.value + 0.08)
  }
  const blob = new Blob(chunks as BlobPart[])
  const image = new Image()
  const objectUrl = URL.createObjectURL(blob)
  image.src = objectUrl
  await image.decode()
  URL.revokeObjectURL(objectUrl)
  return image
}

function panoramaCanvas(image: HTMLImageElement, maxSize: number) {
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
  const context = canvas2d(width, height)
  context.drawImage(image, 0, 0, width, height)
  return context.canvas
}

async function boot() {
  const canvas = canvasRef.value
  if (!canvas || disposed) {
    return
  }
  failed.value = ''
  ready.value = false
  progress.value = 0.04
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.08
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  renderer.setClearColor(0xc4a882, 1)
  scene = new THREE.Scene()
  camera = new THREE.PerspectiveCamera(55, 1, 0.05, 200)
  const anisotropy = renderer.capabilities.getMaxAnisotropy()
  const desk = buildDesk(anisotropy)
  addProps(desk, anisotropy)
  scene.add(desk)
  scene.add(new THREE.HemisphereLight('#ffe4c4', '#6d4c38', 0.92))
  const key = new THREE.DirectionalLight('#ffd2a4', 2.35)
  key.position.set(0.35, 3.6, TABLE_Z - 4.2)
  key.target.position.set(0, TABLE_TOP, TABLE_Z)
  key.castShadow = true
  key.shadow.mapSize.set(2048, 2048)
  key.shadow.camera.near = 0.4
  key.shadow.camera.far = 14
  key.shadow.camera.left = -4
  key.shadow.camera.right = 4
  key.shadow.camera.top = 4
  key.shadow.camera.bottom = -4
  key.shadow.bias = -0.00025
  key.shadow.normalBias = 0.03
  scene.add(key, key.target)
  const shell = track(new THREE.SphereGeometry(48, 64, 40))
  shell.scale(-1, 1, 1)
  const panoMaterial = track(new THREE.MeshBasicMaterial({ color: 0xc4a882 }))
  pano = new THREE.Mesh(shell, panoMaterial)
  pano.rotation.y = PANO_YAW
  scene.add(pano)
  resize()
  observer = new ResizeObserver(resize)
  observer.observe(canvas)
  const tick = (now: number) => {
    if (disposed || !renderer || !scene || !camera) {
      return
    }
    stepReturn(now)
    applyView()
    renderer.render(scene, camera)
    frame = requestAnimationFrame(tick)
  }
  frame = requestAnimationFrame(tick)
  try {
    const source = await resolvePanoramaSrc()
    const image = await loadImage(source)
    if (disposed || !renderer) {
      return
    }
    const sheet = panoramaCanvas(image, renderer.capabilities.maxTextureSize)
    const texture = makeMap(sheet, THREE.SRGBColorSpace, anisotropy)
    panoMaterial.map = texture
    panoMaterial.color.set(0xffffff)
    panoMaterial.needsUpdate = true
    progress.value = 1
    ready.value = true
    titleTimer = window.setTimeout(() => {
      titleAway.value = true
    }, reducedMotion() ? 0 : 2500)
  } catch (error) {
    if (disposed || (error instanceof DOMException && error.name === 'AbortError')) {
      return
    }
    failed.value = '環景圖沒有載入。'
  }
}

function retry() {
  disposeScene()
  void boot()
}

function disposeScene() {
  cancelAnimationFrame(frame)
  observer?.disconnect()
  observer = null
  window.clearTimeout(titleTimer)
  pickables.length = 0
  emissiveState.clear()
  for (const item of disposables) {
    item.dispose()
  }
  disposables.length = 0
  renderer?.dispose()
  renderer = null
  scene = null
  camera = null
  pano = null
}

function onLeave() {
  if (drag.active) {
    return
  }
  hovered.value = ''
  paintHover('')
}

onMounted(() => {
  void boot()
})

onUnmounted(() => {
  disposed = true
  abort.abort()
  disposeScene()
})
</script>

<template>
  <section class="desk-world" aria-label="第一人稱創作桌面">
    <canvas
      ref="canvasRef"
      class="desk-canvas"
      :class="{ hovering: hovered, ready }"
      @pointerdown="onDown"
      @pointermove="onMove"
      @pointerup="onUp"
      @pointercancel="onUp"
      @pointerleave="onLeave"
    />
    <div v-if="!ready" class="boot">
      <p class="boot-kicker">GENART STUDIO</p>
      <h1>創作桌</h1>
      <p v-if="failed" class="boot-error">{{ failed }}</p>
      <button v-if="failed" class="retry" type="button" @click="retry">重試</button>
      <p v-else class="boot-status"><span class="breath" />正在鋪開溫室圖書館　{{ Math.round(progress * 100) }}%</p>
    </div>
    <div class="topline">
      <RouterLink class="back" to="/" aria-label="回到圖書館">← <span>回到圖書館</span></RouterLink>
      <div class="hint"><span class="hint-dot"></span>拖曳環顧桌面　·　點選物件開啟</div>
    </div>
    <div class="scene-title" :class="{ away: titleAway }"><span>GENART STUDIO</span><h1>創作桌</h1></div>
    <button v-if="away && ready" class="return" type="button" @click="returnToDesk">回到桌前</button>
    <div class="object-labels" aria-label="可互動的桌面物件">
      <button v-for="item in items" :key="item.id" type="button" :class="{ active: selected?.id === item.id }" @click="selected = item">{{ item.label }}<span>↗</span></button>
    </div>
    <Transition name="card">
      <aside v-if="selected" class="item-card" aria-live="polite">
        <button class="close" type="button" aria-label="關閉" @click="selected = null">×</button>
        <span class="eyebrow">ON THE DESK</span><h2>{{ selected.title }}</h2><p>{{ selected.description }}</p>
        <button class="open-action" type="button" @click="openItem">{{ selected.action }}<span>↗</span></button>
      </aside>
    </Transition>
    <div class="bottom-note">一張桌子，幾段正在發生的創作</div>
  </section>
</template>

<style scoped>
.desk-world { position: relative; width: 100%; height: 100svh; min-height: 520px; overflow: hidden; color: #f1e5cf; background: #e7d3b4; font-family: inherit; }
.desk-canvas { position: absolute; inset: 0; width: 100%; height: 100%; touch-action: none; cursor: grab; opacity: 0; }
.desk-canvas.ready { opacity: 1; transition: opacity .6s ease; }
.desk-canvas:active { cursor: grabbing; }
.desk-canvas.hovering { cursor: pointer; }
.boot { position: absolute; inset: 0; z-index: 4; display: grid; place-content: center; gap: 10px; background: #e7d3b4; color: #3c2c1e; text-align: center; }
.boot h1, .scene-title h1, .item-card h2 { font-family: 'Noto Serif TC', Georgia, serif; font-weight: 500; }
.boot h1 { margin: 0; font-size: 36px; letter-spacing: .18em; }
.boot-kicker, .scene-title span, .eyebrow { color: #8a6234; letter-spacing: .24em; font-size: 11px; }
.boot-status, .boot-error { color: #5c4634; }
.breath { display: inline-block; width: 8px; height: 8px; margin-right: 8px; border-radius: 50%; background: #8a6234; animation: breath 1.6s ease-in-out infinite; }
.retry { justify-self: center; border: 0; border-radius: 999px; padding: 10px 18px; background: #8a6234; color: #f6efe4; cursor: pointer; }
.topline { position: absolute; z-index: 2; inset: 24px 30px auto; display: flex; align-items: center; justify-content: space-between; pointer-events: none; }
.back, .hint, .return, .object-labels button { border: 1px solid rgba(238, 218, 184, .45); background: rgba(28, 20, 14, .62); color: #f6efe4; backdrop-filter: blur(12px); }
.back { pointer-events: auto; display: flex; align-items: center; gap: 10px; padding: 10px 15px; border-radius: 999px; font-size: 14px; }
.hint { pointer-events: auto; padding: 9px 15px; border-radius: 999px; color: #f3e6d2; font-size: 12px; letter-spacing: .04em; }
.hint-dot { display: inline-block; width: 7px; height: 7px; margin-right: 9px; border-radius: 50%; background: #e0b56a; box-shadow: 0 0 12px #e0b56a; }
.scene-title { position: absolute; top: 12%; left: 50%; transform: translateX(-50%); text-align: center; pointer-events: none; text-shadow: 0 2px 16px rgba(20, 12, 6, .72); transition: opacity .6s ease; }
.scene-title.away { opacity: 0; }
.scene-title h1 { margin-top: 5px; color: #f6efe4; font-size: clamp(25px, 3vw, 38px); letter-spacing: .18em; }
.return { position: absolute; left: 50%; bottom: 108px; z-index: 3; transform: translateX(-50%); border-radius: 999px; padding: 10px 18px; cursor: pointer; }
.object-labels { position: absolute; right: 30px; bottom: 34px; display: flex; gap: 8px; }
.object-labels button { display: flex; gap: 15px; align-items: center; border-radius: 999px; padding: 9px 14px; cursor: pointer; font-size: 13px; transition: background .18s ease, transform .18s ease; }
.object-labels button:hover, .object-labels button.active { background: rgba(123, 83, 48, .82); transform: translateY(-2px); }
.object-labels button span { color: #e0b56a; }
.item-card { position: absolute; right: 30px; top: 50%; width: min(340px, calc(100vw - 40px)); padding: 25px; border: 1px solid rgba(238, 218, 184, .45); border-radius: 16px; background: rgba(24, 18, 14, .9); box-shadow: 0 20px 70px rgba(0, 0, 0, .28); backdrop-filter: blur(18px); transform: translateY(-38%); }
.item-card h2 { margin-top: 12px; color: #f6efe4; font-size: 25px; }
.item-card p { margin-top: 8px; color: #e4d7c4; font-size: 14px; line-height: 1.8; }
.close { position: absolute; top: 14px; right: 16px; border: 0; background: none; color: #f0e4d0; font-size: 24px; cursor: pointer; }
.open-action { display: flex; width: 100%; justify-content: space-between; margin-top: 22px; border: 0; border-radius: 9px; padding: 12px 15px; background: #d0ab75; color: #28241d; font-size: 14px; font-weight: 600; cursor: pointer; }
.bottom-note { position: absolute; left: 30px; bottom: 35px; color: #f6efe4; font-size: 12px; letter-spacing: .09em; pointer-events: none; text-shadow: 0 2px 10px rgba(20, 12, 6, .8); }
.card-enter-active, .card-leave-active { transition: opacity .26s ease, transform .26s ease; }
.card-enter-from, .card-leave-to { opacity: 0; transform: translateY(calc(-38% + 12px)); }
@keyframes breath { 50% { opacity: .35; transform: scale(.8); } }
@media (max-width: 700px) {
  .topline { inset: 14px 14px auto; }
  .hint { font-size: 0; padding: 12px; }
  .hint-dot { margin: 0; }
  .scene-title { top: 11%; }
  .object-labels { right: 12px; left: 12px; bottom: 16px; justify-content: center; flex-wrap: wrap; }
  .object-labels button { padding: 8px 12px; font-size: 12px; }
  .bottom-note { display: none; }
  .return { bottom: 132px; }
  .item-card { top: auto; right: 12px; bottom: 78px; left: 12px; width: auto; transform: none; }
  .card-enter-from, .card-leave-to { transform: translateY(12px); }
}
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { transition-duration: .01ms !important; animation-duration: .01ms !important; }
}
</style>
