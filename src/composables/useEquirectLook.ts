import { computed, reactive } from 'vue'

const DEG = Math.PI / 180
const TWO_PI = Math.PI * 2

export const INITIAL_YAW = 0
/** Sphere UV vs camera -Z: garden windows sit at yaw 0 without this. */
export const ALIGN_YAW = -72 * DEG
export const INITIAL_PITCH = 9 * DEG
export const INITIAL_FOV = 78
export const MIN_FOV = 52
export const MAX_FOV = 92
export const MIN_PITCH = -35 * DEG
export const MAX_PITCH = 55 * DEG
export const AUTO_ROTATE_SPEED = 0.045

function wrapAngle(angle: number) {
  let next = angle % TWO_PI
  if (next > Math.PI) {
    next -= TWO_PI
  }
  if (next < -Math.PI) {
    next += TWO_PI
  }
  return next
}

function shortestToward(from: number, to: number) {
  return from + wrapAngle(to - from)
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value))
}

function prefersReducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export const lookTuning = reactive({
  homeYaw: INITIAL_YAW,
  homePitch: INITIAL_PITCH,
  homeFov: INITIAL_FOV,
  spinSpeed: AUTO_ROTATE_SPEED,
  dragK: 1.65,
  pitchDrag: 1.15,
  ease: 7.2,
  pitchMin: MIN_PITCH,
  pitchMax: MAX_PITCH,
  fovMin: MIN_FOV,
  fovMax: MAX_FOV,
  introMs: 2200,
})

const look = reactive({
  yaw: INITIAL_YAW,
  pitch: INITIAL_PITCH,
  fov: INITIAL_FOV,
  targetYaw: INITIAL_YAW,
  targetPitch: INITIAL_PITCH,
  targetFov: INITIAL_FOV,
  autoRotate: false,
  dragging: false,
  ready: false,
  introDone: false,
})
let introTimer = 0

export function useEquirectLook() {
  const yawDeg = computed(() => (look.yaw / DEG).toFixed(1))

  function setReady(value: boolean) {
    look.ready = value
  }

  function resetLookSession() {
    window.clearTimeout(introTimer)
    look.dragging = false
    look.ready = false
    look.introDone = false
    look.autoRotate = false
    snapToInitial()
  }

  function beginIntro() {
    if (prefersReducedMotion()) {
      snapToInitial()
      look.introDone = true
      return
    }
    look.yaw = lookTuning.homeYaw
    look.pitch = lookTuning.homePitch + 9 * DEG
    look.fov = Math.min(lookTuning.fovMax, lookTuning.homeFov + 10 * DEG)
    look.targetYaw = lookTuning.homeYaw
    look.targetPitch = lookTuning.homePitch
    look.targetFov = lookTuning.homeFov
    look.introDone = false
    window.clearTimeout(introTimer)
    introTimer = window.setTimeout(() => {
      look.introDone = true
    }, lookTuning.introMs)
  }

  function snapToInitial() {
    look.yaw = lookTuning.homeYaw
    look.pitch = lookTuning.homePitch
    look.fov = lookTuning.homeFov
    look.targetYaw = lookTuning.homeYaw
    look.targetPitch = lookTuning.homePitch
    look.targetFov = lookTuning.homeFov
  }

  function resetView() {
    look.targetYaw = shortestToward(look.yaw, lookTuning.homeYaw)
    look.targetPitch = lookTuning.homePitch
    look.targetFov = lookTuning.homeFov
    look.dragging = false
  }

  function setAutoRotate(value: boolean) {
    look.autoRotate = value && !prefersReducedMotion()
  }

  function toggleAutoRotate() {
    setAutoRotate(!look.autoRotate)
  }

  function nudge(deltaYaw: number, deltaPitch: number) {
    look.targetYaw += deltaYaw
    look.targetPitch = clamp(look.targetPitch + deltaPitch, lookTuning.pitchMin, lookTuning.pitchMax)
  }

  function zoom(deltaFov: number) {
    look.targetFov = clamp(look.targetFov + deltaFov, lookTuning.fovMin, lookTuning.fovMax)
  }

  function step(dt: number) {
    if (look.autoRotate && !look.dragging && look.introDone && !prefersReducedMotion()) {
      look.targetYaw -= lookTuning.spinSpeed * dt
    }

    const smooth = 1 - Math.exp(-dt * lookTuning.ease)
    look.yaw += wrapAngle(look.targetYaw - look.yaw) * smooth
    look.yaw = wrapAngle(look.yaw)
    look.targetYaw = wrapAngle(look.targetYaw)
    look.pitch += (look.targetPitch - look.pitch) * smooth
    look.fov += (look.targetFov - look.fov) * smooth
  }

  return {
    look,
    yawDeg,
    setReady,
    resetLookSession,
    beginIntro,
    resetView,
    snapToInitial,
    setAutoRotate,
    toggleAutoRotate,
    nudge,
    zoom,
    step,
    prefersReducedMotion,
  }
}
