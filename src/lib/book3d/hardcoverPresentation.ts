import * as THREE from 'three'
import { hardcoverProportions } from '@/data/hardcoverAssets'

export type TweenHandle = {
  cancel: () => void
}

export function easeInOutCubic(t: number) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
}

export function easeOutQuart(t: number) {
  return 1 - Math.pow(1 - t, 4)
}

export function motionDuration(ms: number) {
  if (typeof window === 'undefined') {
    return ms
  }
  if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    return ms
  }
  return Math.round(Math.max(320, ms * 0.28))
}

export function tween(options: {
  duration: number
  ease?: (t: number) => number
  onUpdate: (unit: number) => void
  onComplete?: () => void
}): TweenHandle {
  const ease = options.ease ?? easeInOutCubic
  const duration = motionDuration(options.duration)
  let frame = 0
  let cancelled = false
  const started = performance.now()

  const step = (now: number) => {
    if (cancelled) {
      return
    }
    const unit = Math.min(1, (now - started) / duration)
    options.onUpdate(ease(unit))
    if (unit < 1) {
      frame = window.requestAnimationFrame(step)
      return
    }
    options.onComplete?.()
  }

  frame = window.requestAnimationFrame(step)
  return {
    cancel() {
      cancelled = true
      window.cancelAnimationFrame(frame)
    },
  }
}

export type CoverRig = {
  hinge: THREE.Group
  front: THREE.Mesh
}

export function attachCoverHinge(book: THREE.Group): CoverRig | null {
  const width = hardcoverProportions.width
  const named = book.getObjectByName('front-cover')
  const front = named instanceof THREE.Mesh ? named : null
  if (!front) {
    return null
  }

  const hinge = new THREE.Group()
  hinge.name = 'cover-hinge'
  hinge.position.set(front.position.x - width / 2, front.position.y, front.position.z)
  book.add(hinge)
  hinge.attach(front)
  return { hinge, front }
}

export const shelfPose = {
  x: 0.42,
  y: 0.06,
  z: -1.15,
  rotY: 1.28,
}

export const presentPose = {
  x: 0,
  y: 0.04,
  z: 0,
  rotY: 0.32,
}

export const openSpreadPose = {
  x: -0.12,
  y: 0.02,
  z: 0.08,
  rotY: 0,
}

/** Cover hinge: flat open so left and right leaves meet at the spine. */
export const OPEN_COVER_Y = -Math.PI

export function applyPose(
  book: THREE.Group,
  pose: { x: number; y: number; z: number; rotY: number },
) {
  book.position.set(pose.x, pose.y, pose.z)
  book.rotation.set(0, pose.rotY, 0)
}

export function lerpPose(
  book: THREE.Group,
  from: { x: number; y: number; z: number; rotY: number },
  to: { x: number; y: number; z: number; rotY: number },
  unit: number,
) {
  book.position.set(
    THREE.MathUtils.lerp(from.x, to.x, unit),
    THREE.MathUtils.lerp(from.y, to.y, unit),
    THREE.MathUtils.lerp(from.z, to.z, unit),
  )
  book.rotation.y = THREE.MathUtils.lerp(from.rotY, to.rotY, unit)
}
