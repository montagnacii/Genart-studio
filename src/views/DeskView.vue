<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import * as THREE from 'three'

type DeskItem = { id: string; label: string; title: string; description: string; action: string; to: string }

const router = useRouter()
const canvasRef = ref<HTMLCanvasElement | null>(null)
const selected = ref<DeskItem | null>(null)
const hovered = ref('')
const items: DeskItem[] = [
  { id: 'portfolio', label: '作品集', title: '作品集', description: '翻開收錄在 Genart Studio 的生成藝術作品。', action: '瀏覽作品', to: '/gallery' },
  { id: 'sketchbook', label: '草稿本', title: '草稿本', description: '看看創作過程，或從逐筆繪製開始自己的練習。', action: '進入逐筆繪製', to: '/lab/stroke-paint' },
  { id: 'letter', label: '手寫信', title: '關於這座工作室', description: '這裡收藏作品、創作筆記，以及一些正在進行的實驗。', action: '認識工作室', to: '/about' },
  { id: 'ink', label: '墨水瓶', title: '圖片解析', description: '從一張圖片裡，讀出它使用的生成提示詞。', action: '開始解析', to: '/analyze' },
]

let renderer: THREE.WebGLRenderer | null = null
let scene: THREE.Scene | null = null
let camera: THREE.PerspectiveCamera | null = null
let frame = 0
let observer: ResizeObserver | null = null
const pickables: THREE.Object3D[] = []
const raycaster = new THREE.Raycaster()
const pointer = new THREE.Vector2()
const drag = { active: false, x: 0, y: 0, yaw: 0, pitch: 0, moved: 0 }
let yaw = 0
let pitch = -0.12

function canvasTexture(draw: (ctx: CanvasRenderingContext2D) => void, width = 512, height = 512) {
  const canvas = document.createElement('canvas')
  canvas.width = width; canvas.height = height
  const ctx = canvas.getContext('2d')!
  draw(ctx)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

function makeTextTexture(title: string, subtitle: string, color: string) {
  return canvasTexture((ctx) => {
    ctx.fillStyle = color; ctx.fillRect(0, 0, 512, 512)
    ctx.fillStyle = 'rgba(255,245,220,.12)'; ctx.fillRect(24, 24, 464, 464)
    ctx.textAlign = 'center'; ctx.fillStyle = '#f5e7cb'
    ctx.font = '600 42px Georgia, serif'; ctx.fillText(title, 256, 225)
    ctx.fillStyle = '#d3b78c'; ctx.font = '20px sans-serif'; ctx.fillText(subtitle, 256, 270)
    ctx.strokeStyle = 'rgba(231,196,143,.5)'; ctx.lineWidth = 2
    ctx.beginPath(); ctx.moveTo(116, 304); ctx.lineTo(396, 304); ctx.stroke()
  })
}

function buildScene() {
  if (!canvasRef.value) return
  renderer = new THREE.WebGLRenderer({ canvas: canvasRef.value, antialias: true, alpha: false })
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75))
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.1
  scene = new THREE.Scene()
  scene.background = new THREE.Color('#18221d')
  scene.fog = new THREE.Fog('#18221d', 12, 25)
  camera = new THREE.PerspectiveCamera(42, 1, 0.1, 80)
  const ambient = new THREE.HemisphereLight('#f4dfb9', '#202019', 2.1); scene.add(ambient)
  const key = new THREE.DirectionalLight('#ffe2b0', 4.2); key.position.set(-4, 8, 3); key.castShadow = true; scene.add(key)
  const fill = new THREE.PointLight('#c5d4c1', 50, 14); fill.position.set(4, 4, -3); scene.add(fill)

  const wood = canvasTexture((ctx) => {
    ctx.fillStyle = '#66452d'; ctx.fillRect(0, 0, 512, 512)
    for (let i = 0; i < 90; i++) {
      const y = Math.random() * 512
      ctx.strokeStyle = i % 3 ? 'rgba(28,15,8,.16)' : 'rgba(226,175,112,.13)'
      ctx.lineWidth = Math.random() * 3 + 1; ctx.beginPath(); ctx.moveTo(0, y)
      ctx.bezierCurveTo(150, y - 20, 340, y + 24, 512, y + Math.random() * 10); ctx.stroke()
    }
  }, 1024, 512)
  const tabletop = new THREE.Mesh(new THREE.BoxGeometry(12, 0.36, 7.4), new THREE.MeshStandardMaterial({ map: wood, roughness: 0.72 }))
  tabletop.position.set(0, 0.78, -0.1); tabletop.receiveShadow = true; tabletop.castShadow = true; scene.add(tabletop)
  const apron = new THREE.Mesh(new THREE.BoxGeometry(11.5, 0.45, 6.9), new THREE.MeshStandardMaterial({ color: '#3b291d', roughness: 0.72 }))
  apron.position.set(0, 0.34, -0.1); scene.add(apron)
  for (const x of [-5.35, 5.35]) for (const z of [-3.05, 3.05]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.42, 2.1, 0.42), new THREE.MeshStandardMaterial({ color: '#35241a', roughness: 0.8 }))
    leg.position.set(x, -0.85, z); leg.castShadow = true; scene.add(leg)
  }
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(22, 11), new THREE.MeshStandardMaterial({ color: '#29352d', roughness: 1 }))
  wall.position.set(0, 3.7, -4.3); scene.add(wall)
  const windowFrame = new THREE.Mesh(new THREE.BoxGeometry(4.8, 3.6, 0.22), new THREE.MeshStandardMaterial({ color: '#3b2d20', roughness: 0.7 }))
  windowFrame.position.set(-0.15, 4, -4.05); scene.add(windowFrame)
  const windowGlow = new THREE.Mesh(new THREE.PlaneGeometry(4.35, 3.15), new THREE.MeshBasicMaterial({ color: '#a7b39b' }))
  windowGlow.position.set(-0.15, 4, -3.91); scene.add(windowGlow)
  for (const x of [-0.15, -1.6, 1.3]) { const bar = new THREE.Mesh(new THREE.BoxGeometry(0.07, 3.2, 0.06), new THREE.MeshStandardMaterial({ color: '#59412b' })); bar.position.set(x, 4, -3.84); scene.add(bar) }
  const crossbar = new THREE.Mesh(new THREE.BoxGeometry(4.45, 0.07, 0.06), new THREE.MeshStandardMaterial({ color: '#59412b' })); crossbar.position.set(-0.15, 4, -3.84); scene.add(crossbar)

  const makeItem = (id: string, x: number, z: number, w: number, d: number, color: string, title: string, sub: string, rotation = 0) => {
    const group = new THREE.Group(); group.position.set(x, 0.99, z); group.rotation.y = rotation; group.userData.itemId = id; scene!.add(group)
    const cover = new THREE.Mesh(new THREE.BoxGeometry(w, 0.11, d), new THREE.MeshStandardMaterial({ map: makeTextTexture(title, sub, color), roughness: 0.84 }))
    cover.castShadow = true; cover.receiveShadow = true; group.add(cover)
    const pages = new THREE.Mesh(new THREE.BoxGeometry(w * 0.94, 0.035, d * 0.94), new THREE.MeshStandardMaterial({ color: '#e4d5b9', roughness: 0.96 }))
    pages.position.y = -0.065; group.add(pages)
    pickables.push(cover, pages); return group
  }
  makeItem('portfolio', -2.15, -1.38, 1.58, 2.05, '#28433d', 'GENART', 'SELECTED WORKS', -0.08)
  const sketch = makeItem('sketchbook', 0.1, -1.25, 2.05, 1.72, '#a14f37', '草稿與練習', 'STUDIO NOTES', 0.11)
  // Open pages sit beside the sketchbook, like a working spread.
  const pageMaterial = new THREE.MeshStandardMaterial({ color: '#eee3ca', roughness: 0.96 })
  for (const side of [-1, 1]) {
    const page = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.025, 1.48), pageMaterial)
    page.position.set(0.1 + side * 0.46, 0.073, -1.25); page.rotation.y = side * -0.05; page.userData.itemId = 'sketchbook'; scene.add(page); pickables.push(page)
    const ruled = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.008, 0.008), new THREE.MeshBasicMaterial({ color: '#b4a58a' }))
    for (let i = 0; i < 5; i++) { const line = ruled.clone(); line.position.set(0.1 + side * 0.46, 0.09, -1.65 + i * 0.18); scene.add(line) }
  }
  void sketch
  makeItem('letter', 2.58, -1.52, 1.4, 1.7, '#7c6846', '給讀者的一封信', 'A NOTE FROM THE STUDIO', -0.12)
  const inkGroup = new THREE.Group(); inkGroup.position.set(3.72, 1.03, 0.08); inkGroup.userData.itemId = 'ink'; scene.add(inkGroup)
  const bottle = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, 0.62, 32), new THREE.MeshPhysicalMaterial({ color: '#203b3a', roughness: 0.22, metalness: 0.18, clearcoat: 0.8, transparent: true, opacity: 0.94 }))
  bottle.position.y = 0.3; bottle.castShadow = true; inkGroup.add(bottle)
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.17, 0.2, 24), new THREE.MeshStandardMaterial({ color: '#24302a', roughness: 0.3 })); neck.position.y = 0.7; inkGroup.add(neck)
  const stopper = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.12, 24), new THREE.MeshStandardMaterial({ color: '#aa8350', metalness: 0.55, roughness: 0.36 })); stopper.position.y = 0.86; inkGroup.add(stopper); pickables.push(bottle, neck, stopper)

  // Brass desk lamp and its warm pool of light.
  const brass = new THREE.MeshStandardMaterial({ color: '#ad8651', metalness: 0.68, roughness: 0.32 })
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.58, 0.11, 40), brass); base.position.set(-4.45, 1.03, -1.1); scene.add(base)
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.07, 1.15, 20), brass); stem.position.set(-4.45, 1.62, -1.1); stem.rotation.z = -0.2; scene.add(stem)
  const shade = new THREE.Mesh(new THREE.ConeGeometry(0.58, 0.48, 40, 1, true), brass); shade.position.set(-4.62, 2.17, -1.1); shade.rotation.z = Math.PI; scene.add(shade)
  const bulb = new THREE.PointLight('#ffd28b', 92, 6); bulb.position.set(-4.62, 2.05, -1.1); scene.add(bulb)
  const pen = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.035, 1.62, 16), new THREE.MeshStandardMaterial({ color: '#283937', metalness: 0.42, roughness: 0.3 }))
  pen.position.set(2.42, 1.02, 0.42); pen.rotation.z = 0.04; pen.rotation.x = Math.PI / 2; scene.add(pen)
  const penTip = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.18, 16), brass); penTip.position.set(2.42, 1.02, 1.29); penTip.rotation.x = -Math.PI / 2; scene.add(penTip)
  const coffee = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.31, 0.2, 40), new THREE.MeshStandardMaterial({ color: '#ddd3c1', roughness: 0.35 })); coffee.position.set(-2.1, 1.03, 1.05); scene.add(coffee)
  const coffeeTop = new THREE.Mesh(new THREE.CircleGeometry(0.29, 40), new THREE.MeshStandardMaterial({ color: '#50301d', roughness: 0.24 })); coffeeTop.rotation.x = -Math.PI / 2; coffeeTop.position.set(-2.1, 1.14, 1.05); scene.add(coffeeTop)

  camera.position.set(0, 5.6, 8.6); camera.lookAt(0, 1.15, -0.45)
  resize()
  observer = new ResizeObserver(resize); observer.observe(canvasRef.value)
  const animate = () => { frame = requestAnimationFrame(animate); if (camera && renderer && scene) { camera.position.set(Math.sin(yaw) * 8.6, 5.6 + pitch * 3, 8.6 * Math.cos(yaw)); camera.lookAt(0, 1.15 + pitch, -0.45); renderer.render(scene, camera) } }
  animate()
}

function resize() {
  if (!renderer || !camera || !canvasRef.value) return
  const { clientWidth: width, clientHeight: height } = canvasRef.value
  renderer.setSize(width, height, false); camera.aspect = width / Math.max(1, height); camera.updateProjectionMatrix()
}
function pick(event: PointerEvent) {
  if (!camera || !canvasRef.value) return null
  const bounds = canvasRef.value.getBoundingClientRect()
  pointer.set((event.clientX - bounds.left) / bounds.width * 2 - 1, -((event.clientY - bounds.top) / bounds.height) * 2 + 1)
  raycaster.setFromCamera(pointer, camera)
  const object = raycaster.intersectObjects(pickables, false)[0]?.object
  return typeof object?.userData.itemId === 'string' ? object.userData.itemId as string : null
}
function onDown(event: PointerEvent) { drag.active = true; drag.x = event.clientX; drag.y = event.clientY; drag.yaw = yaw; drag.pitch = pitch; drag.moved = 0; canvasRef.value?.setPointerCapture(event.pointerId) }
function onMove(event: PointerEvent) {
  if (drag.active) { const dx = event.clientX - drag.x; const dy = event.clientY - drag.y; drag.moved = Math.max(drag.moved, Math.hypot(dx, dy)); yaw = THREE.MathUtils.clamp(drag.yaw - dx * 0.0028, -0.58, 0.58); pitch = THREE.MathUtils.clamp(drag.pitch - dy * 0.0012, -0.28, 0.25); return }
  hovered.value = pick(event) || ''
}
function onUp(event: PointerEvent) { const click = drag.active && drag.moved < 7; drag.active = false; if (click) { const id = pick(event); selected.value = items.find((item) => item.id === id) || null } }
function onWheel(event: WheelEvent) { if (!camera) return; camera.fov = THREE.MathUtils.clamp(camera.fov + Math.sign(event.deltaY) * 1.5, 34, 49); camera.updateProjectionMatrix() }
function openItem() { if (selected.value) void router.push(selected.value.to) }

onMounted(buildScene)
onUnmounted(() => {
  cancelAnimationFrame(frame); observer?.disconnect()
  if (renderer) { renderer.dispose(); renderer = null }
  scene?.traverse((object) => { if (object instanceof THREE.Mesh) { object.geometry.dispose(); const materials = Array.isArray(object.material) ? object.material : [object.material]; materials.forEach((material) => { if ('map' in material && material.map) material.map.dispose(); material.dispose() }) } })
  scene = null; camera = null; pickables.length = 0
})
</script>

<template>
  <section class="desk-world" aria-label="第一人稱創作桌面">
    <canvas ref="canvasRef" class="desk-canvas" :class="{ hovering: hovered }" @pointerdown="onDown" @pointermove="onMove" @pointerup="onUp" @pointercancel="onUp" @wheel.prevent="onWheel" />
    <div class="topline">
      <RouterLink class="back" to="/" aria-label="回到圖書館">← <span>回到圖書館</span></RouterLink>
      <div class="hint"><span class="hint-dot"></span>拖曳環顧桌面　·　點選物件開啟</div>
    </div>
    <div class="scene-title"><span>GENART STUDIO</span><h1>創作桌</h1></div>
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
.desk-world { position:relative; width:100%; height:100svh; min-height:520px; overflow:hidden; color:#f1e5cf; background:#18221d; font-family:inherit; }
.desk-canvas { position:absolute; inset:0; width:100%; height:100%; touch-action:none; cursor:grab; }
.desk-canvas:active { cursor:grabbing; }.desk-canvas.hovering { cursor:pointer; }
.topline { position:absolute; z-index:2; inset:24px 30px auto; display:flex; align-items:center; justify-content:space-between; pointer-events:none; }
.back,.hint { pointer-events:auto; border:1px solid rgba(238,218,184,.2); background:rgba(20,27,23,.58); color:#f1e5cf; backdrop-filter:blur(12px); }
.back { display:flex; align-items:center; gap:10px; padding:10px 15px; border-radius:999px; font-size:14px; transition:background .2s ease,transform .2s ease; }.back:hover { background:rgba(86,69,46,.82); transform:translateY(-1px); }
.hint { padding:9px 15px; border-radius:999px; color:#d6c5a6; font-size:12px; letter-spacing:.04em; }.hint-dot { display:inline-block; width:7px; height:7px; margin-right:9px; border-radius:50%; background:#d6aa6c; box-shadow:0 0 12px #d6aa6c; }
.scene-title { position:absolute; top:19%; left:50%; transform:translateX(-50%); text-align:center; pointer-events:none; text-shadow:0 3px 22px rgba(0,0,0,.48); }.scene-title span,.eyebrow { color:#d1ad78; font-size:10px; letter-spacing:.24em; }.scene-title h1 { margin-top:5px; color:#f1e5cf; font-family:'Noto Serif TC',Georgia,serif; font-size:clamp(25px,3vw,38px); font-weight:500; letter-spacing:.18em; }
.object-labels { position:absolute; right:30px; bottom:34px; display:flex; gap:8px; }.object-labels button { display:flex; gap:15px; align-items:center; border:1px solid rgba(238,218,184,.2); border-radius:999px; padding:9px 14px; background:rgba(20,27,23,.58); color:#e5d6bd; backdrop-filter:blur(12px); cursor:pointer; font-size:13px; transition:background .18s ease,transform .18s ease; }.object-labels button:hover,.object-labels button.active { background:rgba(123,83,48,.78); transform:translateY(-2px); }.object-labels button span { color:#d2aa70; }
.item-card { position:absolute; right:30px; top:50%; width:min(340px,calc(100vw - 40px)); padding:25px; border:1px solid rgba(238,218,184,.2); border-radius:16px; background:rgba(24,31,26,.88); box-shadow:0 20px 70px rgba(0,0,0,.26); backdrop-filter:blur(18px); transform:translateY(-38%); }.item-card h2 { margin-top:12px; color:#f1e5cf; font-family:'Noto Serif TC',Georgia,serif; font-weight:500; font-size:25px; }.item-card p { margin-top:8px; color:#c9beaa; font-size:14px; line-height:1.8; }.close { position:absolute; top:14px; right:16px; border:0; background:none; color:#e7d8c0; font-size:24px; cursor:pointer; }.open-action { display:flex; width:100%; justify-content:space-between; margin-top:22px; border:0; border-radius:9px; padding:12px 15px; background:#d0ab75; color:#28241d; font-size:14px; font-weight:600; cursor:pointer; transition:background .2s ease,transform .2s ease; }.open-action:hover { background:#e2c18d; transform:translateY(-1px); }
.bottom-note { position:absolute; left:30px; bottom:35px; color:rgba(236,221,194,.62); font-size:12px; letter-spacing:.09em; pointer-events:none; }
.card-enter-active,.card-leave-active { transition:opacity .2s ease,transform .2s ease; }.card-enter-from,.card-leave-to { opacity:0; transform:translate(12px,-38%); }
@media (max-width:700px) { .topline { inset:14px 14px auto; }.hint { font-size:0; padding:12px; }.hint-dot { margin:0; }.scene-title { top:17%; }.object-labels { right:12px; left:12px; bottom:16px; justify-content:center; flex-wrap:wrap; }.object-labels button { padding:8px 12px; font-size:12px; }.bottom-note { display:none; }.item-card { top:auto; right:12px; bottom:80px; transform:none; }.card-enter-from,.card-leave-to { transform:translateY(10px); } }
@media (prefers-reduced-motion:reduce) { *,*::before,*::after { transition-duration:.01ms !important; } }
</style>
