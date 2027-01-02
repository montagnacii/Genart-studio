import * as THREE from 'three'
import { INTRO_SPREAD_COUNT } from '@/data/demoCatalog'
import { hardcoverProportions } from '@/data/hardcoverAssets'
import { folioMark, folioMeasure } from '@/lib/book3d/folioPerf'
import { easeInOutCubic, tween, type TweenHandle } from '@/lib/book3d/hardcoverPresentation'

export type FolioRig = {
  flipping: boolean
  spread: number
  readonly spreadCount: number
  label: () => string
  showSpread: (index: number) => void
  flipNext: () => Promise<void>
  flipPrev: () => Promise<void>
  setOpen: (open: boolean) => void
  hitSide: (point: THREE.Vector3) => 'left' | 'right' | null
  dispose: () => void
}

function makeGutterCreaseTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = 64
  canvas.height = 4
  const ctx = canvas.getContext('2d')
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, canvas.width, 0)
    grad.addColorStop(0, 'rgba(18, 12, 8, 0)')
    grad.addColorStop(0.32, 'rgba(18, 12, 8, 0.14)')
    grad.addColorStop(0.5, 'rgba(18, 12, 8, 0.34)')
    grad.addColorStop(0.68, 'rgba(18, 12, 8, 0.14)')
    grad.addColorStop(1, 'rgba(18, 12, 8, 0)')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, canvas.width, canvas.height)
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.needsUpdate = true
  return tex
}

function paper(map: THREE.Texture | null) {
  return new THREE.MeshBasicMaterial({
    map,
    color: map ? 0xffffff : 0xe7dcc6,
    side: THREE.FrontSide,
    toneMapped: false,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  })
}

function bindRestPose(geometry: THREE.BufferGeometry) {
  const position = geometry.attributes.position
  if (!position) {
    return
  }
  geometry.userData.rest = new Float32Array(position.array as Float32Array)
}

function curlGeometry(
  geometry: THREE.BufferGeometry,
  pageW: number,
  bend: number,
  hingeOnRight = false,
) {
  const rest = geometry.userData.rest as Float32Array | undefined
  const position = geometry.attributes.position
  if (!rest || !position) {
    return
  }
  const half = pageW / 2
  const spine = hingeOnRight ? half : -half
  for (let i = 0; i < position.count; i += 1) {
    const x = rest[i * 3] ?? 0
    const y = rest[i * 3 + 1] ?? 0
    const z = rest[i * 3 + 2] ?? 0
    const radius = hingeOnRight ? spine - x : x - spine
    const u = THREE.MathUtils.clamp(radius / pageW, 0, 1)
    const theta = bend * u
    const cos = Math.cos(theta)
    const sin = Math.sin(theta)
    if (hingeOnRight) {
      position.setXYZ(i, spine - radius * cos, y, z + radius * sin)
    } else {
      position.setXYZ(i, spine + radius * cos, y, z + radius * sin)
    }
  }
  position.needsUpdate = true
  geometry.computeVertexNormals()
}

export type FolioRigHooks = {
  onSpread?: (spread: number) => void
  beforeFlip?: (from: number, to: number) => Promise<void>
}

export function createFolioRig(
  book: THREE.Group,
  textures: THREE.Texture[],
  play: (handle: TweenHandle) => TweenHandle,
  hooks: FolioRigHooks = {},
): FolioRig {
  const { width: W, board } = hardcoverProportions
  const inset = 0.018
  const pageW = W - inset
  const pageH = hardcoverProportions.height - inset
  const pageCount = () => textures.length
  const spreadTotal = () => Math.max(1, Math.ceil(pageCount() / 2))
  const blank = paper(null)

  const stack = book.getObjectByName('page-stack') as THREE.Mesh | null
  const hinge = book.getObjectByName('cover-hinge') as THREE.Group | null
  const spineBody = book.getObjectByName('book-spine')
  const spineFace = book.getObjectByName('book-spine-face')
  const stackPos = stack?.position.clone() ?? new THREE.Vector3(pageW / 2 + board * 1.15, 0, 0)
  const spineX = hinge?.position.x ?? 0
  const overlap = 0.006
  const pageZ = (hinge?.position.z ?? 0) + board / 2 + 0.003

  const leftGeo = new THREE.PlaneGeometry(pageW, pageH)
  const rightGeo = new THREE.PlaneGeometry(pageW, pageH)
  const leafFrontGeo = new THREE.PlaneGeometry(pageW, pageH, 36, 8)
  const leafBackGeo = new THREE.PlaneGeometry(pageW, pageH, 36, 8)
  bindRestPose(leafFrontGeo)
  bindRestPose(leafBackGeo)

  const leftMat = paper(textures[0] ?? null)
  const rightMat = paper(textures[1] ?? null)
  const leafFrontMat = paper(textures[1] ?? null)
  const leafBackMat = paper(textures[2] ?? null)

  const left = new THREE.Mesh(leftGeo, leftMat)
  left.name = 'folio-left'
  left.renderOrder = 3
  book.add(left)

  const right = new THREE.Mesh(rightGeo, rightMat)
  right.name = 'folio-right'
  right.renderOrder = 3
  book.add(right)

  const gutterTex = makeGutterCreaseTexture()
  const gutterMat = new THREE.MeshBasicMaterial({
    map: gutterTex,
    transparent: true,
    side: THREE.FrontSide,
    toneMapped: false,
    depthWrite: false,
  })
  const gutter = new THREE.Mesh(new THREE.PlaneGeometry(overlap * 4.5, pageH * 0.996), gutterMat)
  gutter.name = 'folio-gutter'
  gutter.position.set(spineX, stackPos.y, pageZ + 0.0008)
  gutter.renderOrder = 4
  book.add(gutter)

  const leafHinge = new THREE.Group()
  leafHinge.name = 'folio-leaf-hinge'
  leafHinge.position.set(spineX, stackPos.y, pageZ + 0.006)
  leafHinge.renderOrder = 5
  book.add(leafHinge)

  const leafFront = new THREE.Mesh(leafFrontGeo, leafFrontMat)
  leafFront.name = 'folio-leaf-front'
  leafFront.renderOrder = 6
  const leafBack = new THREE.Mesh(leafBackGeo, leafBackMat)
  leafBack.name = 'folio-leaf-back'
  leafBack.renderOrder = 6
  leafHinge.add(leafFront, leafBack)
  leafHinge.visible = false

  const leftRest = new THREE.Vector3(spineX - pageW / 2 + overlap, stackPos.y, pageZ)
  const rightRest = new THREE.Vector3(spineX + pageW / 2 - overlap, stackPos.y, pageZ + 0.0004)
  const hingeRest = new THREE.Vector3(spineX, stackPos.y, pageZ + 0.006)
  const leafShift = pageW / 2 - overlap

  function restLeaf(angleY: number) {
    left.position.copy(leftRest)
    left.rotation.set(0, 0, 0)
    right.position.copy(rightRest)
    right.rotation.set(0, 0, 0)
    leafHinge.position.copy(hingeRest)
    leafHinge.rotation.set(0, angleY, 0)
    leafFront.position.set(leafShift, 0, 0.0008)
    leafFront.rotation.set(0, 0, 0)
    leafBack.position.set(leafShift, 0, -0.0008)
    leafBack.rotation.set(0, Math.PI, 0)
    curlGeometry(leafFrontGeo, pageW, 0, false)
    curlGeometry(leafBackGeo, pageW, 0, true)
  }

  restLeaf(0)

  let spread = 0
  let flipping = false
  let open = false

  function textureAt(index: number) {
    if (index < 0 || index >= pageCount()) {
      return null
    }
    return textures[index] ?? null
  }

  function primeLeaf(fromSpread: number) {
    const leftIndex = fromSpread * 2
    assign(leafFrontMat, textureAt(leftIndex + 1))
    assign(leafBackMat, textureAt(leftIndex + 2))
  }

  function assign(material: THREE.MeshBasicMaterial, map: THREE.Texture | null) {
    material.map = map
    material.color.set(map ? 0xffffff : 0xe7dcc6)
    material.needsUpdate = true
  }

  function hasLeftLeaf() {
    return spread >= INTRO_SPREAD_COUNT
  }

  function showSpread(index: number) {
    spread = Math.max(0, Math.min(index, spreadTotal() - 1))
    const leftIndex = spread * 2
    assign(leftMat, textureAt(leftIndex))
    assign(rightMat, textureAt(leftIndex + 1))
    primeLeaf(spread)
    restLeaf(0)
    leafHinge.visible = false
    right.visible = open && !flipping
    left.visible = open && hasLeftLeaf()
    gutterMat.opacity = 1
    gutter.visible = open && hasLeftLeaf()
    setShellVisible(!open)
    hooks.onSpread?.(spread)
  }

  function settleSpread(index: number) {
    spread = Math.max(0, Math.min(index, spreadTotal() - 1))
    const leftIndex = spread * 2
    assign(leftMat, textureAt(leftIndex))
    assign(rightMat, textureAt(leftIndex + 1))
    left.visible = open && hasLeftLeaf()
    right.visible = open
    gutterMat.opacity = 1
    gutter.visible = open && hasLeftLeaf()
    leafHinge.visible = false
    restLeaf(0)
    primeLeaf(spread)
    hooks.onSpread?.(spread)
  }

  function label() {
    const works = Math.max(0, spreadTotal() - INTRO_SPREAD_COUNT)
    if (spread < INTRO_SPREAD_COUNT) {
      return `導讀 · 1 / ${works + INTRO_SPREAD_COUNT} 跨頁`
    }
    return `作品 ${spread - INTRO_SPREAD_COUNT + 1} / ${works}`
  }

  function setShellVisible(visible: boolean) {
    if (stack) {
      stack.visible = visible
    }
    if (spineBody) {
      spineBody.visible = visible
    }
    if (spineFace) {
      spineFace.visible = visible
    }
  }

  function setOpen(next: boolean) {
    open = next
    left.visible = next && hasLeftLeaf() && !flipping
    right.visible = next && !flipping
    gutter.visible = next && hasLeftLeaf()
    leafHinge.visible = next && flipping
    setShellVisible(!next)
  }

  function hitSide(point: THREE.Vector3): 'left' | 'right' | null {
    book.worldToLocal(point)
    if (point.x < leafHinge.position.x + pageW * 0.08) {
      return 'left'
    }
    if (point.x > leafHinge.position.x) {
      return 'right'
    }
    return null
  }

  async function animateLeaf(from: number, to: number, onProgress?: (unit: number) => void) {
    await new Promise<void>((resolve) => {
      play(
        tween({
          duration: 860,
          ease: easeInOutCubic,
          onUpdate: (unit) => {
            leafHinge.rotation.y = THREE.MathUtils.lerp(from, to, unit)
            const bend = Math.sin(unit * Math.PI) * 0.55
            curlGeometry(leafFrontGeo, pageW, bend, false)
            curlGeometry(leafBackGeo, pageW, bend, true)
            onProgress?.(unit)
          },
          onComplete: resolve,
        }),
      )
    })
  }

  async function flipNext() {
    if (flipping || !open || spread >= spreadTotal() - 1) {
      return
    }
    const from = spread
    const dest = from + 1
    const stall = performance.now()
    await hooks.beforeFlip?.(from, dest)
    folioMeasure('flipNext preflight', stall, { from, dest })
    if (!open || flipping || spread !== from) {
      return
    }
    flipping = true
    const leftIndex = from * 2
    const started = performance.now()
    folioMark('flipNext animation start', {
      from,
      dest,
      hasFront: Boolean(textureAt(leftIndex + 1)),
      hasBack: Boolean(textureAt(leftIndex + 2)),
    })
    restLeaf(0)
    primeLeaf(from)
    assign(rightMat, textureAt(leftIndex + 3))
    const fromHasLeft = from >= INTRO_SPREAD_COUNT
    const destHasLeft = dest >= INTRO_SPREAD_COUNT
    left.visible = open && fromHasLeft
    right.visible = true
    gutter.visible = open && (fromHasLeft || destHasLeft)
    gutterMat.opacity = fromHasLeft ? 1 : 0
    leafHinge.visible = true
    await animateLeaf(0, -Math.PI, (unit) => {
      if (!fromHasLeft && destHasLeft) {
        gutterMat.opacity = Math.min(1, unit * 1.4)
      }
    })
    flipping = false
    if (open) {
      settleSpread(dest)
    } else {
      restLeaf(0)
    }
    folioMeasure('flipNext animation', started, {
      dest,
      contentReady: Boolean(textureAt(dest * 2) && textureAt(dest * 2 + 1)),
    })
  }

  async function flipPrev() {
    if (flipping || !open || spread <= 0) {
      return
    }
    const from = spread
    const dest = from - 1
    const stall = performance.now()
    await hooks.beforeFlip?.(from, dest)
    folioMeasure('flipPrev preflight', stall, { from, dest })
    if (!open || flipping || spread !== from) {
      return
    }
    flipping = true
    const destLeft = dest * 2
    const started = performance.now()
    folioMark('flipPrev animation start', {
      from,
      dest,
      hasFront: Boolean(textureAt(destLeft + 1)),
      hasBack: Boolean(textureAt(destLeft + 2)),
    })
    restLeaf(-Math.PI)
    primeLeaf(dest)
    assign(leftMat, textureAt(destLeft))
    const fromHasLeft = from >= INTRO_SPREAD_COUNT
    const destHasLeft = dest >= INTRO_SPREAD_COUNT
    left.visible = open && destHasLeft
    right.visible = true
    gutter.visible = open && (fromHasLeft || destHasLeft)
    gutterMat.opacity = fromHasLeft ? 1 : 0
    leafHinge.visible = true
    await animateLeaf(-Math.PI, 0, (unit) => {
      if (fromHasLeft && !destHasLeft) {
        gutterMat.opacity = Math.max(0, 1 - unit * 1.4)
      }
    })
    flipping = false
    if (open) {
      settleSpread(dest)
    } else {
      restLeaf(0)
    }
    folioMeasure('flipPrev animation', started, {
      dest,
      contentReady: Boolean(textureAt(dest * 2 + 1)),
    })
  }

  function dispose() {
    ;[left, right, leafFront, leafBack].forEach((mesh) => {
      mesh.geometry.dispose()
      const material = mesh.material
      if (material instanceof THREE.Material) {
        material.dispose()
      }
    })
    book.remove(left)
    book.remove(right)
    book.remove(gutter)
    book.remove(leafHinge)
    setShellVisible(true)
    gutter.geometry.dispose()
    gutterMat.dispose()
    gutterTex.dispose()
    blank.dispose()
  }

  showSpread(0)
  setOpen(false)

  return {
    get flipping() {
      return flipping
    },
    get spread() {
      return spread
    },
    get spreadCount() {
      return spreadTotal()
    },
    label,
    showSpread,
    flipNext,
    flipPrev,
    setOpen,
    hitSide,
    dispose,
  }
}
