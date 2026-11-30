import * as THREE from 'three'
import { hardcoverAssets, hardcoverProportions, type HardcoverMaps } from '@/data/hardcoverAssets'

function leatherMaterial(map: THREE.Texture | null, fallback: number) {
  return new THREE.MeshStandardMaterial({
    map,
    color: map ? 0xffffff : fallback,
    roughness: 0.62,
    metalness: 0.08,
  })
}

function paperMaterial(map: THREE.Texture | null) {
  return new THREE.MeshStandardMaterial({
    map,
    color: map ? 0xffffff : 0xe7dcc6,
    roughness: 0.94,
    metalness: 0,
  })
}

function loadMap(loader: THREE.TextureLoader, url: string, anisotropy: number) {
  return new Promise<THREE.Texture>((resolve, reject) => {
    loader.load(
      encodeURI(url),
      (texture) => {
        texture.colorSpace = THREE.SRGBColorSpace
        texture.anisotropy = anisotropy
        texture.minFilter = THREE.LinearMipmapLinearFilter
        texture.magFilter = THREE.LinearFilter
        texture.needsUpdate = true
        resolve(texture)
      },
      undefined,
      () => reject(new Error(`Missing book texture: ${url}`)),
    )
  })
}

async function loadMaps(anisotropy: number, maps: HardcoverMaps) {
  const loader = new THREE.TextureLoader()
  const [frontCover, backCover, spine, pageFace] = await Promise.all([
    loadMap(loader, maps.frontCover, anisotropy),
    loadMap(loader, maps.backCover, anisotropy),
    loadMap(loader, maps.spine, anisotropy),
    loadMap(loader, maps.pageFace, anisotropy),
  ])
  return { frontCover, backCover, spine, pageFace }
}

function shallowArc(halfSpan: number, sag: number) {
  const radius = (halfSpan * halfSpan + sag * sag) / (2 * sag)
  const cx = radius - sag
  const phiFront = Math.atan2(halfSpan / radius, -cx / radius)
  let phiBack = Math.atan2(-halfSpan / radius, -cx / radius)
  if (phiBack < phiFront) {
    phiBack += Math.PI * 2
  }
  return { radius, cx, phiFront, phiBack }
}

function createSpineProfile(half: number, board: number, sag: number) {
  const outer = shallowArc(half, sag)
  const innerHalf = Math.max(half - board, 0.02)
  const innerSag = Math.max(0.004, sag - board * 0.4)
  const inner = shallowArc(innerHalf, innerSag)
  const shape = new THREE.Shape()
  shape.absarc(outer.cx, 0, outer.radius, outer.phiFront, outer.phiBack, false)
  shape.lineTo(0, -innerHalf)
  shape.absarc(inner.cx, 0, inner.radius, inner.phiBack, inner.phiFront, true)
  shape.lineTo(0, half)
  shape.closePath()
  return shape
}

function boardMaterials(
  outer: THREE.Texture | null,
  inner: THREE.Texture | null,
  leather: number,
  invertInner: boolean,
) {
  const rim = leatherMaterial(null, leather)
  const outside = leatherMaterial(outer, leather)
  const inside = paperMaterial(inner)
  if (invertInner) {
    inside.side = THREE.FrontSide
  }
  return [rim, rim, rim, rim, outside, inside]
}

export async function createHardcoverBook(
  anisotropy: number,
  maps: HardcoverMaps = hardcoverAssets,
) {
  const textures = await loadMaps(anisotropy, maps)
  const { width: W, height: H, board, thickness, spineSag } = hardcoverProportions
  const inset = 0.018
  const leather = 0x3a241c
  const outerT = thickness + board * 2
  const half = outerT / 2
  const coverZ = half - board / 2
  const sag = spineSag
  const group = new THREE.Group()
  group.name = 'hardcover-book'

  const spineBody = leatherMaterial(null, leather)
  const spineGeo = new THREE.ExtrudeGeometry(createSpineProfile(half, board, sag), {
    depth: H,
    bevelEnabled: false,
    curveSegments: 24,
    steps: 1,
  })
  spineGeo.rotateX(Math.PI / 2)
  spineGeo.translate(0, H / 2, 0)
  const spine = new THREE.Mesh(spineGeo, spineBody)
  spine.name = 'book-spine'
  spine.castShadow = true
  spine.receiveShadow = true
  group.add(spine)

  const spineR = (half * half + sag * sag) / (2 * sag)
  const spineCx = spineR - sag
  const thetaFront = Math.atan2(-spineCx, half)
  const thetaBack = Math.atan2(-spineCx, -half)
  let thetaLength = thetaBack - thetaFront
  if (thetaLength > Math.PI) {
    thetaLength -= Math.PI * 2
  }
  if (thetaLength < -Math.PI) {
    thetaLength += Math.PI * 2
  }
  const spineMap = textures.spine
  spineMap.wrapS = THREE.ClampToEdgeWrapping
  spineMap.wrapT = THREE.ClampToEdgeWrapping
  spineMap.center.set(0.5, 0.5)
  spineMap.offset.set(0, 0)
  spineMap.repeat.set(1, 1)
  spineMap.rotation = 0
  const spineSkin = leatherMaterial(spineMap, leather)
  spineSkin.side = THREE.DoubleSide
  const spineFace = new THREE.Mesh(
    new THREE.CylinderGeometry(spineR + 0.0006, spineR + 0.0006, H, 28, 1, true, thetaFront, thetaLength),
    spineSkin,
  )
  spineFace.name = 'book-spine-face'
  spineFace.position.set(spineCx, 0, 0)
  spineFace.renderOrder = 2
  group.add(spineFace)

  const front = new THREE.Mesh(
    new THREE.BoxGeometry(W, H, board),
    boardMaterials(textures.frontCover, textures.pageFace, leather, false),
  )
  front.name = 'front-cover'
  front.position.set(W / 2, 0, coverZ)
  front.castShadow = true
  front.receiveShadow = true
  group.add(front)

  const back = new THREE.Mesh(
    new THREE.BoxGeometry(W, H, board),
    boardMaterials(textures.backCover, textures.pageFace, leather, false),
  )
  back.name = 'back-cover'
  back.position.set(W / 2, 0, -coverZ)
  back.rotation.y = Math.PI
  back.castShadow = true
  back.receiveShadow = true
  group.add(back)

  const pageW = W - inset
  const pageH = H - inset
  const pages = new THREE.Mesh(
    new THREE.BoxGeometry(pageW, pageH, thickness),
    paperMaterial(textures.pageFace),
  )
  pages.name = 'page-stack'
  pages.position.set(pageW / 2 + board * 1.15, 0, 0)
  pages.castShadow = true
  pages.receiveShadow = true
  group.add(pages)

  const box = new THREE.Box3().setFromObject(group)
  const center = box.getCenter(new THREE.Vector3())
  group.position.sub(center)

  const dispose = () => {
    group.traverse((node) => {
      if (!(node instanceof THREE.Mesh)) {
        return
      }
      node.geometry.dispose()
      const materials = Array.isArray(node.material) ? node.material : [node.material]
      for (const material of materials) {
        material.dispose()
      }
    })
    Object.values(textures).forEach((texture) => texture.dispose())
  }

  return { group, dispose, pageFace: textures.pageFace }
}
