<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import type { MangaLayoutItem } from '@/api/mangaApi'

const props = defineProps<{
  canvasWidth: number
  canvasHeight: number
  items: MangaLayoutItem[]
  selectedId: string | null
  backgroundImageUrl?: string | null
  showBackground?: boolean
}>()

const emit = defineEmits<{
  (e: 'select', id: string | null): void
  (e: 'update-bbox', payload: { id: string; bbox: [number, number, number, number] }): void
}>()

const boardRef = ref<HTMLElement | null>(null)

type DragMode = 'move' | 'nw' | 'ne' | 'sw' | 'se'
type DragState = {
  id: string
  mode: DragMode
  startClientX: number
  startClientY: number
  origBbox: [number, number, number, number]
  scaleX: number
  scaleY: number
}

const dragState = ref<DragState | null>(null)

const aspectStyle = computed(() => ({
  aspectRatio: `${props.canvasWidth} / ${props.canvasHeight}`,
}))

const sortedItems = computed(() => {
  const order: Record<string, number> = { panel: 0, character: 1, bubble: 2 }
  return [...props.items].sort((a, b) => (order[a.type] ?? 0) - (order[b.type] ?? 0))
})

function boxStyle(item: MangaLayoutItem) {
  const [x1, y1, x2, y2] = item.bbox
  const left = (x1 / props.canvasWidth) * 100
  const top = (y1 / props.canvasHeight) * 100
  const width = ((x2 - x1) / props.canvasWidth) * 100
  const height = ((y2 - y1) / props.canvasHeight) * 100
  return {
    left: `${left}%`,
    top: `${top}%`,
    width: `${Math.max(0.5, width)}%`,
    height: `${Math.max(0.5, height)}%`,
  }
}

function startDrag(event: PointerEvent, item: MangaLayoutItem, mode: DragMode) {
  event.stopPropagation()
  event.preventDefault()
  emit('select', item.id)

  const board = boardRef.value
  if (!board) return
  const rect = board.getBoundingClientRect()
  if (rect.width <= 0 || rect.height <= 0) return

  dragState.value = {
    id: item.id,
    mode,
    startClientX: event.clientX,
    startClientY: event.clientY,
    origBbox: [...item.bbox] as [number, number, number, number],
    scaleX: props.canvasWidth / rect.width,
    scaleY: props.canvasHeight / rect.height,
  }

  window.addEventListener('pointermove', onPointerMove)
  window.addEventListener('pointerup', onPointerUp)
}

function onPointerMove(event: PointerEvent) {
  const state = dragState.value
  if (!state) return

  const dx = Math.round((event.clientX - state.startClientX) * state.scaleX)
  const dy = Math.round((event.clientY - state.startClientY) * state.scaleY)
  const [ox1, oy1, ox2, oy2] = state.origBbox
  const minSize = 24
  const maxW = props.canvasWidth
  const maxH = props.canvasHeight

  let x1 = ox1
  let y1 = oy1
  let x2 = ox2
  let y2 = oy2

  if (state.mode === 'move') {
    const w = ox2 - ox1
    const h = oy2 - oy1
    x1 = Math.max(0, Math.min(maxW - w, ox1 + dx))
    y1 = Math.max(0, Math.min(maxH - h, oy1 + dy))
    x2 = x1 + w
    y2 = y1 + h
  } else {
    if (state.mode === 'nw' || state.mode === 'sw') {
      x1 = Math.max(0, Math.min(ox2 - minSize, ox1 + dx))
    }
    if (state.mode === 'ne' || state.mode === 'se') {
      x2 = Math.min(maxW, Math.max(ox1 + minSize, ox2 + dx))
    }
    if (state.mode === 'nw' || state.mode === 'ne') {
      y1 = Math.max(0, Math.min(oy2 - minSize, oy1 + dy))
    }
    if (state.mode === 'sw' || state.mode === 'se') {
      y2 = Math.min(maxH, Math.max(oy1 + minSize, oy2 + dy))
    }
  }

  emit('update-bbox', {
    id: state.id,
    bbox: [Math.round(x1), Math.round(y1), Math.round(x2), Math.round(y2)],
  })
}

function onPointerUp() {
  dragState.value = null
  window.removeEventListener('pointermove', onPointerMove)
  window.removeEventListener('pointerup', onPointerUp)
}

onBeforeUnmount(() => {
  window.removeEventListener('pointermove', onPointerMove)
  window.removeEventListener('pointerup', onPointerUp)
})
</script>

<template>
  <div class="canvas-stage">
    <div
      ref="boardRef"
      class="canvas-board"
      :style="aspectStyle"
      @pointerdown="emit('select', null)"
    >
      <img
        v-if="showBackground && backgroundImageUrl"
        :src="backgroundImageUrl"
        alt="生成成品預覽"
        class="canvas-bg-image"
      />

      <div
        v-for="item in sortedItems"
        :key="item.id"
        class="canvas-box"
        :class="[`type-${item.type}`, { selected: item.id === selectedId }]"
        :style="boxStyle(item)"
        @pointerdown="startDrag($event, item, 'move')"
      >
        <div class="box-tag">
          <span class="box-type">{{ item.type }}</span>
          <span class="box-id">{{ item.id }}</span>
          <span v-if="item.type === 'character' && item.ref" class="box-meta">
            {{ item.ref }}{{ item.variant ? `/${item.variant}` : '' }}
          </span>
        </div>

        <p v-if="item.type === 'bubble' && item.text" class="box-bubble-text">
          {{ item.text }}
        </p>
        <p v-else-if="item.desc" class="box-desc">
          {{ item.desc }}
        </p>

        <span class="box-coords">
          {{ item.bbox[0] }}, {{ item.bbox[1] }} → {{ item.bbox[2] }}, {{ item.bbox[3] }}
        </span>

        <template v-if="item.id === selectedId">
          <span class="handle nw" @pointerdown="startDrag($event, item, 'nw')"></span>
          <span class="handle ne" @pointerdown="startDrag($event, item, 'ne')"></span>
          <span class="handle sw" @pointerdown="startDrag($event, item, 'sw')"></span>
          <span class="handle se" @pointerdown="startDrag($event, item, 'se')"></span>
        </template>
      </div>
    </div>

    <div class="canvas-footer">
      <span>畫布 {{ canvasWidth }} × {{ canvasHeight }} px</span>
      <span class="legend">
        <i class="dot panel"></i>Panel
        <i class="dot character"></i>Character
        <i class="dot bubble"></i>Bubble
      </span>
    </div>
  </div>
</template>

<style scoped>
.canvas-stage {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.6rem;
  width: 100%;
}

.canvas-board {
  position: relative;
  width: 100%;
  max-width: 540px;
  max-height: 700px;
  background:
    linear-gradient(rgba(255, 255, 255, 0.03) 1px, transparent 1px) 0 0 / 24px 24px,
    linear-gradient(90deg, rgba(255, 255, 255, 0.03) 1px, transparent 1px) 0 0 / 24px 24px,
    #141518;
  border: 1px solid rgba(196, 146, 74, 0.45);
  overflow: hidden;
  user-select: none;
  touch-action: none;
}

.canvas-bg-image {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  opacity: 0.45;
  pointer-events: none;
}

.canvas-box {
  position: absolute;
  border: 1.5px solid;
  padding: 0.2rem 0.3rem;
  cursor: move;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  transition: box-shadow 120ms ease;
}

.canvas-box.type-panel {
  border-color: rgba(229, 185, 107, 0.85);
  background: rgba(229, 185, 107, 0.08);
}

.canvas-box.type-character {
  border-color: rgba(110, 198, 152, 0.9);
  background: rgba(110, 198, 152, 0.14);
}

.canvas-box.type-bubble {
  border-color: rgba(122, 178, 255, 0.95);
  background: rgba(122, 178, 255, 0.16);
  border-radius: 6px;
}

.canvas-box.selected {
  box-shadow: 0 0 0 2px #fff, 0 4px 16px rgba(0, 0, 0, 0.45);
  z-index: 10;
  overflow: visible;
}

.box-tag {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem;
  align-items: center;
  font-size: 0.68rem;
  line-height: 1.1;
  pointer-events: none;
}

.box-type {
  text-transform: uppercase;
  font-weight: 700;
  letter-spacing: 0.05em;
  color: var(--color-heading);
}

.box-id {
  font-family: 'JetBrains Mono', ui-monospace, monospace;
  color: rgba(244, 241, 234, 0.85);
}

.box-meta {
  color: #8ee2b6;
  font-family: 'JetBrains Mono', ui-monospace, monospace;
}

.box-bubble-text {
  margin: 0.15rem 0;
  font-size: 0.78rem;
  color: #eef5ff;
  font-weight: 600;
  line-height: 1.25;
  overflow: hidden;
  text-overflow: ellipsis;
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  pointer-events: none;
}

.box-desc {
  margin: 0.15rem 0;
  font-size: 0.7rem;
  color: rgba(244, 241, 234, 0.75);
  line-height: 1.2;
  overflow: hidden;
  text-overflow: ellipsis;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  pointer-events: none;
}

.box-coords {
  font-size: 0.62rem;
  font-family: 'JetBrains Mono', ui-monospace, monospace;
  color: rgba(244, 241, 234, 0.55);
  pointer-events: none;
}

.handle {
  position: absolute;
  width: 10px;
  height: 10px;
  background: #e5b96b;
  border: 1.5px solid #121212;
  border-radius: 2px;
  z-index: 20;
}

.handle.nw {
  top: -5px;
  left: -5px;
  cursor: nwse-resize;
}

.handle.ne {
  top: -5px;
  right: -5px;
  cursor: nesw-resize;
}

.handle.sw {
  bottom: -5px;
  left: -5px;
  cursor: nesw-resize;
}

.handle.se {
  bottom: -5px;
  right: -5px;
  cursor: nwse-resize;
}

.canvas-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  width: 100%;
  max-width: 540px;
  font-size: 0.78rem;
  color: var(--color-text-muted);
}

.legend {
  display: flex;
  align-items: center;
  gap: 0.6rem;
}

.dot {
  display: inline-block;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  margin-right: 0.25rem;
}

.dot.panel {
  background: #e5b96b;
}

.dot.character {
  background: #6ec698;
}

.dot.bubble {
  background: #7ab2ff;
}
</style>
