<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from 'vue'
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { createHardcoverBook } from '@/lib/book3d/createHardcoverBook'
import { createLibraryEnvironment } from '@/lib/book3d/libraryEnvironment'
import { createOakSurface } from '@/lib/book3d/oakSurface'
import { createFolioRig, type FolioRig } from '@/lib/book3d/createFolioRig'
import { collectionBookCache, type ActiveSpreadInfo } from '@/lib/book3d/collectionBookCache'
import { attachCoverHinge, OPEN_COVER_Y } from '@/lib/book3d/hardcoverPresentation'

export type ShelfBookSpec = {
  id: string
  shelf: 0 | 1
  width: number
  height: number
  tint: number
  frontCoverUrl?: string | null
  spineImageUrl?: string | null
  backCoverUrl?: string | null
}

type Placement = ShelfBookSpec

const props = withDefaults(defineProps<{
  books?: ShelfBookSpec[]
}>(), {
  books: () => [],
})

const ROW_GAP = 0.012

let placements: Placement[] = []
let bookTemplate: THREE.Group | null = null
const customTextures = new Set<THREE.Texture>()
const textureLoader = new THREE.TextureLoader()
textureLoader.setCrossOrigin('anonymous')

const FOV = 22
let caseWidth = 7.2
let caseHeight = 4.05
let caseCenterY = 1.9
const SPINE_YAW = Math.PI / 2
const PRESENT_YAW = 0

const canvasRef = ref<HTMLCanvasElement | null>(null)

let renderer: THREE.WebGLRenderer | null = null
let scene: THREE.Scene | null = null
let camera: THREE.PerspectiveCamera | null = null
let keyLight: THREE.DirectionalLight | null = null
let pmrem: THREE.PMREMGenerator | null = null
let environment: THREE.Texture | null = null
let frame = 0
let disposeBook: (() => void) | null = null
let resizeObserver: ResizeObserver | null = null
let unitThick = 0.48
let baseDistance = 18
const books: THREE.Group[] = []
const shown = new Map<string, number>()
const owned = new Set<THREE.Material | THREE.BufferGeometry | THREE.Texture>()
const raycaster = new THREE.Raycaster()
const pointer = new THREE.Vector2()
const look = new THREE.Vector2()
const restLook = new THREE.Vector3(0, 1.05, 0)
const focusPoint = new THREE.Vector3()
const restPos = new THREE.Vector3()
const focusPos = new THREE.Vector3()
const desiredPos = new THREE.Vector3()
const desiredLook = new THREE.Vector3()
let hovered: string | null = null
let pinned: string | null = null
let reduced = false
let lastTime = 0
let pointerClient = { x: 0, y: 0, ready: false }
let focusMix = 0
const openShown = new Map<string, number>()
let folioOpen = false
let folio: FolioRig | null = null
let folioFor: string | null = null
let folioToken = 0

const emit = defineEmits<{
  choose: [id: string | null]
  spreadChange: [info: ActiveSpreadInfo | null]
}>()

let pendingId: string | null = null

function phase(value: number, start: number, end: number) {
  const t = THREE.MathUtils.clamp((value - start) / (end - start), 0, 1)
  return t * t * (3 - 2 * t)
}

const shelfTops = [0, 1.92]

function shelfTop(shelf: 0 | 1) {
  return shelfTops[shelf] ?? 0
}

function viewBox() {
  const node = canvasRef.value?.parentElement ?? canvasRef.value
  const rect = node?.getBoundingClientRect()
  return {
    width: Math.max(1, rect?.width ?? 1),
    height: Math.max(1, rect?.height ?? 1),
  }
}

function remember<T extends THREE.Material | THREE.BufferGeometry | THREE.Texture>(resource: T) {
  owned.add(resource)
  return resource
}

const WALL = new THREE.Color(0x1f140d)
const shelfBlend = {
  uWall: { value: WALL.clone() },
  uSide0: { value: 3.78 },
  uSide1: { value: 6.2 },
  uLow0: { value: -0.1 },
  uLow1: { value: -1.1 },
  uHigh0: { value: 3.4 },
  uHigh1: { value: 4.4 },
  uPost: { value: 3.62 },
  uShelf0: { value: 0 },
  uShelf1: { value: 1.82 },
  uShelf2: { value: 4.3 },
}
let shelfOuter = 3.7
let shelfLow = -0.1
let shelfHigh = 1.82
let responsiveTopCap: THREE.Mesh | null = null
let responsiveUpperShelves: Array<{ yTop: number; group: THREE.Group }> = []
let responsiveBay = 1.72
let responsiveThick = 0.1
let responsiveMidTop = 1.82

function blendWood(material: THREE.MeshStandardMaterial) {
  material.transparent = false
  material.depthWrite = true
  material.depthTest = true
  material.opacity = 1
  material.customProgramCacheKey = () => 'shelf-opaque-blend-3'
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWall = shelfBlend.uWall
    shader.uniforms.uSide0 = shelfBlend.uSide0
    shader.uniforms.uSide1 = shelfBlend.uSide1
    shader.uniforms.uLow0 = shelfBlend.uLow0
    shader.uniforms.uLow1 = shelfBlend.uLow1
    shader.uniforms.uHigh0 = shelfBlend.uHigh0
    shader.uniforms.uHigh1 = shelfBlend.uHigh1
    shader.uniforms.uPost = shelfBlend.uPost
    shader.uniforms.uShelf0 = shelfBlend.uShelf0
    shader.uniforms.uShelf1 = shelfBlend.uShelf1
    shader.uniforms.uShelf2 = shelfBlend.uShelf2
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWoodWorld;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWoodWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;')
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vWoodWorld;
        uniform vec3 uWall;
        uniform float uSide0;
        uniform float uSide1;
        uniform float uLow0;
        uniform float uLow1;
        uniform float uHigh0;
        uniform float uHigh1;
        uniform float uPost;
        uniform float uShelf0;
        uniform float uShelf1;
        uniform float uShelf2;`,
      )
      .replace(
        '#include <fog_fragment>',
        `
        float edge = smoothstep(uSide0, uSide1, abs(vWoodWorld.x));
        edge = max(edge, 1.0 - smoothstep(uLow1, uLow0, vWoodWorld.y));
        edge = max(edge, smoothstep(uHigh0, uHigh1, vWoodWorld.y));
        outgoingLight = mix(outgoingLight, uWall, clamp(edge, 0.0, 1.0));
        float seam = smoothstep(0.16, 0.0, min(abs(vWoodWorld.x - uPost), abs(vWoodWorld.x + uPost)));
        float nearShelf = max(
          smoothstep(0.18, 0.0, abs(vWoodWorld.y - uShelf0)),
          max(
            smoothstep(0.18, 0.0, abs(vWoodWorld.y - uShelf1)),
            smoothstep(0.18, 0.0, abs(vWoodWorld.y - uShelf2))
          )
        );
        outgoingLight *= mix(1.0, 0.74, seam * nearShelf);
        #include <fog_fragment>`,
      )
  }
  return material
}

function addOak(
  size: [number, number, number],
  position: [number, number, number],
  materials: THREE.Material[],
) {
  const mesh = new THREE.Mesh(remember(new RoundedBoxGeometry(size[0], size[1], size[2], 3, 0.01)), materials)
  mesh.position.set(...position)
  mesh.castShadow = false
  mesh.receiveShadow = true
  scene?.add(mesh)
}

function updateShelfBlend() {
  if (!camera) {
    return
  }
  const halfH = Math.tan(THREE.MathUtils.degToRad(FOV / 2)) * baseDistance
  const halfW = halfH * camera.aspect
  const lookY = caseCenterY + 0.42
  const viewTop = lookY + halfH
  const topFace = Math.max(responsiveMidTop + responsiveBay * 0.96 + responsiveThick, viewTop - 0.46)
  if (responsiveTopCap) {
    responsiveTopCap.position.y = topFace - responsiveThick / 2
  }
  const firstUpperTop = responsiveMidTop + responsiveBay + responsiveThick
  let hasUpperVisible = false
  for (const tier of responsiveUpperShelves) {
    const show = tier.yTop < topFace - responsiveThick * 1.5
    tier.group.visible = show
    if (show) {
      hasUpperVisible = true
    }
  }
  shelfHigh = topFace + 0.06
  shelfBlend.uShelf2.value = hasUpperVisible ? firstUpperTop : topFace
  shelfBlend.uSide0.value = shelfOuter
  shelfBlend.uSide1.value = Math.min(shelfOuter + 4.4, Math.max(shelfOuter + 0.8, halfW * 0.9))
  shelfBlend.uLow0.value = shelfLow
  shelfBlend.uLow1.value = Math.min(shelfLow - 0.35, lookY - halfH * 0.72)
  shelfBlend.uHigh0.value = shelfHigh
  shelfBlend.uHigh1.value = Math.min(shelfHigh + 0.55, lookY + halfH - 0.03)
}

function buildOak() {
  if (!scene) {
    return
  }
  const oak = createOakSurface()
  remember(oak.color)
  remember(oak.roughness)
  remember(oak.normal)
  remember(oak.bump)
  const grain = (repeatX: number, repeatY: number, color: number) => {
    const map = remember(oak.color.clone())
    const rough = remember(oak.roughness.clone())
    const normal = remember(oak.normal.clone())
    const bump = remember(oak.bump.clone())
    for (const texture of [map, rough, normal, bump]) {
      texture.wrapS = THREE.RepeatWrapping
      texture.wrapT = THREE.RepeatWrapping
      texture.repeat.set(repeatX, repeatY)
    }
    return remember(
      new THREE.MeshStandardMaterial({
        color,
        map,
        roughness: 1,
        roughnessMap: rough,
        metalness: 0,
        normalMap: normal,
        normalScale: new THREE.Vector2(0.62, 0.28),
        bumpMap: bump,
        bumpScale: 0.012,
        envMapIntensity: 0.24,
      }),
    )
  }
  const top = blendWood(grain(1.4, 0.42, 0xffffff))
  const edge = blendWood(grain(2.2, 0.28, 0xfff4e8))
  const under = blendWood(grain(1.4, 0.42, 0x8a5a34))
  const board = [edge, edge, top, under, edge, edge]
  const topUnder = blendWood(grain(1.4, 0.42, 0xffffff))
  topUnder.emissive = new THREE.Color(0xa06a3c)
  topUnder.emissiveIntensity = 0.72
  const topBoard = [edge, edge, top, topUnder, edge, edge]
  const postOak = createOakSurface(0.04)
  remember(postOak.color)
  remember(postOak.roughness)
  remember(postOak.normal)
  remember(postOak.bump)
  const turned = (across: number, along: number, color: number) => {
    const map = remember(postOak.color.clone())
    const rough = remember(postOak.roughness.clone())
    const normal = remember(postOak.normal.clone())
    const bump = remember(postOak.bump.clone())
    const pitch = 0.72
    for (const texture of [map, rough, normal, bump]) {
      texture.wrapS = THREE.RepeatWrapping
      texture.wrapT = THREE.RepeatWrapping
      texture.center.set(0.5, 0.5)
      texture.rotation = Math.PI / 2
      texture.repeat.set(along / pitch, across / pitch)
      texture.needsUpdate = true
    }
    return blendWood(
      remember(
        new THREE.MeshStandardMaterial({
          color,
          map,
          roughness: 1,
          roughnessMap: rough,
          metalness: 0,
          normalMap: normal,
          normalScale: new THREE.Vector2(0.62, 0.28),
          bumpMap: bump,
          bumpScale: 0.012,
          envMapIntensity: 0.24,
        }),
      ),
    )
  }
  const postMaterials = (height: number) => {
    const side = turned(depth, height, 0xfff4e8)
    const end = turned(post, depth, 0xffffff)
    const face = turned(post, height, 0xffffff)
    return [side, side, end, end, face, face]
  }
  const depth = 1.45
  const thick = 0.1
  const post = 0.16
  const bay = 1.72
  const z = -0.55
  const midTop = bay + thick
  const topClear = midTop + bay + 0.22
  const postCenter = 3.62
  const gap = 0.004
  const tuck = 0.028
  const opening = postCenter - post / 2
  const flank = postCenter + post / 2
  const inner = opening + tuck
  const outer = flank - tuck

  const wallMap = remember(
    new THREE.TextureLoader().load('/conservatory/books/textures/shelf-back.jpg', (tex) => {
      tex.needsUpdate = true
    }),
  )
  wallMap.colorSpace = THREE.SRGBColorSpace
  wallMap.anisotropy = renderer?.capabilities.getMaxAnisotropy() ?? 4
  const wallMesh = new THREE.Mesh(
    remember(new THREE.PlaneGeometry(18, 16)),
    remember(new THREE.MeshBasicMaterial({ map: wallMap, toneMapped: false, fog: false })),
  )
  wallMesh.position.set(0, 2.4, -1.62)
  scene.add(wallMesh)

  const wing = 5.6
  for (const y of [-thick / 2, midTop - thick / 2]) {
    addOak([inner * 2, thick, depth], [0, y, z], board)
    addOak([wing, thick, depth], [-(outer + wing / 2), y, z], board)
    addOak([wing, thick, depth], [outer + wing / 2, y, z], board)
  }

  const coreBottom = -thick
  const coreTop = midTop
  const coreH = coreTop - coreBottom
  const coreY = (coreBottom + coreTop) / 2
  addOak([post, coreH, depth], [-postCenter, coreY, z], postMaterials(coreH))
  addOak([post, coreH, depth], [postCenter, coreY, z], postMaterials(coreH))

  const drop = 2.6
  addOak([post, drop, depth], [-postCenter, coreBottom - gap - drop / 2, z], postMaterials(drop))
  addOak([post, drop, depth], [postCenter, coreBottom - gap - drop / 2, z], postMaterials(drop))

  shelfTops[0] = 0
  shelfTops[1] = midTop
  responsiveBay = bay
  responsiveThick = thick
  responsiveMidTop = midTop
  caseWidth = postCenter * 2 + 0.35
  caseHeight = topClear + 0.55
  caseCenterY = topClear * 0.46

  const topSpan = (outer + wing) * 2
  const topDepth = depth + 0.04
  const topCap = new THREE.Mesh(
    remember(new RoundedBoxGeometry(topSpan, thick, topDepth, 3, 0.01)),
    topBoard,
  )
  topCap.position.set(0, midTop + bay + thick / 2, z + 0.02)
  topCap.castShadow = false
  topCap.receiveShadow = true
  scene.add(topCap)
  responsiveTopCap = topCap

  // 預先建立上方等距層板（供窄長視窗響應式顯示，寬螢幕時自動隱藏）
  responsiveUpperShelves = []
  for (let tier = 1; tier <= 4; tier += 1) {
    const yTop = midTop + (bay + thick) * tier
    const y = yTop - thick / 2
    const group = new THREE.Group()
    const centerMesh = new THREE.Mesh(remember(new RoundedBoxGeometry(inner * 2, thick, depth, 3, 0.01)), board)
    centerMesh.position.set(0, y, z)
    centerMesh.receiveShadow = true
    const leftWing = new THREE.Mesh(remember(new RoundedBoxGeometry(wing, thick, depth, 3, 0.01)), board)
    leftWing.position.set(-(outer + wing / 2), y, z)
    leftWing.receiveShadow = true
    const rightWing = new THREE.Mesh(remember(new RoundedBoxGeometry(wing, thick, depth, 3, 0.01)), board)
    rightWing.position.set(outer + wing / 2, y, z)
    rightWing.receiveShadow = true
    group.add(centerMesh, leftWing, rightWing)
    group.visible = false
    scene.add(group)
    responsiveUpperShelves.push({ yTop, group })
  }

  // 上半部立柱延伸足夠高度，超出頂板以上會由 uHigh0/uHigh1 平滑淡出至背景牆色
  const riseBottom = coreTop + gap
  const riseH = (bay + thick) * 5 + 1.2
  const riseY = riseBottom + riseH / 2
  addOak([post, riseH, depth], [-postCenter, riseY, z], postMaterials(riseH))
  addOak([post, riseH, depth], [postCenter, riseY, z], postMaterials(riseH))

  shelfOuter = flank
  shelfLow = coreBottom
  shelfBlend.uPost.value = postCenter
  shelfBlend.uShelf0.value = 0
  shelfBlend.uShelf1.value = midTop
  restLook.set(0, caseCenterY, 0)
  frameCamera()
  return { innerL: -opening + 0.14, innerR: opening - 0.14 }
}

function wallWash() {
  const size = 256
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const context = canvas.getContext('2d')
  if (!context) {
    return canvas
  }
  const image = context.createImageData(size, size)
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const u = x / (size - 1) - 0.5
      const v = y / (size - 1)
      const light = 0.9 - u * u * 0.22 - v * 0.08
      const pixel = (y * size + x) * 4
      image.data[pixel] = Math.round(216 * light)
      image.data[pixel + 1] = Math.round(196 * light)
      image.data[pixel + 2] = Math.round(168 * light)
      image.data[pixel + 3] = 255
    }
  }
  context.putImageData(image, 0, 0)
  return canvas
}

function contactTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 96
  const context = canvas.getContext('2d')
  if (!context) {
    return new THREE.CanvasTexture(canvas)
  }
  const vertical = context.createLinearGradient(0, 0, 0, 96)
  vertical.addColorStop(0, 'rgba(0,0,0,0.9)')
  vertical.addColorStop(0.28, 'rgba(0,0,0,0.45)')
  vertical.addColorStop(1, 'rgba(0,0,0,0)')
  context.fillStyle = vertical
  context.fillRect(0, 0, 256, 96)
  context.globalCompositeOperation = 'destination-in'
  const side = context.createLinearGradient(0, 0, 256, 0)
  side.addColorStop(0, 'rgba(0,0,0,0)')
  side.addColorStop(0.18, 'rgba(0,0,0,1)')
  side.addColorStop(0.82, 'rgba(0,0,0,1)')
  side.addColorStop(1, 'rgba(0,0,0,0)')
  context.fillStyle = side
  context.fillRect(0, 0, 256, 96)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

function closedSize(root: THREE.Object3D) {
  const box = new THREE.Box3()
  const part = new THREE.Box3()
  root.updateMatrixWorld(true)
  root.traverse((node) => {
    if (!(node instanceof THREE.Mesh) || node.name === 'book-pick') {
      return
    }
    if (!node.geometry.boundingBox) {
      node.geometry.computeBoundingBox()
    }
    part.copy(node.geometry.boundingBox!).applyMatrix4(node.matrixWorld)
    box.union(part)
  })
  return box.getSize(new THREE.Vector3())
}

function bookBounds(book: THREE.Group) {
  const box = new THREE.Box3()
  const empty = new THREE.Box3()
  book.traverse((node) => {
    if (!(node instanceof THREE.Mesh) || node.name === 'book-pick') {
      return
    }
    if (node.name.startsWith('folio-')) {
      return
    }
    let ancestor: THREE.Object3D | null = node
    while (ancestor) {
      if (ancestor.name === 'cover-hinge') {
        return
      }
      ancestor = ancestor.parent
    }
    if (!node.geometry.boundingBox) {
      node.geometry.computeBoundingBox()
    }
    empty.copy(node.geometry.boundingBox!).applyMatrix4(node.matrixWorld)
    box.union(empty)
  })
  return box
}

function spreadBounds(book: THREE.Group) {
  const box = new THREE.Box3()
  const part = new THREE.Box3()
  let found = false
  book.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) {
      return
    }
    if (node.name !== 'folio-left' && node.name !== 'folio-right') {
      return
    }
    node.geometry.computeBoundingBox()
    part.copy(node.geometry.boundingBox!).applyMatrix4(node.matrixWorld)
    box.union(part)
    found = true
  })
  if (!found) {
    box.setFromObject(book)
  }
  return box
}

function seat(book: THREE.Group, present: number, span: { innerL: number; innerR: number }) {
  const place = book.userData.place as Placement
  const index = Math.max(0, placements.findIndex((item) => item.id === place.id))
  const pull = phase(present, 0, 0.62)
  const turn = phase(present, 0.62, 1)
  const width = unitThick * place.width
  book.scale.set(place.height, place.height, place.width)
  book.rotation.set(0, THREE.MathUtils.lerp(SPINE_YAW, PRESENT_YAW, turn), 0)
  let cursor = span.innerL
  for (let i = 0; i < index; i += 1) {
    if (placements[i]!.shelf === place.shelf) {
      cursor += unitThick * placements[i]!.width + ROW_GAP
    }
  }
  const x = cursor + width / 2
  const top = shelfTop(place.shelf)
  book.position.set(x, top, 0)
  book.updateMatrixWorld(true)
  const box = bookBounds(book)
  book.position.y += top - box.min.y
  const frontTarget = -0.08 + pull * 1.7
  book.position.z += frontTarget - box.max.z
  book.updateMatrixWorld(true)
  const contact = book.userData.contact as THREE.Mesh | undefined
  if (contact) {
    contact.scale.set(width / 0.62, 1, 1)
    contact.position.set(x, top + 0.006, 0.08)
    const material = contact.material
    if (material instanceof THREE.MeshBasicMaterial) {
      material.opacity = 0.78 * (1 - pull)
    }
  }
}

function paintLeather(book: THREE.Group, tint: number) {
  const coverTint = new THREE.Color(0xfff6ea).lerp(new THREE.Color(tint), 0.48)
  const spineTint = new THREE.Color(0xfff8ef).lerp(new THREE.Color(tint), 0.16)
  book.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) {
      return
    }
    if (node.name === 'book-pick') {
      node.castShadow = false
      node.receiveShadow = false
      return
    }
    node.castShadow = true
    node.receiveShadow = true
    if (node.name === 'page-stack' || node.name === 'book-spine') {
      return
    }
    const source = Array.isArray(node.material) ? node.material : [node.material]
    const painted = source.map((material) => {
      const copy = material.clone()
      if (copy instanceof THREE.MeshStandardMaterial && copy.userData.leather === true) {
        copy.color.copy(node.name === 'book-spine-face' ? spineTint : coverTint)
        copy.envMapIntensity = node.name === 'book-spine-face' ? 0.18 : 0.32
      }
      return copy
    })
    node.material = Array.isArray(node.material) ? painted : painted[0]!
  })
}

function applyCustomTextures(book: THREE.Group, place: Placement) {
  const anisotropy = renderer?.capabilities.getMaxAnisotropy() ?? 4
  const loadOnto = (url: string | null | undefined, apply: (tex: THREE.Texture) => void) => {
    if (!url || !url.trim()) {
      return
    }
    textureLoader.load(
      url,
      (texture) => {
        if (!scene || !books.includes(book)) {
          texture.dispose()
          return
        }
        texture.colorSpace = THREE.SRGBColorSpace
        texture.anisotropy = anisotropy
        texture.minFilter = THREE.LinearMipmapLinearFilter
        texture.magFilter = THREE.LinearFilter
        texture.needsUpdate = true
        customTextures.add(texture)
        apply(texture)
      },
      undefined,
      () => {
        // 貼圖載入失敗時保留原本皮革外觀
      },
    )
  }

  const swapMaterialMap = (material: THREE.Material | undefined, texture: THREE.Texture) => {
    if (!(material instanceof THREE.MeshStandardMaterial)) {
      return
    }
    material.map = texture
    material.color.setHex(0xffffff)
    material.roughness = 0.56
    material.metalness = 0.04
    material.roughnessMap = null
    material.metalnessMap = null
    material.normalMap = null
    material.needsUpdate = true
  }

  loadOnto(place.frontCoverUrl, (tex) => {
    const front = book.getObjectByName('front-cover')
    if (front instanceof THREE.Mesh && Array.isArray(front.material)) {
      swapMaterialMap(front.material[4], tex)
    }
  })

  loadOnto(place.backCoverUrl, (tex) => {
    const back = book.getObjectByName('back-cover')
    if (back instanceof THREE.Mesh && Array.isArray(back.material)) {
      swapMaterialMap(back.material[4], tex)
    }
  })

  loadOnto(place.spineImageUrl, (tex) => {
    const spine = book.getObjectByName('book-spine-face')
    if (spine instanceof THREE.Mesh && !Array.isArray(spine.material)) {
      tex.wrapS = THREE.ClampToEdgeWrapping
      tex.wrapT = THREE.ClampToEdgeWrapping
      swapMaterialMap(spine.material, tex)
    }
  })
}

function clearShelfBooks() {
  releaseFolio()
  hovered = null
  pinned = null
  emit('choose', null)
  for (const book of books) {
    const contact = book.userData.contact as THREE.Mesh | undefined
    if (contact) {
      scene?.remove(contact)
    }
    scene?.remove(book)
    book.traverse((node) => {
      if (!(node instanceof THREE.Mesh)) {
        return
      }
      const materials = Array.isArray(node.material) ? node.material : [node.material]
      for (const material of materials) {
        material.dispose()
      }
    })
  }
  books.length = 0
  shown.clear()
  openShown.clear()
  for (const tex of customTextures) {
    tex.dispose()
  }
  customTextures.clear()
}

function syncBooks(specs: ShelfBookSpec[]) {
  if (!scene || !bookTemplate) {
    return
  }
  clearShelfBooks()
  placements = [...specs]
  for (const place of placements) {
    const book = bookTemplate.clone(true)
    paintLeather(book, place.tint)
    attachCoverHinge(book)
    book.traverse((node) => {
      node.userData = { bookId: place.id }
    })
    book.userData.place = place
    book.userData.bookId = place.id
    const contact = new THREE.Mesh(
      remember(new THREE.PlaneGeometry(0.62, 0.26)),
      remember(
        new THREE.MeshBasicMaterial({
          map: remember(contactTexture()),
          transparent: true,
          depthWrite: false,
          color: 0x24180f,
          opacity: 0.78,
        }),
      ),
    )
    contact.rotation.x = -Math.PI / 2
    contact.raycast = () => undefined
    book.userData.contact = contact
    scene.add(contact)
    scene.add(book)
    books.push(book)
    shown.set(place.id, 0)
    applyCustomTextures(book, place)
  }
  if (pendingId) {
    activate(pendingId)
    pendingId = null
  }
}

watch(
  () => props.books,
  (list) => {
    if (bookTemplate && scene) {
      syncBooks(list)
    }
  },
  { deep: true },
)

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
        return { id: node.userData.bookId as string, point: hit.point.clone() }
      }
      node = node.parent
    }
  }
  return null
}

function onMove(event: PointerEvent) {
  pointerClient = { x: event.clientX, y: event.clientY, ready: true }
  hovered = pick(event)?.id ?? null
  if (canvasRef.value) {
    canvasRef.value.style.cursor = hovered ? 'pointer' : 'default'
  }
}

function releaseFolio() {
  folioToken += 1
  folio?.setOpen(false)
  folio?.dispose()
  folio = null
  folioFor = null
  folioOpen = false
  emit('spreadChange', null)
}

async function openFolio(book: THREE.Group, id: string) {
  const token = folioToken
  if (!renderer) {
    return
  }
  collectionBookCache.attachRenderer(renderer, renderer.capabilities.getMaxAnisotropy())
  const session = collectionBookCache.getSession(id)
  try {
    await session.prepareInitial()
  } catch (error) {
    console.error(error)
    return
  }
  if (token !== folioToken || pinned !== id) {
    return
  }
  folio?.dispose()
  folio = createFolioRig(book, session.textures, (handle) => handle, {
    onSpread: (spread) => {
      session.onSpread(spread)
      emit('spreadChange', session.getSpreadInfo(spread))
    },
    beforeFlip: (from, to) => session.beforeFlip(from, to),
  })
  folioFor = id
  folioOpen = false
  void session.fillRemaining(1)
}

function flipNext() {
  if (pinned && (openShown.get(pinned) ?? 0) > 0.82 && folio && folioFor === pinned && !folio.flipping) {
    void folio.flipNext()
  }
}

function flipPrev() {
  if (pinned && (openShown.get(pinned) ?? 0) > 0.82 && folio && folioFor === pinned && !folio.flipping) {
    void folio.flipPrev()
  }
}

function activate(id: string | null) {
  if (!books.length) {
    pendingId = id
    return
  }
  if (!id) {
    pinned = null
    releaseFolio()
    emit('choose', null)
    return
  }
  if (id === pinned && (openShown.get(id) ?? 0) > 0.82 && folio && folioFor === id && !folio.flipping) {
    void folio.flipNext()
    return
  }
  if (id !== pinned) {
    releaseFolio()
    pinned = id
    emit('choose', id)
    const book = books.find((item) => item.userData.bookId === id)
    if (book) {
      void openFolio(book, id)
    }
  }
}

function onClick(event: PointerEvent) {
  const hit = pick(event)
  if (!hit) {
    activate(null)
    return
  }
  if (
    hit.id === pinned &&
    (openShown.get(hit.id) ?? 0) > 0.82 &&
    folio &&
    folioFor === hit.id &&
    !folio.flipping
  ) {
    const side = folio.hitSide(hit.point.clone())
    if (side === 'left' && folio.spread > 0) {
      void folio.flipPrev()
    } else {
      void folio.flipNext()
    }
    return
  }
  activate(hit.id)
}

defineExpose({ activate, flipPrev, flipNext })

function frameCamera() {
  if (!camera) {
    return
  }
  const { width, height } = viewBox()
  if (renderer && canvasRef.value) {
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.setSize(width, height, false)
    canvasRef.value.style.width = `${width}px`
    canvasRef.value.style.height = `${height}px`
  }
  camera.aspect = width / height
  camera.updateProjectionMatrix()
  const half = Math.tan(THREE.MathUtils.degToRad(FOV / 2))
  const distH = (caseHeight * 0.5) / half
  const distW = (caseWidth * 0.5) / (half * camera.aspect)
  baseDistance = Math.max(distH, distW) * 1.12
  updateShelfBlend()
}

function aimCamera(dt: number) {
  if (!camera) {
    return
  }
  const active = pinned ? books.find((book) => book.userData.bookId === pinned) ?? null : null
  focusMix = THREE.MathUtils.damp(focusMix, active ? 1 : 0, 2.5, dt)
  const sway = 1 - focusMix * 0.78
  const targetX = reduced ? 0 : pointer.x * 0.42 * sway
  const targetY = reduced ? 0 : pointer.y * 0.18 * sway
  look.x = THREE.MathUtils.damp(look.x, targetX, 2.8, dt)
  look.y = THREE.MathUtils.damp(look.y, targetY, 2.8, dt)
  restPos.set(look.x, caseCenterY + 0.42 + look.y, baseDistance)
  if (active) {
    const box = spreadBounds(active)
    const size = box.getSize(new THREE.Vector3())
    box.getCenter(focusPoint)
    const half = Math.tan(THREE.MathUtils.degToRad(FOV / 2))
    const distH = (size.y * 0.58) / half
    const distW = (size.x * 0.58) / (half * camera.aspect)
    const dist = Math.max(distH, distW)
    focusPos.set(focusPoint.x, focusPoint.y, focusPoint.z + dist)
  }
  desiredPos.copy(restPos).lerp(focusPos, focusMix)
  desiredLook.copy(restLook).lerp(focusPoint, focusMix)
  camera.position.copy(desiredPos)
  camera.lookAt(desiredLook)
  camera.updateMatrixWorld()
  if (keyLight) {
    const sway = 1 - focusMix
    keyLight.position.set(1.5 + look.x * 3.4 * sway, caseCenterY + 2.8 + look.y * 1.6, 6.6)
    keyLight.target.position.set(look.x * 0.8 * sway, caseCenterY, -0.4)
    keyLight.target.updateMatrixWorld()
  }
  if (scene) {
    scene.environmentRotation.y = -look.x * 0.55 * (1 - focusMix)
  }
}

function tick(time: number) {
  frame = window.requestAnimationFrame(tick)
  if (!renderer || !scene || !camera) {
    return
  }
  updateShelfBlend()
  const dt = Math.min(0.05, lastTime ? (time - lastTime) / 1000 : 0.016)
  lastTime = time
  if (pointerClient.ready && canvasRef.value) {
    hovered = pick(new PointerEvent('pointermove', { clientX: pointerClient.x, clientY: pointerClient.y }))?.id ?? null
  }
  const active = pinned
  const span = camera.userData.span as { innerL: number; innerR: number } | undefined
  if (span) {
    for (const book of books) {
      const id = book.userData.bookId as string
      const current = shown.get(id) ?? 0
      const target = id === active ? 1 : 0
      const next = reduced ? target : THREE.MathUtils.damp(current, target, 5.4, dt)
      shown.set(id, next)
      seat(book, next, span)
      const wantOpen = id === active && next > 0.78 ? 1 : 0
      const open = reduced ? wantOpen : THREE.MathUtils.damp(openShown.get(id) ?? 0, wantOpen, 3.2, dt)
      openShown.set(id, open)
      const hinge = book.getObjectByName('cover-hinge')
      if (hinge) {
        hinge.rotation.y = OPEN_COVER_Y * phase(open, 0.08, 1)
      }
    }
  }
  const pinnedOpen = active ? openShown.get(active) ?? 0 : 0
  if (folio && folioFor === active && pinnedOpen > 0.56) {
    if (!folioOpen) {
      folio.setOpen(true)
      folioOpen = true
    }
  } else if (folioOpen) {
    folio?.setOpen(false)
    folioOpen = false
  }
  aimCamera(dt)
  try {
    renderer.render(scene, camera)
  } catch (error) {
    window.cancelAnimationFrame(frame)
    console.error(error)
  }
}

onMounted(async () => {
  const canvas = canvasRef.value
  if (!canvas) {
    return
  }
  reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  scene = new THREE.Scene()
  scene.background = WALL
  scene.fog = new THREE.Fog(0x1f140d, 26, 52)
  camera = new THREE.PerspectiveCamera(FOV, 1, 0.08, 80)
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true })
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.0
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap

  pmrem = new THREE.PMREMGenerator(renderer)
  const library = createLibraryEnvironment()
  const capturedTone = renderer.toneMapping
  renderer.toneMapping = THREE.NoToneMapping
  environment = pmrem.fromScene(library.scene, 0.02).texture
  renderer.toneMapping = capturedTone
  library.dispose()
  scene.environment = environment
  scene.environmentIntensity = 0.28

  scene.add(new THREE.AmbientLight(0xfff1e2, 0.3))
  scene.add(new THREE.HemisphereLight(0xfff5e8, 0x6b472c, 0.42))
  const key = new THREE.DirectionalLight(0xffe0bc, 1.35)
  key.position.set(1.6, 5.2, 6.6)
  key.castShadow = true
  key.shadow.mapSize.set(2048, 2048)
  key.shadow.camera.near = 0.5
  key.shadow.camera.far = 24
  key.shadow.camera.left = -6
  key.shadow.camera.right = 6
  key.shadow.camera.top = 6
  key.shadow.camera.bottom = -4
  key.shadow.bias = -0.00025
  key.shadow.normalBias = 0.035
  key.target.position.set(0, caseCenterY, -0.4)
  scene.add(key)
  scene.add(key.target)
  keyLight = key
  const fill = new THREE.DirectionalLight(0xfff0d8, 0.34)
  fill.position.set(-3.2, 2.2, 6.4)
  scene.add(fill)
  const rim = new THREE.DirectionalLight(0xffe1b0, 0.24)
  rim.position.set(-1.2, 3.4, -4.5)
  scene.add(rim)

  canvas.addEventListener('pointermove', onMove)
  canvas.addEventListener('click', onClick)
  frameCamera()
  resizeObserver = new ResizeObserver(frameCamera)
  resizeObserver.observe(canvas.parentElement ?? canvas)

  try {
    const span = buildOak()
    if (camera) {
      camera.userData.span = span
    }
    const built = await createHardcoverBook(renderer.capabilities.getMaxAnisotropy())
    disposeBook = built.dispose
    bookTemplate = built.group
    bookTemplate.updateMatrixWorld(true)
    unitThick = Math.max(0.05, closedSize(bookTemplate).z)
    syncBooks(props.books)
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
  releaseFolio()
  collectionBookCache.detachRenderer()
  clearShelfBooks()
  responsiveTopCap = null
  responsiveUpperShelves = []
  for (const resource of owned) {
    resource.dispose()
  }
  owned.clear()
  bookTemplate = null
  disposeBook?.()
  environment?.dispose()
  pmrem?.dispose()
  renderer?.dispose()
  renderer = null
  scene = null
  camera = null
  books.length = 0
})
</script>

<template>
  <canvas ref="canvasRef" class="stage" aria-label="立體書櫃，移動滑鼠看景深，點擊抽出並打開書本" />
</template>

<style scoped>
.stage {
  display: block;
  width: 100%;
  height: 100%;
}
</style>
