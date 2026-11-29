<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useArchive } from '@/composables/useArchive'
import { B, F, easeOutCubic, expSmooth, smoothstep, wrapRel } from '@/composables/useVasariMath'
import type { BookCollection } from '@/types/artwork'

const COPIES = 3
const BLOBS = [
  { cx: 211, cy: 367, delay: 0 },
  { cx: 478, cy: 667, delay: 120 },
  { cx: 352, cy: 133, delay: 220 },
  { cx: 127, cy: 844, delay: 300 },
  { cx: 563, cy: 278, delay: 360 },
  { cx: 366, cy: 956, delay: 420 },
  { cx: 324, cy: 522, delay: 180 },
]

const archive = useArchive()
const books = computed(() => archive.books)
const n = computed(() => Math.max(1, books.value.length))
const total = computed(() => n.value * COPIES)
const virtuals = computed(() => Array.from({ length: total.value }, (_, v) => v))

const shelfRef = ref<HTMLElement | null>(null)
const stageRef = ref<HTMLElement | null>(null)
const cursorRef = ref<HTMLElement | null>(null)
const playRef = ref<HTMLElement | null>(null)
const detailRef = ref<HTMLElement | null>(null)
const titleMask = ref<HTMLElement | null>(null)
const subMask = ref<HTMLElement | null>(null)
const posterImage = ref<SVGImageElement | null>(null)
const blobGroup = ref<SVGGElement | null>(null)

const cursorState = ref<'default' | 'spine' | 'btn' | 'open'>('default')
const detailOpen = ref(false)
const captionTitle = ref('')
const captionSub = ref('')
const detailBook = ref<BookCollection | null>(null)

function bookAt(v: number): BookCollection {
  const list = books.value
  const count = Math.max(1, list.length)
  const book = list[((v % count) + count) % count]
  return (
    book ?? {
      id: 'empty',
      title: '',
      subtitle: '',
      spineColor: '#234233',
      accentColor: '#e5b96b',
      description: '',
      coverArtUrl: '',
    }
  )
}

function coverOf(book: BookCollection) {
  return book.coverArtUrl
}

const hoverV = ref(-1)

let s = 0
let T = 0
let mx = 0
let my = 0
let cx = 0
let cy = 0
let tiltX = 0
let tiltY = 0
let isOpen = false
let dragging = false
let dragMoved = false
let dragStartX = 0
let dragStartT = 0
let wheelTimer = 0
let last = 0
let raf = 0
let H = 240
let ws = 24
let d = 160
let gap = 8
const lift = new Map<number, number>()
let inkStart = 0
let inkRaf = 0
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')

function measure() {
  const host = shelfRef.value
  if (!host) {
    return
  }
  H = Math.max(120, host.clientHeight * 0.78)
  ws = H * 0.1
  d = H * (2 / 3)
  gap = H * 0.028
  host.style.setProperty('--H', `${H}px`)
  host.style.setProperty('--ws', `${ws}px`)
  host.style.setProperty('--d', `${d}px`)
}

function kSpring() {
  if (reduced.matches) {
    return 80
  }
  return dragging ? 18 : 5.2
}

function setCaption(index: number, dir: number) {
  const book = books.value[index]
  if (!book) {
    return
  }
  const ease = 'cubic-bezier(.2,.8,.2,1)'
  const swap = (mask: HTMLElement | null, text: string) => {
    if (!mask) {
      return
    }
    const incoming = document.createElement('span')
    incoming.textContent = text
    if (reduced.matches) {
      mask.replaceChildren(incoming)
      return
    }
    incoming.style.transform = `translateY(${dir * 105}%)`
    for (const child of [...mask.children]) {
      const el = child as HTMLElement
      if (el.dataset.leaving) {
        continue
      }
      el.dataset.leaving = '1'
      el.style.position = 'absolute'
      el.style.left = '0'
      el.style.right = '0'
      el.animate(
        [{ transform: getComputedStyle(el).transform || 'none' }, { transform: `translateY(${-dir * 105}%)` }],
        { duration: 650, easing: ease, fill: 'forwards' },
      ).onfinish = () => el.remove()
    }
    mask.append(incoming)
    incoming.animate(
      [{ transform: `translateY(${dir * 105}%)` }, { transform: 'translateY(0)' }],
      { duration: 650, easing: ease, fill: 'both' },
    )
  }
  swap(titleMask.value, book.title)
  swap(subMask.value, `${book.title.toUpperCase()} / ${book.subtitle}`)
  captionTitle.value = book.title
  captionSub.value = book.subtitle
}

let lastActive = -1

function layout(dt: number) {
  const count = n.value
  const loop = total.value
  const W = window.innerWidth
  const stage = stageRef.value
  if (!stage || !count) {
    return
  }

  s += (T - s) * expSmooth(dt, kSpring())
  if (Math.abs(T - s) < 1e-4) {
    s = T
  }
  const span = count * COPIES
  if (Math.abs(s) > span * 4) {
    const shift = Math.round(s / span) * span
    s -= shift
    T -= shift
  }

  const active = ((Math.round(s) % count) + count) % count
  if (active !== lastActive) {
    const dir = Math.sign(T - s) || 1
    setCaption(active, dir)
    lastActive = active
  }

  const cyShelf = stage.getBoundingClientRect().top
  const onCover =
    !isOpen &&
    Math.abs(T - s) < 0.3 &&
    Math.abs(mx - W / 2) < 0.55 * d &&
    Math.abs(my - (cyShelf + H / 2)) < 0.55 * H

  const tiltYTarget = onCover ? ((mx - W / 2) / (0.55 * d)) * 9 : ((mx - W / 2) / W) * 5
  const tiltXTarget = onCover ? (-(my - (cyShelf + H / 2)) / (H / 2)) * 6 : 0
  tiltY += (tiltYTarget - tiltY) * expSmooth(dt, 7)
  tiltX += (tiltXTarget - tiltX) * expSmooth(dt, 7)

  const tapes = stage.querySelectorAll<HTMLElement>('.tape')
  tapes.forEach((el) => {
    const v = Number(el.dataset.v)
    const r = wrapRel(v - s, loop)
    const x = F(r, ws, d, gap)
    if (Math.abs(x) > W / 2 + 1.5 * d) {
      el.style.visibility = 'hidden'
      return
    }
    el.style.visibility = 'visible'
    const o = smoothstep(Math.max(0, 1 - Math.abs(r)))
    const liftTarget = hoverV.value === v && Math.abs(r) > 0.5 ? 1 : 0
    const prev = lift.get(v) ?? 0
    const nextLift = prev + (liftTarget - prev) * (reduced.matches ? 1 : expSmooth(dt, 12))
    lift.set(v, nextLift)
    const y = -o * 0.025 * H - nextLift * 0.045 * H
    const z = o * 0.2 * H
    const rotY = -90 * o + tiltY * o
    const rotX = tiltX * o
    const rotZ = -4.5 * o
    el.style.zIndex = String(Math.round(100 - Math.abs(r) * 4))
    el.style.transform = `translate3d(${x}px, ${y}px, ${z}px) rotateZ(${rotZ}deg) rotateX(${rotX}deg) rotateY(${rotY}deg)`
    el.style.setProperty('--shade-sp', String(o * 0.55))
    el.style.setProperty('--shade-cv', String((1 - o) * 0.5))
  })

  const play = playRef.value
  if (play) {
    const scale = isOpen ? 0 : smoothstep(Math.max(0, 1 - Math.abs(T - s) * 3))
    play.style.left = `${W / 2 - 0.5 * d - 6}px`
    play.style.top = `${cyShelf + 0.36 * H}px`
    play.style.transform = `scale(${scale})`
  }

  cx += (mx - cx) * expSmooth(dt, 16)
  cy += (my - cy) * expSmooth(dt, 16)
  if (cursorRef.value) {
    cursorRef.value.style.transform = `translate3d(${cx}px, ${cy}px, 0)`
  }

  if (isOpen) {
    cursorState.value = 'default'
  } else if (onCover) {
    cursorState.value = 'open'
  } else if (hoverV.value >= 0) {
    cursorState.value = 'spine'
  }
}

function frame(now: number) {
  const dt = Math.min(0.05, (now - last) / 1000 || 0.016)
  last = now
  layout(dt)
  raf = requestAnimationFrame(frame)
}

function goBy(delta: number) {
  T = Math.round(T) + delta
}

function onTapeClick(v: number, event: MouseEvent) {
  if (dragMoved) {
    event.preventDefault()
    return
  }
  const r = wrapRel(v - s, total.value)
  if (Math.abs(r) < 0.5) {
    void openDetail()
    return
  }
  T = Math.round(T + r)
}

function activeCoverEl() {
  const activeV = Math.round(s)
  return stageRef.value?.querySelector<HTMLElement>(`.tape[data-v="${activeV}"] .cv`)
}

function insetFromCover(rect: DOMRect) {
  return `inset(${rect.top}px ${window.innerWidth - rect.right}px ${window.innerHeight - rect.bottom}px ${rect.left}px round 3px)`
}

function fillPoster(book: BookCollection) {
  const image = posterImage.value
  if (!image) {
    return
  }
  image.setAttribute('href', coverOf(book))
}

function runInk(fromPast = false) {
  cancelAnimationFrame(inkRaf)
  const circles = blobGroup.value?.querySelectorAll('circle')
  if (!circles) {
    return
  }
  inkStart = performance.now() - (fromPast ? 5000 : 0)
  const tick = (now: number) => {
    const t = now - inkStart
    circles.forEach((circle, i) => {
      const blob = BLOBS[i]
      if (!blob) {
        return
      }
      const local = Math.min(1, Math.max(0, (t - 520 - blob.delay) / 1250))
      circle.setAttribute('r', String(720 * easeOutCubic(local)))
    })
    if (t < 2400) {
      inkRaf = requestAnimationFrame(tick)
    }
  }
  tick(performance.now())
}

async function openDetail() {
  T = Math.round(T)
  s = T
  const count = n.value
  const book = books.value[((Math.round(s) % count) + count) % count]
  if (!book) {
    return
  }
  detailBook.value = book
  fillPoster(book)
  blobGroup.value?.querySelectorAll('circle').forEach((circle) => circle.setAttribute('r', '0'))
  const cover = activeCoverEl()
  const dialog = detailRef.value
  if (!cover || !dialog) {
    return
  }
  const rect = cover.getBoundingClientRect()
  isOpen = true
  detailOpen.value = true
  dialog.style.visibility = 'visible'
  dialog.style.transformOrigin = `${rect.left + rect.width / 2}px ${rect.top + rect.height / 2}px`
  const duration = reduced.matches ? 1 : 1050
  dialog.animate(
    [
      { clipPath: insetFromCover(rect), transform: 'rotate(-4.5deg)' },
      { clipPath: 'inset(0 0 0 0 round 0)', transform: 'rotate(0deg)' },
    ],
    { duration, easing: 'cubic-bezier(.76,0,.18,1)', fill: 'both' },
  )
  dialog.querySelectorAll<HTMLElement>('[data-rise]').forEach((line, index) => {
    line.animate([{ transform: 'translateY(110%)' }, { transform: 'translateY(0)' }], {
      duration: reduced.matches ? 1 : 900,
      delay: reduced.matches ? 0 : 620 + index * 75,
      easing: 'cubic-bezier(.2,.8,.2,1)',
      fill: 'both',
    })
  })
  runInk(reduced.matches)
}

function closeDetail() {
  const cover = activeCoverEl()
  const dialog = detailRef.value
  if (!dialog) {
    return
  }
  const rect = cover?.getBoundingClientRect() ?? new DOMRect(window.innerWidth / 2, window.innerHeight / 2, d, H)
  const duration = reduced.matches ? 1 : 850
  const anim = dialog.animate(
    [
      { clipPath: 'inset(0 0 0 0 round 0)', transform: 'rotate(0deg)' },
      { clipPath: insetFromCover(rect), transform: 'rotate(-4.5deg)' },
    ],
    { duration, easing: 'cubic-bezier(.76,0,.18,1)', fill: 'both' },
  )
  anim.onfinish = () => {
    isOpen = false
    detailOpen.value = false
    dialog.style.visibility = 'hidden'
    dialog.getAnimations().forEach((item) => item.cancel())
  }
}

function onPointerMove(event: PointerEvent) {
  mx = event.clientX
  my = event.clientY
  const target = event.target as HTMLElement | null
  if (target?.closest('button, a, input') && !target.closest('.tape, .play')) {
    cursorState.value = 'btn'
  }
  if (dragging) {
    const dx = event.clientX - dragStartX
    if (Math.abs(dx) > 5) {
      dragMoved = true
    }
    T = dragStartT - dx / (ws + gap)
  }
}

function onPointerDown(event: PointerEvent) {
  if (!(event.target as HTMLElement).closest('.stage-host')) {
    return
  }
  dragging = true
  dragMoved = false
  dragStartX = event.clientX
  dragStartT = T
}

function onPointerUp() {
  if (dragging) {
    T = Math.round(T)
  }
  dragging = false
}

function onWheel(event: WheelEvent) {
  if (isOpen) {
    return
  }
  event.preventDefault()
  const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY
  T += (delta / (ws + gap)) * 0.5
  window.clearTimeout(wheelTimer)
  wheelTimer = window.setTimeout(() => {
    T = Math.round(T)
  }, 160)
}

function onKey(event: KeyboardEvent) {
  if (event.key === 'ArrowLeft') {
    goBy(-1)
  }
  if (event.key === 'ArrowRight') {
    goBy(1)
  }
  if (event.key === 'Enter' && !isOpen) {
    void openDetail()
  }
  if (event.key === 'Escape' && isOpen) {
    closeDetail()
  }
}

function inspectBook() {
  const id = detailBook.value?.id
  closeDetail()
  if (!id) {
    return
  }
  window.setTimeout(() => archive.openBook(id), reduced.matches ? 20 : 870)
}

onMounted(() => {
  const count = n.value
  s = T = count
  measure()
  setCaption(0, 1)
  last = performance.now()
  raf = requestAnimationFrame(frame)
  window.addEventListener('pointermove', onPointerMove)
  window.addEventListener('pointerup', onPointerUp)
  window.addEventListener('keydown', onKey)
  window.addEventListener('resize', measure)
  shelfRef.value?.addEventListener('wheel', onWheel, { passive: false })
})

onUnmounted(() => {
  cancelAnimationFrame(raf)
  cancelAnimationFrame(inkRaf)
  window.removeEventListener('pointermove', onPointerMove)
  window.removeEventListener('pointerup', onPointerUp)
  window.removeEventListener('keydown', onKey)
  window.removeEventListener('resize', measure)
})
</script>

<template>
  <section ref="shelfRef" class="vasari" aria-label="精裝書書架">
    <div class="plank"></div>
    <div class="stage-host" @pointerdown="onPointerDown">
      <div ref="stageRef" class="stage">
        <button
          v-for="v in virtuals"
          :key="v"
          class="tape"
          type="button"
          :data-v="v"
          :aria-label="`${bookAt(v).title} ${bookAt(v).subtitle}`"
          @pointerenter="hoverV = v"
          @pointerleave="hoverV = hoverV === v ? -1 : hoverV"
          @click="onTapeClick(v, $event)"
        >
          <span class="sp" :style="{ background: bookAt(v).spineColor }">
            <span class="sp-en">{{ bookAt(v).title }}</span>
            <span class="sp-zh">{{ bookAt(v).subtitle }}</span>
          </span>
          <span class="cv">
            <img :src="coverOf(bookAt(v))" :alt="bookAt(v).title">
          </span>
        </button>
      </div>
    </div>

    <button ref="playRef" class="play" type="button" aria-label="Open book" @click="openDetail"></button>

    <div class="caption" aria-live="polite">
      <p ref="titleMask" class="cap-title"></p>
      <p ref="subMask" class="cap-sub"></p>
    </div>
    <button class="arrow left" type="button" aria-label="Previous book" @click="goBy(-1)">‹</button>
    <button class="arrow right" type="button" aria-label="Next book" @click="goBy(1)">›</button>

    <div
      ref="cursorRef"
      class="cursor"
      :class="cursorState"
      aria-hidden="true"
    >
      <span class="ring"></span>
      <span class="dot"></span>
      <span class="open-label">OPEN<br>開く</span>
    </div>

    <div
      ref="detailRef"
      class="detail"
      role="dialog"
      aria-modal="true"
      :aria-hidden="!detailOpen"
    >
      <button class="close lbl" type="button" @click="closeDetail">CLOSE / 閉じる</button>
      <div class="cols">
        <div class="copy">
          <p data-rise class="lbl cobalt">{{ detailBook?.title }} / {{ detailBook?.subtitle }}</p>
          <h2 data-rise>{{ detailBook?.title }}</h2>
          <p data-rise class="meta">{{ detailBook?.subtitle }} · HARDCOVER</p>
          <p data-rise class="syn">{{ detailBook?.description }}</p>
          <button data-rise class="watch" type="button" @click="inspectBook">OPEN FOLIO / 打開圖鑑</button>
        </div>
        <div class="poster">
          <svg viewBox="0 0 667 1000" aria-hidden="true">
            <defs>
              <filter id="ink-bleed" x="-20%" y="-20%" width="140%" height="140%">
                <feTurbulence type="fractalNoise" baseFrequency=".011" numOctaves="3" seed="7" result="n" />
                <feDisplacementMap in="SourceGraphic" in2="n" scale="120" xChannelSelector="R" yChannelSelector="G" />
              </filter>
              <mask id="ink-mask" maskUnits="userSpaceOnUse" x="-200" y="-200" width="1067" height="1400">
                <g ref="blobGroup" filter="url(#ink-bleed)" fill="#fff">
                  <circle v-for="(blob, i) in BLOBS" :key="i" :cx="blob.cx" :cy="blob.cy" r="0" />
                </g>
              </mask>
            </defs>
            <image
              ref="posterImage"
              width="667"
              height="1000"
              preserveAspectRatio="none"
              mask="url(#ink-mask)"
            />
          </svg>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.vasari {
  --cobalt: #1f3fb0;
  --ease: cubic-bezier(0.2, 0.8, 0.2, 1);
  --H: 240px;
  --ws: 24px;
  --d: 160px;
  position: absolute;
  top: var(--shelf-top);
  left: 0;
  z-index: 5;
  width: 100%;
  height: var(--shelf-height);
  perspective: 2200px;
  perspective-origin: 50% 50%;
  touch-action: pan-y;
}

.plank {
  position: absolute;
  right: 8%;
  bottom: 10%;
  left: 8%;
  height: 10px;
  background: linear-gradient(#6a4b32, #3d2a1c);
  box-shadow: 0 10px 20px rgba(0, 0, 0, 0.35);
}

.stage-host {
  position: absolute;
  inset: 0 0 18%;
}

.stage {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 0;
  height: 0;
  transform-style: preserve-3d;
}

.tape {
  position: absolute;
  width: 0;
  height: 0;
  padding: 0;
  border: 0;
  background: transparent;
  transform-style: preserve-3d;
  will-change: transform;
  cursor: none;
}

.sp,
.cv {
  position: absolute;
  top: calc(var(--H) / -2);
  height: var(--H);
  overflow: hidden;
  border-radius: 2px;
  backface-visibility: hidden;
}

.sp {
  left: calc(var(--ws) / -2);
  width: var(--ws);
  transform: translateZ(calc(var(--d) / 2));
  color: var(--paper-cream);
}

.cv {
  left: calc(var(--d) / -2);
  width: var(--d);
  transform: rotateY(90deg) translateZ(calc(var(--ws) / 2));
  box-shadow: 0 30px 60px -28px rgba(20, 16, 10, 0.55);
}

.sp::after,
.cv::after {
  content: '';
  position: absolute;
  inset: 0;
  background: #000;
  opacity: var(--shade-sp, 0);
  pointer-events: none;
}

.cv::after {
  opacity: var(--shade-cv, 0.5);
}

.sp-en,
.sp-zh {
  display: block;
  padding: 0.4rem 0.15rem;
  writing-mode: vertical-rl;
  font-family: 'Cormorant Garamond', 'Noto Serif TC', serif;
  font-size: 0.72rem;
  letter-spacing: 0.12em;
}

.cv img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.play {
  position: fixed;
  z-index: 8;
  width: 42px;
  height: 42px;
  margin: 0;
  border: 1px solid var(--cobalt);
  border-radius: 50%;
  background: rgba(237, 235, 230, 0.75);
  color: var(--cobalt);
  transform: scale(0);
  pointer-events: auto;
}

.play::before {
  content: '';
  position: absolute;
  inset: 0;
  margin: auto;
  width: 0;
  height: 0;
  border-style: solid;
  border-width: 6px 0 6px 12px;
  border-color: transparent transparent transparent currentColor;
  transform: translateX(2px);
}

.caption {
  position: absolute;
  top: calc(82%);
  left: 50%;
  z-index: 6;
  width: min(92vw, 760px);
  pointer-events: none;
  transform: translateX(-50%);
  text-align: center;
}

.cap-title,
.cap-sub {
  position: relative;
  overflow: hidden;
  height: 1.3em;
}

.cap-title {
  font-family: 'Cormorant Garamond', 'Noto Serif TC', serif;
  font-size: clamp(1.2rem, 2.4vw, 1.9rem);
  color: var(--paper-cream);
}

.cap-sub {
  color: var(--sunlight-gold);
  font-size: 0.72rem;
  letter-spacing: 0.12em;
  text-transform: uppercase;
}

.arrow {
  position: absolute;
  top: 86%;
  z-index: 7;
  width: 44px;
  height: 44px;
  border: 0;
  background: transparent;
  color: var(--paper-cream);
  font-size: 1.8rem;
}

.left {
  left: 20px;
}

.right {
  right: 20px;
}

.cursor {
  position: fixed;
  top: 0;
  left: 0;
  z-index: 100;
  width: 58px;
  height: 58px;
  margin: -29px 0 0 -29px;
  pointer-events: none;
}

.ring,
.dot,
.open-label {
  position: absolute;
  inset: 0;
  margin: auto;
  border-radius: 50%;
  transition:
    transform 0.5s var(--ease),
    background-color 0.4s var(--ease),
    border-color 0.4s var(--ease);
}

.ring {
  width: 58px;
  height: 58px;
  border: 1.5px solid #141414;
  background: transparent;
}

.dot {
  width: 6px;
  height: 6px;
  background: #141414;
}

.open-label {
  display: grid;
  place-items: center;
  color: #fff;
  font-family: Inter, 'Noto Sans JP', sans-serif;
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.1em;
  line-height: 1.25;
  text-align: center;
  transform: scale(0);
}

.cursor.spine .ring {
  transform: scale(0.72);
}

.cursor.btn .ring {
  transform: scale(0.55);
}

.cursor.btn .dot {
  transform: scale(0);
}

.cursor.open .ring {
  transform: scale(1.75);
  border-color: var(--cobalt);
  background: var(--cobalt);
}

.cursor.open .dot {
  transform: scale(0);
}

.cursor.open .open-label {
  transform: scale(1);
}

.detail {
  position: fixed;
  inset: 0;
  z-index: 60;
  visibility: hidden;
  background: #f4f2ed;
  color: #141414;
}

.close {
  position: absolute;
  top: 32px;
  left: 31px;
}

.cols {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 4vw;
  height: 100%;
  padding: 110px 6vw 56px 7vw;
}

.copy {
  display: grid;
  align-content: center;
  gap: 18px;
  max-width: 520px;
  overflow: hidden;
}

.copy h2 {
  font-family: 'Cormorant Garamond', 'Noto Serif TC', serif;
  font-size: clamp(44px, 5.4vw, 84px);
  line-height: 1;
}

.lbl {
  font-size: 10.5px;
  font-weight: 600;
  letter-spacing: 0.09em;
  text-transform: uppercase;
}

.cobalt {
  color: var(--cobalt);
}

.meta {
  color: #6d6a63;
}

.syn {
  max-width: 42ch;
  line-height: 1.5;
}

.watch,
.close {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  padding: 0 20px;
  border: 1px solid var(--cobalt);
  background: transparent;
  color: var(--cobalt);
  cursor: pointer;
}

.poster {
  display: grid;
  place-items: center;
}

.poster svg {
  height: min(100%, 78vh);
  aspect-ratio: 2 / 3;
}

[data-rise] {
  overflow: hidden;
}

@media (pointer: fine) {
  .vasari,
  .vasari :deep(button) {
    cursor: none;
  }
}

@media (max-width: 767px) {
  .cols {
    grid-template-columns: 1fr;
    padding: 84px 22px 40px;
    overflow: auto;
  }

  .poster svg {
    height: 46svh;
  }
}

@media (pointer: coarse) {
  .cursor {
    display: none;
  }
}
</style>
