export type Rgb = [number, number, number]

export type HallKeyframe = {
  t: number
  name: string
  desc: string
  clock: string
  amb: Rgb
  sun: Rgb
  sunI: number
  az: number
  el: number
  win: Rgb
  winI: number
  lamp: number
  exp: number
  sat: number
  shaft: number
  patch: number
  haze: Rgb
  hazeI: number
}

export type HallGlobals = {
  view: number
  delightGain: number
  delightFloor: number
  delightCurve: number
  wrap: number
  diffPow: number
  normalK: number
  haloK: number
  haloGlow: number
  haloR: number
  winEm: number
  lampEm: number
  specK: number
  shaftK: number
  vig: number
  lampCol: Rgb
}

export type HallHome = { yaw: number; pitch: number; fov: number }

export type HallCamera = {
  spinSpeed: number
  dragK: number
  damping: number
  pitchMin: number
  pitchMax: number
  fovMin: number
  fovMax: number
  transDur: number
  playDur: number
  homeDur: number
  home: HallHome
}

export type HallDocument = {
  version: number
  followLocalTime: boolean
  keyframes: HallKeyframe[]
  global: HallGlobals
  camera: HallCamera
}

export type HallSample = {
  amb: Rgb
  sun: Rgb
  sunI: number
  az: number
  el: number
  win: Rgb
  winI: number
  lamp: number
  exp: number
  sat: number
  shaft: number
  patch: number
  haze: Rgb
  hazeI: number
  near: HallKeyframe
}

const NIGHT_NAMES = ['深夜', '凌晨', '黎明前'] as const

export const FACTORY_GLOBALS: HallGlobals = {
  view: 0,
  delightGain: 0.58,
  delightFloor: 0.2,
  delightCurve: 1.05,
  wrap: 0.65,
  diffPow: 1.35,
  normalK: 0.85,
  haloK: 1.5,
  haloGlow: 0.16,
  haloR: 0.0055,
  winEm: 1.12,
  lampEm: 0.85,
  specK: 0.35,
  shaftK: 0.3,
  vig: 0.2,
  lampCol: [1, 0.62, 0.3],
}

/** Factory camera keeps the hall's current drag, orbit and window return. */
export const FACTORY_CAMERA: HallCamera = {
  spinSpeed: 0.045,
  dragK: 1.65,
  damping: 7.2,
  pitchMin: -35 * Math.PI / 180,
  pitchMax: 55 * Math.PI / 180,
  fovMin: 52 * Math.PI / 180,
  fovMax: 92 * Math.PI / 180,
  transDur: 2.2,
  playDur: 36,
  homeDur: 1.1,
  home: { yaw: 0, pitch: 9 * Math.PI / 180, fov: 78 * Math.PI / 180 },
}

export const FACTORY_KEYFRAMES: HallKeyframe[] = [
  { t: 0.0521, name: '深夜', desc: '燈全熄了，只剩月光從玫瑰窗斜落進來，書架沉進藍灰色裡。', amb: [0.105, 0.13, 0.2], sun: [0.52, 0.65, 1], sunI: 0.42, az: -0.58, el: 0.66, win: [0.5, 0.65, 1], winI: 0.4, lamp: 0.06, exp: 1, sat: 0.78, shaft: 0.18, patch: 0.04, haze: [0.16, 0.21, 0.34], hazeI: 0.09, clock: '01:15' },
  { t: 0.1528, name: '凌晨', desc: '一天裡最暗的時刻，月亮沉到窗角，館廳靜得只剩木頭的顏色。', amb: [0.07, 0.09, 0.145], sun: [0.45, 0.58, 0.95], sunI: 0.26, az: -0.72, el: 0.42, win: [0.38, 0.5, 0.85], winI: 0.24, lamp: 0.03, exp: 0.96, sat: 0.72, shaft: 0.1, patch: 0.03, haze: [0.11, 0.14, 0.24], hazeI: 0.08, clock: '03:40' },
  { t: 0.2326, name: '黎明前', desc: '天際透出魚肚白，玫瑰窗的邊緣先亮起來，館廳還在睡。', amb: [0.16, 0.17, 0.21], sun: [0.95, 0.66, 0.52], sunI: 0.18, az: -0.66, el: 0.14, win: [0.72, 0.62, 0.66], winI: 0.34, lamp: 0.06, exp: 1, sat: 0.82, shaft: 0.12, patch: 0.18, haze: [0.26, 0.25, 0.3], hazeI: 0.1, clock: '05:35' },
  { t: 0.2778, name: '清晨', desc: '第一道光從玫瑰窗斜進來，館廳還帶著夜裡的涼意。', amb: [0.3, 0.32, 0.35], sun: [1, 0.7, 0.42], sunI: 0.8, az: -0.55, el: 0.3, win: [1, 0.78, 0.52], winI: 0.8, lamp: 0.4, exp: 1.03, sat: 1, shaft: 0.34, patch: 0.72, haze: [0.42, 0.4, 0.37], hazeI: 0.1, clock: '06:40' },
  { t: 0.425, name: '白天', desc: '陽光從玫瑰窗與側窗灑進來，地板的光斑跟著太陽走。', amb: [0.62, 0.6, 0.54], sun: [1, 0.93, 0.8], sunI: 0.42, az: 0.35, el: 0.62, win: [1, 0.94, 0.82], winI: 0.36, lamp: 0.08, exp: 0.98, sat: 1.02, shaft: 0.14, patch: 1, haze: [0.55, 0.52, 0.45], hazeI: 0.03, clock: '10:12' },
  { t: 0.7417, name: '黃昏', desc: '太陽沉到側窗外，整座館廳被染成琥珀色，吊燈開始接手。', amb: [0.29, 0.245, 0.255], sun: [1, 0.47, 0.2], sunI: 1.08, az: 0.98, el: 0.15, win: [1, 0.56, 0.3], winI: 1.02, lamp: 0.85, exp: 1.02, sat: 1.03, shaft: 0.48, patch: 0.85, haze: [0.48, 0.32, 0.24], hazeI: 0.09, clock: '17:48' },
  { t: 0.8542, name: '暖燈夜', desc: '窗外暗下來，藤編吊燈與壁燈把木頭和書頁烘成暖金色。', amb: [0.22, 0.18, 0.15], sun: [0.45, 0.55, 0.85], sunI: 0.04, az: -0.3, el: 0.7, win: [0.32, 0.42, 0.68], winI: 0.16, lamp: 1.15, exp: 1.02, sat: 1.04, shaft: 0, patch: 0.04, haze: [0.16, 0.13, 0.11], hazeI: 0.04, clock: '20:30' },
  { t: 0.991, name: '月光', desc: '月光從玫瑰窗落進來，銀藍色的靜，燈只剩一點餘溫。', amb: [0.135, 0.165, 0.245], sun: [0.55, 0.68, 1], sunI: 0.58, az: -0.45, el: 0.78, win: [0.58, 0.74, 1.08], winI: 0.52, lamp: 0.5, exp: 1.04, sat: 0.84, shaft: 0.24, patch: 0.06, haze: [0.2, 0.26, 0.4], hazeI: 0.1, clock: '23:47' },
]

export function factoryDocument(): HallDocument {
  return {
    version: 2,
    followLocalTime: true,
    keyframes: FACTORY_KEYFRAMES.map((frame) => cloneFrame(frame)),
    global: { ...FACTORY_GLOBALS, lampCol: [...FACTORY_GLOBALS.lampCol] },
    camera: { ...FACTORY_CAMERA, home: { ...FACTORY_CAMERA.home } },
  }
}

export function wrapUnit(value: number) {
  return ((value % 1) + 1) % 1
}

export function parseClock(value: string) {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim())
  if (!match) {
    return null
  }
  const hour = Number(match[1])
  const minute = Number(match[2])
  if (hour > 23 || minute > 59) {
    return null
  }
  return hour * 60 + minute
}

export function formatClock(minutes: number) {
  const wrapped = ((Math.round(minutes) % 1440) + 1440) % 1440
  const hour = Math.floor(wrapped / 60)
  const minute = wrapped % 60
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
}

export function localTimeUnit(date = new Date()) {
  return (date.getHours() * 60 + date.getMinutes()) / 1440
}

function cloneFrame(frame: HallKeyframe): HallKeyframe {
  return {
    ...frame,
    amb: [...frame.amb],
    sun: [...frame.sun],
    win: [...frame.win],
    haze: [...frame.haze],
  }
}

function isRgb(value: unknown): value is Rgb {
  return Array.isArray(value) && value.length >= 3 && value.every((channel) => typeof channel === 'number')
}

function asFrame(value: unknown): HallKeyframe | null {
  if (!value || typeof value !== 'object') {
    return null
  }
  const frame = value as Partial<HallKeyframe>
  if (typeof frame.t !== 'number' || !isRgb(frame.amb) || !isRgb(frame.sun) || !isRgb(frame.win) || !isRgb(frame.haze)) {
    return null
  }
  const base = cloneFrame(FACTORY_KEYFRAMES[4] ?? FACTORY_KEYFRAMES[0]!)
  return {
    ...base,
    ...frame,
    t: wrapUnit(frame.t),
    name: typeof frame.name === 'string' && frame.name.trim() ? frame.name : base.name,
    desc: typeof frame.desc === 'string' ? frame.desc : base.desc,
    clock: typeof frame.clock === 'string' ? frame.clock : formatClock(frame.t * 1440),
    amb: [frame.amb[0], frame.amb[1], frame.amb[2]],
    sun: [frame.sun[0], frame.sun[1], frame.sun[2]],
    win: [frame.win[0], frame.win[1], frame.win[2]],
    haze: [frame.haze[0], frame.haze[1], frame.haze[2]],
  }
}

export function migrateDocument(input: unknown): HallDocument {
  const factory = factoryDocument()
  if (!input || typeof input !== 'object') {
    return factory
  }
  const raw = input as {
    version?: number
    followLocalTime?: boolean
    keyframes?: unknown[]
    global?: Partial<HallGlobals>
    camera?: Partial<HallCamera> & { home?: Partial<HallHome>; pitchMax?: number; fovMin?: number; fovMax?: number }
  }
  const frames = (raw.keyframes ?? []).map(asFrame).filter((frame): frame is HallKeyframe => frame !== null)
  if (frames.length < 2) {
    throw new Error('找不到關鍵幀')
  }
  const legacy = !raw.version || raw.version < 2 || frames.length <= 5
  if (legacy) {
    for (const frame of frames) {
      const minutes = parseClock(frame.clock)
      if (minutes !== null) {
        frame.t = minutes / 1440
      }
    }
  }
  const names = new Set(frames.map((frame) => frame.name))
  for (const night of NIGHT_NAMES) {
    if (!names.has(night)) {
      const extra = FACTORY_KEYFRAMES.find((frame) => frame.name === night)
      if (extra) {
        frames.push(cloneFrame(extra))
      }
    }
  }
  frames.sort((a, b) => a.t - b.t)
  const camera = { ...factory.camera, home: { ...factory.camera.home } }
  if (raw.camera) {
    const source = raw.camera
    if (typeof source.spinSpeed === 'number') camera.spinSpeed = source.spinSpeed
    if (typeof source.dragK === 'number') camera.dragK = source.dragK
    if (typeof source.damping === 'number') camera.damping = source.damping
    if (typeof source.pitchMin === 'number') camera.pitchMin = source.pitchMin
    if (typeof source.pitchMax === 'number') camera.pitchMax = source.pitchMax
    if (typeof source.fovMin === 'number') camera.fovMin = source.fovMin
    if (typeof source.fovMax === 'number') camera.fovMax = source.fovMax
    if (typeof source.transDur === 'number') camera.transDur = source.transDur
    if (typeof source.playDur === 'number') camera.playDur = source.playDur
    if (typeof source.homeDur === 'number') camera.homeDur = source.homeDur
    if (source.home) {
      if (typeof source.home.yaw === 'number') camera.home.yaw = source.home.yaw
      if (typeof source.home.pitch === 'number') camera.home.pitch = source.home.pitch
      if (typeof source.home.fov === 'number') camera.home.fov = source.home.fov
    }
    if (typeof source.pitchMin !== 'number' && typeof source.pitchMax === 'number') {
      camera.pitchMin = -Math.abs(source.pitchMax)
    }
  }
  return {
    version: 2,
    followLocalTime: raw.followLocalTime !== false,
    keyframes: frames,
    global: { ...factory.global, ...raw.global, lampCol: isRgb(raw.global?.lampCol) ? [raw.global.lampCol[0], raw.global.lampCol[1], raw.global.lampCol[2]] : factory.global.lampCol },
    camera,
  }
}

export function segmentAt(frames: HallKeyframe[], time: number) {
  const t = wrapUnit(time)
  let index = frames.length - 1
  for (let cursor = 0; cursor < frames.length; cursor += 1) {
    const frame = frames[cursor]
    if (frame && t >= frame.t) {
      index = cursor
    }
  }
  const from = frames[index] ?? frames[0]
  const to = frames[(index + 1) % frames.length] ?? from
  if (!from || !to) {
    throw new Error('沒有關鍵幀')
  }
  let span = (to.t - from.t) % 1
  if (span < 0) {
    span += 1
  }
  if (span < 1e-6) {
    span = 1e-6
  }
  let delta = (t - from.t) % 1
  if (delta < 0) {
    delta += 1
  }
  return { from, to, k: Math.min(1, delta / span) }
}

function lerp(a: number, b: number, k: number) {
  return a + (b - a) * k
}

function lerp3(a: Rgb, b: Rgb, k: number): Rgb {
  return [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)]
}

function circularDistance(a: number, b: number) {
  const delta = Math.abs(a - b) % 1
  return Math.min(delta, 1 - delta)
}

export function sampleHall(frames: HallKeyframe[], time: number): HallSample {
  const segment = segmentAt(frames, time)
  const k = segment.k * segment.k * (3 - 2 * segment.k)
  const nearer = circularDistance(wrapUnit(time), segment.from.t) <= circularDistance(wrapUnit(time), segment.to.t)
    ? segment.from
    : segment.to
  return {
    amb: lerp3(segment.from.amb, segment.to.amb, k),
    sun: lerp3(segment.from.sun, segment.to.sun, k),
    sunI: lerp(segment.from.sunI, segment.to.sunI, k),
    az: lerp(segment.from.az, segment.to.az, k),
    el: lerp(segment.from.el, segment.to.el, k),
    win: lerp3(segment.from.win, segment.to.win, k),
    winI: lerp(segment.from.winI, segment.to.winI, k),
    lamp: lerp(segment.from.lamp, segment.to.lamp, k),
    exp: lerp(segment.from.exp, segment.to.exp, k),
    sat: lerp(segment.from.sat, segment.to.sat, k),
    shaft: lerp(segment.from.shaft, segment.to.shaft, k),
    patch: lerp(segment.from.patch, segment.to.patch, k),
    haze: lerp3(segment.from.haze, segment.to.haze, k),
    hazeI: lerp(segment.from.hazeI, segment.to.hazeI, k),
    near: nearer,
  }
}

export function clockFor(frames: HallKeyframe[], time: number) {
  const segment = segmentAt(frames, time)
  const from = parseClock(segment.from.clock) ?? segment.from.t * 1440
  let to = parseClock(segment.to.clock) ?? segment.to.t * 1440
  if (to <= from) {
    to += 1440
  }
  return formatClock(lerp(from, to, segment.k))
}

export function sunDirection(azimuth: number, elevation: number): Rgb {
  const cone = Math.cos(elevation)
  return [Math.sin(azimuth) * cone, Math.sin(elevation), -Math.cos(azimuth) * cone]
}
