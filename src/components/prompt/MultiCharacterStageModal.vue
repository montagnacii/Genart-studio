<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { PromptCharacter } from '@/api/promptLibraryApi'
import LibraryThumb from '@/components/prompt/LibraryThumb.vue'

export type StageHorizontal = 'left' | 'center' | 'right'
export type StageDepth = 'foreground' | 'normal' | 'background'

export type StagedCharacter = {
  character: PromptCharacter
  horizontal: StageHorizontal
  depth: StageDepth
}

const props = defineProps<{
  slots: StagedCharacter[]
  getThumbSrc: (character: PromptCharacter) => string
}>()

const emit = defineEmits<{
  close: []
  clear: []
  remove: [tag: string]
  updatePosition: [tag: string, patch: { horizontal?: StageHorizontal; depth?: StageDepth }]
  swap: [indexA: number, indexB: number]
  applyToBasket: [prompt: string]
}>()

const HORIZONTAL_OPTIONS: { value: StageHorizontal; label: string }[] = [
  { value: 'left', label: '左' },
  { value: 'center', label: '中' },
  { value: 'right', label: '右' },
]

const DEPTH_OPTIONS: { value: StageDepth; label: string }[] = [
  { value: 'foreground', label: '前' },
  { value: 'normal', label: '預設' },
  { value: 'background', label: '後' },
]

const HORIZONTAL_ORDER: Record<StageHorizontal, number> = {
  left: 0,
  center: 1,
  right: 2,
}

const interactionNote = ref('')
const customPrompt = ref('')
const isEdited = ref(false)
const copied = ref(false)
let copyTimer = 0

function normalizeTag(raw: string) {
  return raw.replaceAll('_', ' ').replace(/\s+/g, ' ').trim()
}

function dedupeTags(list: string[]) {
  const seen = new Set<string>()
  const out: string[] = []
  for (const item of list) {
    const clean = normalizeTag(item)
    if (!clean) {
      continue
    }
    const key = clean.toLowerCase()
    if (seen.has(key)) {
      continue
    }
    seen.add(key)
    out.push(clean)
  }
  return out
}

function positionPrefix(horizontal: StageHorizontal, depth: StageDepth) {
  const h = horizontal === 'left'
    ? 'On the left'
    : horizontal === 'right'
      ? 'On the right'
      : 'In the center'
  if (depth === 'foreground') {
    return `${h} in the foreground,`
  }
  if (depth === 'background') {
    return `${h} in the background,`
  }
  return `${h},`
}

function detectGender(character: PromptCharacter): 'girl' | 'boy' | 'other' {
  const lowered = (character.tags ?? []).map((t) => normalizeTag(t).toLowerCase())
  if (lowered.includes('1boy') || lowered.includes('boy')) {
    return 'boy'
  }
  if (lowered.includes('1girl') || lowered.includes('girl')) {
    return 'girl'
  }
  return 'girl'
}

function countHeader(slots: StagedCharacter[]) {
  let girls = 0
  let boys = 0
  let others = 0
  for (const slot of slots) {
    const g = detectGender(slot.character)
    if (g === 'girl') girls += 1
    else if (g === 'boy') boys += 1
    else others += 1
  }
  const parts: string[] = []
  if (girls > 0) parts.push(girls === 1 ? '1girl' : `${girls}girls`)
  if (boys > 0) parts.push(boys === 1 ? '1boy' : `${boys}boys`)
  if (others > 0) parts.push(others === 1 ? '1other' : `${others}others`)
  return parts
}

function characterCoreTags(character: PromptCharacter, globalSeriesKeys: Set<string>) {
  const rawTrigger = (character.trigger || character.tag).split(/[,，]/).map(normalizeTag).filter(Boolean)
  const triggerParts = rawTrigger.filter((part) => !globalSeriesKeys.has(part.toLowerCase()))
  const baseTrigger = triggerParts.length > 0 ? triggerParts : [normalizeTag(character.tag)]
  const featureTags = (character.tags ?? []).map(normalizeTag).filter(Boolean)
  return dedupeTags([...baseTrigger, ...featureTags])
}

const generatedPrompt = computed(() => {
  const list = props.slots
  if (list.length === 0) {
    return ''
  }

  // Single character: keep standard flat prompt behavior
  if (list.length === 1) {
    const single = list[0]!
    const rawTrigger = (single.character.trigger || single.character.tag)
      .split(/[,，]/)
      .map(normalizeTag)
      .filter(Boolean)
    const tokens = dedupeTags([...rawTrigger, ...(single.character.tags ?? [])])
    const base = tokens.join(', ')
    const extra = interactionNote.value.trim()
    return extra ? `${base}\n\n${extra}` : base
  }

  // Multi-character (2-3): Anima natural-language spatial staging format
  const seriesTags = dedupeTags(
    list
      .map((slot) => slot.character.seriesTag || '')
      .filter(Boolean),
  )
  const globalSeriesKeys = new Set(seriesTags.map((s) => s.toLowerCase()))

  const headerTokens = dedupeTags([...countHeader(list), ...seriesTags])
  const headerLine = `${headerTokens.join(', ')}.`

  const paragraphs = list.map((slot) => {
    const prefix = positionPrefix(slot.horizontal, slot.depth)
    const tags = characterCoreTags(slot.character, globalSeriesKeys)
    return `${prefix} ${tags.join(', ')}.`
  })

  const extra = interactionNote.value.trim()
  if (extra) {
    paragraphs.push(extra)
  }

  return [headerLine, ...paragraphs].join('\n\n')
})

watch(generatedPrompt, (next) => {
  if (!isEdited.value) {
    customPrompt.value = next
  }
}, { immediate: true })

function resetEdited() {
  isEdited.value = false
  customPrompt.value = generatedPrompt.value
}

function onPromptInput(event: Event) {
  customPrompt.value = (event.target as HTMLTextAreaElement).value
  isEdited.value = customPrompt.value !== generatedPrompt.value
}

const sortedPreview = computed(() =>
  [...props.slots]
    .map((slot, index) => ({ ...slot, index }))
    .sort((a, b) => HORIZONTAL_ORDER[a.horizontal] - HORIZONTAL_ORDER[b.horizontal]),
)

function positionBadge(slot: StagedCharacter) {
  const h = slot.horizontal === 'left' ? '左' : slot.horizontal === 'right' ? '右' : '中'
  const d = slot.depth === 'foreground' ? '前' : slot.depth === 'background' ? '後' : '中'
  return slot.depth === 'normal' ? h : `${h}${d}`
}

async function copyResult() {
  const text = customPrompt.value.trim()
  if (!text) {
    return
  }
  try {
    await navigator.clipboard.writeText(text)
    copied.value = true
    window.clearTimeout(copyTimer)
    copyTimer = window.setTimeout(() => {
      copied.value = false
    }, 1600)
  } catch {
    copied.value = false
  }
}

function applyResult() {
  const text = customPrompt.value.trim()
  if (!text) {
    return
  }
  emit('applyToBasket', text)
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    emit('close')
  }
}

onMounted(() => {
  window.addEventListener('keydown', onKeydown)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
  window.clearTimeout(copyTimer)
})
</script>

<template>
  <div class="stage-backdrop" role="dialog" aria-modal="true" aria-label="多角色站位組裝" @click.self="emit('close')">
    <section class="stage-modal">
      <header class="stage-head">
        <div class="stage-title">
          <h2>多角色站位組裝</h2>
          <span class="stage-count">{{ slots.length }} / 3</span>
          <span class="stage-hint">Anima 自然語言空間定位</span>
        </div>

        <div class="stage-head-actions">
          <button type="button" class="stage-btn subtle" :disabled="slots.length === 0" @click="emit('clear')">
            清空全部
          </button>
          <button type="button" class="stage-btn subtle" @click="emit('close')">
            關閉
          </button>
        </div>
      </header>

      <div class="stage-body">
        <div v-if="slots.length >= 2" class="stage-map" aria-label="站位示意">
          <span class="map-zone">左</span>
          <span class="map-zone">中</span>
          <span class="map-zone">右</span>
          <div class="map-tokens">
            <span
              v-for="item in sortedPreview"
              :key="item.character.tag"
              class="map-pill"
              :class="[`h-${item.horizontal}`, `d-${item.depth}`]"
            >
              <b>{{ item.index + 1 }}</b>
              {{ item.character.name }}（{{ positionBadge(item) }}）
            </span>
          </div>
        </div>

        <div class="stage-cards" :style="{ '--slot-cols': Math.max(1, slots.length) }">
          <article v-for="(slot, index) in slots" :key="slot.character.tag" class="slot-card">
            <div class="slot-top">
              <div class="slot-thumb">
                <LibraryThumb
                  :src="getThumbSrc(slot.character)"
                  :alt="slot.character.name"
                  :subtitle="slot.character.name"
                />
                <span class="slot-num">{{ index + 1 }}</span>
              </div>
              <div class="slot-info">
                <strong :title="slot.character.tag">{{ slot.character.name }}</strong>
                <span class="slot-tag">{{ slot.character.tag }}</span>
                <span v-if="slot.character.seriesName" class="slot-series">{{ slot.character.seriesName }}</span>
                <div class="slot-move">
                  <button
                    type="button"
                    :disabled="index === 0"
                    title="與左邊角色互換"
                    @click="emit('swap', index, index - 1)"
                  >
                    ← 互換
                  </button>
                  <button
                    type="button"
                    :disabled="index === slots.length - 1"
                    title="與右邊角色互換"
                    @click="emit('swap', index, index + 1)"
                  >
                    互換 →
                  </button>
                  <button
                    type="button"
                    class="slot-del"
                    aria-label="移除角色"
                    @click="emit('remove', slot.character.tag)"
                  >
                    移除
                  </button>
                </div>
              </div>
            </div>

            <div v-if="slots.length >= 2" class="slot-controls">
              <div class="ctrl-row">
                <span class="ctrl-label">水平站位</span>
                <div class="seg-group" role="group" aria-label="水平位置">
                  <button
                    v-for="opt in HORIZONTAL_OPTIONS"
                    :key="opt.value"
                    type="button"
                    :class="{ on: slot.horizontal === opt.value }"
                    @click="emit('updatePosition', slot.character.tag, { horizontal: opt.value })"
                  >
                    {{ opt.label }}
                  </button>
                </div>
              </div>

              <div class="ctrl-row">
                <span class="ctrl-label">前後景深</span>
                <div class="seg-group" role="group" aria-label="前後景深">
                  <button
                    v-for="opt in DEPTH_OPTIONS"
                    :key="opt.value"
                    type="button"
                    :class="{ on: slot.depth === opt.value }"
                    @click="emit('updatePosition', slot.character.tag, { depth: opt.value })"
                  >
                    {{ opt.label }}
                  </button>
                </div>
              </div>

              <p class="slot-prefix">{{ positionPrefix(slot.horizontal, slot.depth) }}</p>
            </div>
            <p v-else class="slot-single-note">目前已選 1 位角色（維持單角色格式）；再選 1～2 位即可啟用空間站位。</p>
          </article>
        </div>

        <div class="stage-interaction">
          <label for="stage-interaction-input">全域互動 / 場景補充（選填）</label>
          <input
            id="stage-interaction-input"
            v-model="interactionNote"
            type="text"
            placeholder="例如：holding hands, smiling at each other, outdoor park, sunset"
          >
        </div>

        <div class="stage-output">
          <div class="output-head">
            <label for="stage-prompt-output">組裝結果（可直接微調）</label>
            <button v-if="isEdited" type="button" class="reset-link" @click="resetEdited">
              恢復自動組裝
            </button>
          </div>
          <textarea
            id="stage-prompt-output"
            :value="customPrompt"
            rows="7"
            spellcheck="false"
            @input="onPromptInput"
          ></textarea>
        </div>
      </div>

      <footer class="stage-foot">
        <button type="button" class="stage-btn" :disabled="!customPrompt.trim()" @click="copyResult">
          {{ copied ? '✓ 已複製 Prompt' : '複製組裝 Prompt' }}
        </button>
        <button type="button" class="stage-btn gold" :disabled="!customPrompt.trim()" @click="applyResult">
          ＋ 寫入 Prompt 組裝欄
        </button>
      </footer>
    </section>
  </div>
</template>

<style scoped>
.stage-backdrop {
  position: fixed;
  inset: 0;
  z-index: 46;
  display: grid;
  place-items: center;
  padding: 16px;
  background: rgba(18, 20, 18, 0.58);
  backdrop-filter: blur(4px);
}

.stage-modal {
  width: min(1060px, 100%);
  max-height: calc(100vh - 32px);
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px 18px;
  border: 1px solid #d6c4a8;
  border-radius: 18px;
  background: #fff8ee;
  color: #1e2420;
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.28);
  overflow: hidden;
}

.stage-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding-bottom: 10px;
  border-bottom: 1px solid #e7dac5;
}

.stage-title {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.stage-title h2 {
  margin: 0;
  font-size: 18px;
  font-weight: 700;
}

.stage-count {
  display: inline-grid;
  place-items: center;
  height: 24px;
  padding: 0 9px;
  border-radius: 999px;
  background: #e5b96b;
  color: #1e2420;
  font-size: 12px;
  font-weight: 700;
}

.stage-hint {
  font-size: 13px;
  color: #6b6154;
}

.stage-head-actions {
  display: flex;
  gap: 8px;
}

.stage-body {
  display: grid;
  gap: 12px;
  overflow-y: auto;
  padding-right: 2px;
}

.stage-map {
  position: relative;
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 6px;
  padding: 8px 10px;
  border: 1px dashed #d6c4a8;
  border-radius: 12px;
  background: #faf2e4;
}

.map-zone {
  text-align: center;
  font-size: 11px;
  color: #8f826f;
  letter-spacing: 0.08em;
}

.map-tokens {
  grid-column: 1 / -1;
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
}

.map-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px;
  border: 1px solid #d6c4a8;
  border-radius: 999px;
  background: #fffdf8;
  font-size: 12px;
  font-weight: 600;
}

.map-pill b {
  display: inline-grid;
  place-items: center;
  width: 18px;
  height: 18px;
  border-radius: 999px;
  background: #e5b96b;
  font-size: 11px;
}

.map-pill.d-foreground {
  border-color: #c9963d;
  background: #fbf0d8;
}

.map-pill.d-background {
  opacity: 0.78;
  border-style: dashed;
}

.stage-cards {
  display: grid;
  grid-template-columns: repeat(var(--slot-cols, 2), minmax(0, 1fr));
  gap: 12px;
}

.slot-card {
  display: grid;
  gap: 10px;
  padding: 12px;
  border: 1px solid #e3d5bf;
  border-radius: 14px;
  background: #fffdf8;
}

.slot-top {
  display: flex;
  gap: 10px;
  align-items: flex-start;
}

.slot-thumb {
  position: relative;
  width: 68px;
  height: 92px;
  flex: none;
  border-radius: 10px;
  overflow: hidden;
  background: #efe6d6;
}

.slot-num {
  position: absolute;
  top: 5px;
  left: 5px;
  width: 20px;
  height: 20px;
  display: grid;
  place-items: center;
  border-radius: 999px;
  background: #e5b96b;
  color: #1e2420;
  font-size: 11px;
  font-weight: 700;
}

.slot-info {
  min-width: 0;
  flex: 1;
  display: grid;
  gap: 3px;
}

.slot-info strong {
  font-size: 15px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.slot-tag,
.slot-series {
  font-size: 12px;
  color: #6b6154;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.slot-move {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 6px;
}

.slot-move button {
  height: 26px;
  padding: 0 8px;
  border: 1px solid #d9c8ae;
  border-radius: 8px;
  background: #fff8ee;
  color: #4b4339;
  font-size: 12px;
  cursor: pointer;
}

.slot-move button:hover:not(:disabled) {
  background: #f3e6d0;
}

.slot-move button:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.slot-move button.slot-del:hover {
  border-color: #d98282;
  color: #b42318;
  background: #fef2f2;
}

.slot-controls {
  display: grid;
  gap: 8px;
  padding-top: 8px;
  border-top: 1px solid #efe5d5;
}

.ctrl-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.ctrl-label {
  font-size: 12px;
  font-weight: 600;
  color: #5b5347;
}

.seg-group {
  display: inline-flex;
  padding: 2px;
  border: 1px solid #d9c8ae;
  border-radius: 999px;
  background: #f6ecdc;
}

.seg-group button {
  min-width: 44px;
  height: 26px;
  padding: 0 10px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: #4b4339;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}

.seg-group button.on {
  background: #e5b96b;
  color: #1e2420;
}

.slot-prefix {
  margin: 0;
  padding: 5px 8px;
  border-radius: 8px;
  background: #f6ecdc;
  color: #5b5347;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 12px;
}

.slot-single-note {
  margin: 0;
  font-size: 12px;
  color: #6b6154;
}

.stage-interaction,
.stage-output {
  display: grid;
  gap: 6px;
}

.stage-interaction label,
.output-head label {
  font-size: 13px;
  font-weight: 600;
  color: #4b4339;
}

.stage-interaction input {
  width: 100%;
  box-sizing: border-box;
  height: 36px;
  padding: 0 12px;
  border: 1px solid #d6c4a8;
  border-radius: 10px;
  background: #fffdf8;
  color: #1e2420;
  font: inherit;
  font-size: 14px;
}

.output-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.reset-link {
  border: 0;
  background: transparent;
  color: #8c6a32;
  font-size: 12px;
  font-weight: 600;
  text-decoration: underline;
  cursor: pointer;
}

.stage-output textarea {
  width: 100%;
  box-sizing: border-box;
  padding: 10px 12px;
  border: 1px solid #d6c4a8;
  border-radius: 12px;
  background: #fffdf8;
  color: #1e2420;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 13px;
  line-height: 1.55;
  resize: vertical;
}

.stage-foot {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 8px;
  padding-top: 10px;
  border-top: 1px solid #e7dac5;
}

.stage-btn {
  height: 36px;
  padding: 0 16px;
  border: 1px solid #d6c4a8;
  border-radius: 10px;
  background: #fffdf8;
  color: #1e2420;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}

.stage-btn:hover:not(:disabled) {
  background: #f4ead9;
}

.stage-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.stage-btn.gold {
  border-color: #b9852b;
  background: linear-gradient(180deg, #f0d188 0%, #dfa847 100%);
  color: #1e2420;
  font-weight: 700;
}

.stage-btn.gold:hover:not(:disabled) {
  background: linear-gradient(180deg, #f4d896 0%, #e4b155 100%);
}

.stage-btn.subtle {
  background: transparent;
  color: #5b5347;
}

@media (max-width: 860px) {
  .stage-cards {
    grid-template-columns: 1fr;
  }
}
</style>
