<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import {
  RATIO_GROUP_KEYS,
  RATIO_GROUPS,
  cropLabel,
  customBounds,
  frameSize,
  groupForRatio,
  miniIconSize,
  orderedResolutions,
  ratioInGroup,
  snapCustomValue,
  type RatioGroupKey,
} from '@/lib/pixaiAspectStage'
import {
  formatPixels,
  resolvePresetPixels,
  type PixaiSizeRange,
} from '@/lib/pixaiSizes'

const props = defineProps<{
  aspectRatio: string
  size: string
  useCustomSize: boolean
  customWidth: number
  customHeight: number
  sizeRanges: PixaiSizeRange[]
  resolutionChoices: string[]
  sizeConfigError: string
  membershipHint: string
  compact?: boolean
}>()

const emit = defineEmits<{
  'update:aspectRatio': [value: string]
  'update:size': [value: string]
  'update:useCustomSize': [value: boolean]
  'update:customWidth': [value: number]
  'update:customHeight': [value: number]
}>()

const group = ref<RatioGroupKey>('portrait')
const moreOpen = ref(false)
const showGrid = ref(true)
const customMsg = ref('')
const viewportWidth = ref(typeof window === 'undefined' ? 1024 : window.innerWidth)
const widthDraft = ref(String(props.customWidth))
const heightDraft = ref(String(props.customHeight))
const widthFocused = ref(false)
const heightFocused = ref(false)

const bounds = computed(() => customBounds(props.sizeRanges))
const currentGroup = computed(() => RATIO_GROUPS[group.value])
const resolutions = computed(() => orderedResolutions(props.resolutionChoices))
const presetPixels = computed(() => resolvePresetPixels(props.sizeRanges, props.aspectRatio, props.size))
const outputPixels = computed(() => {
  if (props.useCustomSize) {
    return { width: props.customWidth, height: props.customHeight }
  }
  return presetPixels.value
})
const outputLabel = computed(() => (
  outputPixels.value ? formatPixels(outputPixels.value.width, outputPixels.value.height) : '—'
))
const maxSide = computed(() => {
  if (props.compact) {
    return viewportWidth.value <= 480 ? 118 : 142
  }
  return viewportWidth.value <= 480 ? 200 : 248
})
const frame = computed(() => {
  if (outputPixels.value) {
    return frameSize(outputPixels.value.width, outputPixels.value.height, maxSide.value)
  }
  const [rawW, rawH] = props.aspectRatio.split(':').map(Number)
  return frameSize(rawW || 3, rawH || 5, maxSide.value)
})
const stageTag = computed(() => (
  props.useCustomSize ? `自訂 · ${outputLabel.value}` : `${props.aspectRatio} · ${outputLabel.value}`
))
const cropHint = computed(() => {
  if (!outputPixels.value) {
    return cropLabel(...(props.aspectRatio.split(':').map(Number) as [number, number]))
  }
  return cropLabel(outputPixels.value.width, outputPixels.value.height)
})
const customHint = computed(() => {
  if (props.sizeConfigError) {
    return props.sizeConfigError
  }
  const item = bounds.value
  return `寬 ${item.minWidth}–${item.maxWidth}、高 ${item.minHeight}–${item.maxHeight}，需為 ${item.step} 的倍數（輸入後自動吸附）`
})

function syncGroupFromRatio(ratio: string) {
  const known = RATIO_GROUP_KEYS.some((key) => ratioInGroup(key, ratio))
  if (!known) {
    group.value = 'portrait'
    moreOpen.value = false
    emit('update:aspectRatio', '3:5')
    return
  }
  if (ratioInGroup(group.value, ratio)) {
    if (currentGroup.value.more.includes(ratio)) {
      moreOpen.value = true
    }
    return
  }
  const next = groupForRatio(ratio)
  group.value = next.group
  moreOpen.value = next.more
}

function selectGroup(next: RatioGroupKey) {
  group.value = next
  customMsg.value = ''
  emit('update:useCustomSize', false)
  const item = RATIO_GROUPS[next]
  if (item.more.includes(props.aspectRatio)) {
    moreOpen.value = true
    return
  }
  if (!item.main.includes(props.aspectRatio)) {
    emit('update:aspectRatio', item.main[0] ?? '3:5')
    moreOpen.value = false
  }
}

function selectRatio(ratio: string) {
  customMsg.value = ''
  emit('update:useCustomSize', false)
  emit('update:aspectRatio', ratio)
}

function selectResolution(value: string) {
  customMsg.value = ''
  emit('update:useCustomSize', false)
  emit('update:size', value)
}

function toggleCustom() {
  customMsg.value = ''
  if (props.useCustomSize) {
    emit('update:useCustomSize', false)
    return
  }
  const pixels = presetPixels.value ?? { width: props.customWidth, height: props.customHeight }
  const item = bounds.value
  emit('update:customWidth', snapCustomValue(pixels.width, item.minWidth, item.maxWidth, item.step))
  emit('update:customHeight', snapCustomValue(pixels.height, item.minHeight, item.maxHeight, item.step))
  emit('update:useCustomSize', true)
}

function swapCustom() {
  const item = bounds.value
  const nextWidth = snapCustomValue(props.customHeight, item.minWidth, item.maxWidth, item.step)
  const nextHeight = snapCustomValue(props.customWidth, item.minHeight, item.maxHeight, item.step)
  emit('update:customWidth', nextWidth)
  emit('update:customHeight', nextHeight)
  customMsg.value = ''
}

function applyCustom(axis: 'width' | 'height', value: number) {
  const item = bounds.value
  if (axis === 'width') {
    emit('update:customWidth', snapCustomValue(value, item.minWidth, item.maxWidth, item.step))
  } else {
    emit('update:customHeight', snapCustomValue(value, item.minHeight, item.maxHeight, item.step))
  }
}

function commitDraft(axis: 'width' | 'height', raw: string) {
  const digits = raw.trim()
  const parsed = Number.parseInt(digits.replace(/[^0-9]/g, ''), 10)
  const current = axis === 'width' ? props.customWidth : props.customHeight
  if (!/^\d+$/.test(digits) || !Number.isFinite(parsed)) {
    customMsg.value = '請輸入數字，已還原原值'
    if (axis === 'width') {
      widthDraft.value = String(current)
    } else {
      heightDraft.value = String(current)
    }
    return
  }
  const item = bounds.value
  const min = axis === 'width' ? item.minWidth : item.minHeight
  const max = axis === 'width' ? item.maxWidth : item.maxHeight
  const fixed = snapCustomValue(parsed, min, max, item.step)
  applyCustom(axis, parsed)
  customMsg.value = fixed !== parsed
    ? `已調整為 ${fixed}（範圍 ${min}–${max}、${item.step} 的倍數）`
    : ''
}

function onDraftKey(axis: 'width' | 'height', event: KeyboardEvent) {
  const target = event.target as HTMLInputElement
  if (event.key === 'Enter') {
    event.preventDefault()
    commitDraft(axis, target.value)
    target.blur()
    return
  }
  if (event.key === 'Escape') {
    event.preventDefault()
    const current = axis === 'width' ? props.customWidth : props.customHeight
    if (axis === 'width') {
      widthDraft.value = String(current)
    } else {
      heightDraft.value = String(current)
    }
    customMsg.value = ''
    target.blur()
    return
  }
  if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
    event.preventDefault()
    const item = bounds.value
    const current = axis === 'width' ? props.customWidth : props.customHeight
    const next = current + (event.key === 'ArrowUp' ? item.step : -item.step)
    applyCustom(axis, next)
    customMsg.value = ''
  }
}

function onTrackKey(event: KeyboardEvent) {
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') {
    return
  }
  const track = event.currentTarget as HTMLElement
  const buttons = [...track.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')]
  const index = buttons.indexOf(event.target as HTMLButtonElement)
  if (index < 0 || !buttons.length) {
    return
  }
  event.preventDefault()
  const delta = event.key === 'ArrowRight' ? 1 : -1
  const next = buttons[(index + delta + buttons.length) % buttons.length]
  next?.focus()
  next?.click()
}

function resolutionLabel(item: string) {
  if (props.useCustomSize) {
    return '—'
  }
  const pixels = resolvePresetPixels(props.sizeRanges, props.aspectRatio, item)
  return pixels ? formatPixels(pixels.width, pixels.height) : ''
}

function onResize() {
  viewportWidth.value = window.innerWidth
}

watch(
  () => props.aspectRatio,
  (ratio) => {
    syncGroupFromRatio(ratio)
  },
  { immediate: true },
)

watch(
  () => props.customWidth,
  (value) => {
    if (!widthFocused.value) {
      widthDraft.value = String(value)
    }
  },
)

watch(
  () => props.customHeight,
  (value) => {
    if (!heightFocused.value) {
      heightDraft.value = String(value)
    }
  },
)

watch(bounds, (item) => {
  if (!props.useCustomSize) {
    return
  }
  const nextWidth = snapCustomValue(props.customWidth, item.minWidth, item.maxWidth, item.step)
  const nextHeight = snapCustomValue(props.customHeight, item.minHeight, item.maxHeight, item.step)
  if (nextWidth !== props.customWidth) {
    emit('update:customWidth', nextWidth)
  }
  if (nextHeight !== props.customHeight) {
    emit('update:customHeight', nextHeight)
  }
})

onMounted(() => {
  window.addEventListener('resize', onResize)
})

onUnmounted(() => {
  window.removeEventListener('resize', onResize)
})
</script>

<template>
  <section class="ratio-stage" :class="{ compact: props.compact }" aria-label="畫面比例與解析度">
    <div class="stage">
      <div class="frame" :style="{ width: `${frame.width}px`, height: `${frame.height}px` }">
        <svg viewBox="0 0 100 140" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
          <path d="M8 140 V55 Q8 8 50 8 Q92 8 92 55 V140" fill="none" stroke="rgba(255,255,255,.55)" stroke-width="2" />
          <circle cx="50" cy="42" r="13" fill="#3d2f2a" />
          <path d="M50 55 C36 58 30 78 28 140 L72 140 C70 78 64 58 50 55Z" fill="#3d2f2a" opacity=".88" />
          <path d="M37 40 Q50 22 63 40 L60 72 Q50 60 40 72Z" fill="#d9d9d9" />
        </svg>
        <div v-if="showGrid" class="grid" />
        <div class="tag">{{ stageTag }}</div>
        <div class="crop">{{ cropHint }}</div>
      </div>
    </div>

    <div class="lbl">
      長寬比
      <span>目前輸出 {{ outputLabel }}</span>
    </div>

    <div class="track" role="group" aria-label="方向" @keydown="onTrackKey">
      <button
        v-for="key in RATIO_GROUP_KEYS"
        :key="key"
        class="cell"
        type="button"
        :class="{ on: group === key && !useCustomSize }"
        :aria-pressed="group === key && !useCustomSize"
        @click="selectGroup(key)"
      >
        <span
          class="mini"
          :style="{ width: `${RATIO_GROUPS[key].icon[0]}px`, height: `${RATIO_GROUPS[key].icon[1]}px` }"
        />
        {{ RATIO_GROUPS[key].label }}
      </button>
    </div>

    <div class="track ratio-track" role="group" aria-label="比例" @keydown="onTrackKey">
      <button
        v-for="ratio in currentGroup.main"
        :key="ratio"
        class="cell"
        type="button"
        :class="{ on: !useCustomSize && aspectRatio === ratio }"
        :aria-pressed="!useCustomSize && aspectRatio === ratio"
        @click="selectRatio(ratio)"
      >
        <span
          class="mini"
          :style="{ width: `${miniIconSize(ratio).width}px`, height: `${miniIconSize(ratio).height}px` }"
        />
        {{ ratio }}
      </button>
      <button
        v-if="currentGroup.more.length"
        class="cell"
        type="button"
        :class="{ on: moreOpen }"
        :aria-expanded="moreOpen"
        @click="moreOpen = !moreOpen"
      >
        <span class="more-caret" :class="{ open: moreOpen }">▾</span>
        更多
      </button>
    </div>

    <div v-if="currentGroup.more.length" class="more-wrap" :class="{ open: moreOpen }">
      <div class="track more-row" role="group" aria-label="更多比例" @keydown="onTrackKey">
        <button
          v-for="ratio in currentGroup.more"
          :key="ratio"
          class="cell"
          type="button"
          :class="{ on: !useCustomSize && aspectRatio === ratio }"
          :aria-pressed="!useCustomSize && aspectRatio === ratio"
          @click="selectRatio(ratio)"
        >
          <span
            class="mini"
            :style="{ width: `${miniIconSize(ratio).width}px`, height: `${miniIconSize(ratio).height}px` }"
          />
          {{ ratio }}
        </button>
      </div>
    </div>

    <div class="pills">
      <button
        class="pill"
        type="button"
        :class="{ on: showGrid }"
        :aria-pressed="showGrid"
        @click="showGrid = !showGrid"
      >
        ▦ 三分線
      </button>
      <button
        class="pill"
        type="button"
        :class="{ on: useCustomSize }"
        :aria-pressed="useCustomSize"
        @click="toggleCustom"
      >
        ⇋ 自定義尺寸
      </button>
    </div>

    <div class="custom" :class="{ open: useCustomSize }">
      <div class="chead">
        <span>點數字可直接輸入，Enter 確認</span>
        <button class="swap" type="button" @click="swapCustom">寬高互換 ⇄</button>
      </div>
      <div class="crow">
        <span>寬</span>
        <input
          type="range"
          :min="bounds.minWidth"
          :max="bounds.maxWidth"
          :step="bounds.step"
          :value="customWidth"
          aria-label="寬度滑桿"
          @input="applyCustom('width', Number(($event.target as HTMLInputElement).value))"
        >
        <input
          v-model="widthDraft"
          class="num"
          inputmode="numeric"
          aria-label="自定義寬度"
          @focus="widthFocused = true; ($event.target as HTMLInputElement).select()"
          @blur="widthFocused = false; if (widthDraft !== String(customWidth)) commitDraft('width', widthDraft)"
          @keydown="onDraftKey('width', $event)"
        >
      </div>
      <div class="crow">
        <span>高</span>
        <input
          type="range"
          :min="bounds.minHeight"
          :max="bounds.maxHeight"
          :step="bounds.step"
          :value="customHeight"
          aria-label="高度滑桿"
          @input="applyCustom('height', Number(($event.target as HTMLInputElement).value))"
        >
        <input
          v-model="heightDraft"
          class="num"
          inputmode="numeric"
          aria-label="自定義高度"
          @focus="heightFocused = true; ($event.target as HTMLInputElement).select()"
          @blur="heightFocused = false; if (heightDraft !== String(customHeight)) commitDraft('height', heightDraft)"
          @keydown="onDraftKey('height', $event)"
        >
      </div>
      <div class="msg" role="status">{{ customMsg }}</div>
      <div class="hint">{{ customHint }}</div>
    </div>

    <div class="lbl">解析度</div>
    <div class="track" role="group" aria-label="解析度" @keydown="onTrackKey">
      <button
        v-for="item in resolutions"
        :key="item"
        class="cell"
        type="button"
        :class="{ on: !useCustomSize && size === item }"
        :aria-pressed="!useCustomSize && size === item"
        @click="selectResolution(item)"
      >
        {{ item }}
        <small>{{ resolutionLabel(item) }}</small>
      </button>
    </div>
    <p v-if="membershipHint" class="hint membership">{{ membershipHint }}</p>
  </section>
</template>

<style scoped>
.ratio-stage {
  margin: 0 0 1rem;
}

.stage {
  display: flex;
  align-items: center;
  justify-content: center;
  position: relative;
  overflow: hidden;
  height: 292px;
  border: 1px solid var(--color-border);
  border-radius: 16px;
  background: var(--color-background-mute);
}

.frame {
  position: relative;
  overflow: hidden;
  border: 2px solid var(--color-accent);
  border-radius: 6px;
  background: linear-gradient(180deg, #b8d4c8, #e8dfc8 55%, #8a6f4d);
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.45);
  transition: width 0.38s cubic-bezier(0.2, 0.8, 0.2, 1), height 0.38s cubic-bezier(0.2, 0.8, 0.2, 1);
}

.frame svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}

.grid {
  position: absolute;
  inset: 0;
  background:
    linear-gradient(to right, transparent 33.2%, rgba(255, 255, 255, 0.45) 33.2%, rgba(255, 255, 255, 0.45) 33.6%, transparent 33.6%, transparent 66.4%, rgba(255, 255, 255, 0.45) 66.4%, rgba(255, 255, 255, 0.45) 66.8%, transparent 66.8%),
    linear-gradient(to bottom, transparent 33.2%, rgba(255, 255, 255, 0.45) 33.2%, rgba(255, 255, 255, 0.45) 33.6%, transparent 33.6%, transparent 66.4%, rgba(255, 255, 255, 0.45) 66.4%, rgba(255, 255, 255, 0.45) 66.8%, transparent 66.8%);
}

.tag,
.crop {
  position: absolute;
  color: #fff;
  white-space: nowrap;
  border-radius: 99px;
}

.tag {
  left: 8px;
  top: 8px;
  padding: 3px 8px;
  background: rgba(20, 20, 20, 0.72);
  font-size: 12px;
  font-weight: 700;
}

.crop {
  right: 8px;
  bottom: 8px;
  padding: 2px 7px;
  background: rgba(20, 20, 20, 0.55);
  font-size: 11px;
}

.lbl {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  margin: 14px 2px 7px;
  color: var(--color-heading);
  font-size: 14px;
  font-weight: 700;
}

.lbl span {
  color: var(--color-text-muted);
  font-size: 12px;
  font-weight: 400;
}

.track {
  display: flex;
  gap: 2px;
  padding: 4px;
  border: 1px solid var(--color-border);
  border-radius: 14px;
  background: var(--color-background-mute);
}

.track + .track,
.more-wrap.open {
  margin-top: 6px;
}

.cell {
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 5px;
  min-height: 44px;
  padding: 8px 2px 6px;
  border: none;
  border-radius: 11px;
  background: transparent;
  color: var(--color-text-muted);
  font-size: 13px;
  font-family: inherit;
  cursor: pointer;
  transition: background 0.18s, color 0.18s;
}

.cell small {
  font-size: 11px;
  opacity: 0.75;
}

.cell:hover {
  color: var(--color-text);
}

.cell.on {
  background: #323232;
  color: var(--color-heading);
  font-weight: 700;
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.45);
}

.cell:focus-visible,
.pill:focus-visible,
.swap:focus-visible {
  outline: 2px solid var(--color-accent);
  outline-offset: 1px;
}

.mini {
  border: 1.8px solid currentColor;
  border-radius: 3px;
}

.more-caret {
  display: flex;
  align-items: center;
  height: 24px;
  font-size: 16px;
  transition: transform 0.2s ease;
}

.more-caret.open {
  transform: rotate(180deg);
}

.more-wrap {
  display: grid;
  grid-template-rows: 0fr;
  transition: grid-template-rows 0.28s ease, margin-top 0.28s ease;
}

.more-wrap.open {
  grid-template-rows: 1fr;
}

.more-row {
  overflow: hidden;
  min-height: 0;
}

.pills {
  display: flex;
  gap: 8px;
  margin-top: 8px;
}

.pill {
  flex: 1;
  padding: 11px 4px;
  border: none;
  border-radius: 12px;
  background: var(--color-background-mute);
  color: var(--color-text-muted);
  font-size: 13px;
  font-family: inherit;
  cursor: pointer;
}

.pill.on {
  background: #323232;
  color: var(--color-accent);
  font-weight: 700;
  box-shadow: inset 0 0 0 1.5px var(--color-accent);
}

.custom {
  display: none;
  margin-top: 8px;
  padding: 10px 12px;
  border: 1px dashed var(--color-border);
  border-radius: 12px;
}

.custom.open {
  display: block;
}

.chead {
  display: flex;
  justify-content: space-between;
  align-items: center;
  color: var(--color-text-muted);
  font-size: 12px;
}

.swap {
  padding: 6px 10px;
  border: 1px solid var(--color-border);
  border-radius: 9px;
  background: #323232;
  color: var(--color-text-muted);
  font-size: 12px;
  font-family: inherit;
  cursor: pointer;
}

.crow {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 8px 0;
  color: var(--color-text-muted);
  font-size: 13px;
}

.crow input[type='range'] {
  flex: 1;
  min-width: 0;
  accent-color: var(--color-accent);
}

.num {
  width: 72px;
  padding: 7px 6px;
  border: 1px solid var(--color-border);
  border-radius: 9px;
  background: #323232;
  color: var(--color-heading);
  font-size: 14px;
  font-weight: 700;
  text-align: center;
  font-family: inherit;
  cursor: text;
}

.num:focus {
  outline: 2px solid var(--color-accent);
  border-color: var(--color-accent);
}

.msg {
  min-height: 14px;
  color: var(--color-accent);
  font-size: 11px;
}

.hint,
.membership {
  color: var(--color-text-muted);
  font-size: 11px;
}

.membership {
  margin: 8px 2px 0;
}

.ratio-stage.compact {
  margin: 0;
}

.ratio-stage.compact .stage {
  height: 164px;
  border-radius: 12px;
}

.ratio-stage.compact .lbl {
  margin: 8px 2px 5px;
  font-size: 13px;
}

.ratio-stage.compact .cell {
  gap: 3px;
  min-height: 36px;
  padding: 5px 2px 4px;
  font-size: 12px;
}

.ratio-stage.compact .pill {
  padding: 7px 4px;
  font-size: 12px;
}

.ratio-stage.compact .pills,
.ratio-stage.compact .custom {
  margin-top: 6px;
}

@media (max-width: 480px) {
  .stage {
    height: 240px;
  }

  .ratio-stage.compact .stage {
    height: 148px;
  }

  .cell {
    font-size: 12px;
  }

  .ratio-track {
    flex-wrap: nowrap;
  }
}

@media (max-width: 767px) {
  .pill,
  .ratio-stage.compact .pill,
  .ratio-stage.compact .cell,
  .cell,
  .swap,
  .num {
    min-height: 44px;
  }

  .crow input[type='range'] {
    min-height: 44px;
  }

  .pill,
  .ratio-stage.compact .pill {
    padding-top: 10px;
    padding-bottom: 10px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .frame,
  .more-wrap,
  .more-caret {
    transition: none;
  }
}
</style>
