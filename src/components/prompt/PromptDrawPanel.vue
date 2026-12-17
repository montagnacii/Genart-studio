<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { drawPrompt, type DrawResult, type DrawSlot } from '@/api/promptLibraryApi'

const CORE_SLOTS = [
  { id: 'character_count', label: '人數' },
  { id: 'camera_framing', label: '取景距離' },
  { id: 'camera_angle', label: '鏡頭角度' },
  { id: 'camera_gaze', label: '視線' },
  { id: 'pose_main', label: '姿勢' },
  { id: 'expression', label: '表情' },
  { id: 'clothing_outfit', label: '服裝' },
  { id: 'scenery_place', label: '場景' },
  { id: 'lighting_atmo', label: '光線氣氛' },
  { id: 'art_style', label: '畫風' },
] as const

const THEME_PROP = 'theme_prop'

const props = defineProps<{
  pickedCharacters: { tag: string; name: string }[]
}>()

const emit = defineEmits<{
  apply: [payload: { characterTags: string; slots: DrawSlot[] }]
}>()

const characterTags = ref(localStorage.getItem('genart.prompt.draw.character') || '')
const characterLocked = ref(localStorage.getItem('genart.prompt.draw.characterLocked') === 'on')
const themePrompt = ref('')
const minPopularity = ref(Number(localStorage.getItem('genart.prompt.draw.minPopularity') || '1000') === 5000 ? 5000 : 1000)
const locked = ref<Record<string, boolean>>({})
const bySlot = ref<Record<string, DrawSlot>>({})
const themeProp = ref<DrawSlot | null>(null)
const warning = ref('')
const error = ref('')
const status = ref('')
const loading = ref(false)
const copied = ref(false)
let copyTimer = 0

watch(characterTags, (value) => {
  localStorage.setItem('genart.prompt.draw.character', value)
})
watch(characterLocked, (value) => {
  localStorage.setItem('genart.prompt.draw.characterLocked', value ? 'on' : 'off')
})
watch(minPopularity, (value) => {
  localStorage.setItem('genart.prompt.draw.minPopularity', String(value))
})

const cards = computed(() => {
  const rows: { id: string; label: string; tag: DrawSlot | null }[] = CORE_SLOTS.map((slot) => ({
    id: slot.id,
    label: slot.label,
    tag: bySlot.value[slot.id] ?? null,
  }))
  if (themeProp.value) {
    rows.push({ id: THEME_PROP, label: '主題道具', tag: themeProp.value })
  }
  return rows
})

const assembled = computed(() => {
  const seen = new Set<string>()
  const parts: string[] = []
  const push = (raw: string | undefined | null) => {
    if (!raw) {
      return
    }
    const tag = raw.trim()
    if (!tag) {
      return
    }
    const key = tag.toLowerCase().replaceAll(' ', '_')
    if (seen.has(key)) {
      return
    }
    seen.add(key)
    parts.push(tag.replaceAll('_', ' '))
  }
  for (const piece of characterTags.value.split(',')) {
    push(piece)
  }
  for (const slot of CORE_SLOTS) {
    push(bySlot.value[slot.id]?.tagEn)
  }
  push(themeProp.value?.tagEn)
  return parts.join(', ')
})

function sourceLabel(source: DrawSlot['source'] | undefined) {
  if (source === 'theme') {
    return '主題命中'
  }
  if (source === 'locked') {
    return '鎖定'
  }
  return '隨機'
}

function lockedSlotsPayload(except?: string) {
  const next: Record<string, string> = {}
  for (const slot of CORE_SLOTS) {
    const tag = bySlot.value[slot.id]
    if (slot.id !== except && locked.value[slot.id] && tag) {
      next[slot.id] = tag.tagEn
    }
  }
  if (except !== THEME_PROP && locked.value[THEME_PROP] && themeProp.value) {
    next[THEME_PROP] = themeProp.value.tagEn
  }
  return next
}

function applyResult(result: DrawResult) {
  const next: Record<string, DrawSlot> = {}
  for (const slot of result.slots) {
    next[slot.coreSlot] = slot
    if (slot.source === 'locked') {
      locked.value[slot.coreSlot] = true
    }
  }
  bySlot.value = next
  themeProp.value = result.themeProp
  if (result.themeProp?.source === 'locked') {
    locked.value[THEME_PROP] = true
  }
  warning.value = result.warning || ''
}

async function runDraw(input: {
  withTheme: boolean
  rerollSlots?: string[]
  lockedSlots?: Record<string, string>
}) {
  error.value = ''
  status.value = ''
  warning.value = ''
  loading.value = true
  try {
    const result = await drawPrompt({
      characterTags: characterTags.value,
      themePrompt: input.withTheme ? themePrompt.value.trim() : '',
      lockedSlots: input.lockedSlots ?? lockedSlotsPayload(),
      minPopularity: minPopularity.value,
      includeRestricted: false,
      rerollSlots: input.rerollSlots,
    })
    applyResult(result)
    status.value = input.withTheme ? '已依主題抽出槽位。' : '已重骰未鎖定槽位。'
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '抽卡失敗'
  } finally {
    loading.value = false
  }
}

function parseTheme() {
  if (!themePrompt.value.trim()) {
    error.value = '請先輸入主題描述，或改按「僅重骰未鎖定槽位」。'
    return
  }
  void runDraw({ withTheme: true })
}

function rerollUnlocked() {
  void runDraw({ withTheme: false })
}

function rerollOne(slotId: string) {
  if (locked.value[slotId]) {
    return
  }
  const lockedSlots = lockedSlotsPayload(slotId)
  for (const slot of CORE_SLOTS) {
    const current = bySlot.value[slot.id]
    if (slot.id !== slotId && current && !lockedSlots[slot.id]) {
      lockedSlots[slot.id] = current.tagEn
    }
  }
  if (slotId !== THEME_PROP && themeProp.value && !lockedSlots[THEME_PROP]) {
    lockedSlots[THEME_PROP] = themeProp.value.tagEn
  }
  void runDraw({
    withTheme: false,
    rerollSlots: [slotId],
    lockedSlots,
  })
}

function toggleLock(slotId: string) {
  locked.value = { ...locked.value, [slotId]: !locked.value[slotId] }
}

function bringCharacters() {
  const tags = props.pickedCharacters.map((item) => item.tag).filter(Boolean)
  if (!tags.length) {
    error.value = '右側 Prompt 籃還沒有角色。請先在 Characters 頁加入。'
    return
  }
  characterTags.value = tags.join(', ')
  characterLocked.value = true
}

async function copyPrompt() {
  try {
    await navigator.clipboard.writeText(assembled.value)
    copied.value = true
    window.clearTimeout(copyTimer)
    copyTimer = window.setTimeout(() => {
      copied.value = false
    }, 1400)
  } catch {
    error.value = '複製失敗'
  }
}

function sendToBasket() {
  const slots = [
    ...CORE_SLOTS.map((slot) => bySlot.value[slot.id]).filter((item): item is DrawSlot => Boolean(item)),
    ...(themeProp.value ? [themeProp.value] : []),
  ]
  emit('apply', { characterTags: characterTags.value, slots })
}

function heatLabel(value: number) {
  return value.toLocaleString()
}
</script>

<template>
  <section class="draw">
    <header class="block">
      <h2>固定角色</h2>
      <p>重骰時這一行不會被改寫。可直接貼 Tag，或從右側 Prompt 籃帶入已選角色。</p>
      <textarea
        v-model="characterTags"
        :readonly="characterLocked"
        rows="2"
        placeholder="例如：1girl, solo, ceobe_(arknights)"
      />
      <div class="row">
        <button type="button" :class="{ on: characterLocked }" @click="characterLocked = !characterLocked">
          {{ characterLocked ? '🔒 角色已鎖定' : '🔒 鎖定角色' }}
        </button>
        <button type="button" @click="bringCharacters">帶入已選角色</button>
      </div>
    </header>

    <div class="block">
      <h2>主題與門檻</h2>
      <input
        v-model="themePrompt"
        type="text"
        placeholder="輸入想測試的場景，例如：下雨天在窗邊看書"
      >
      <div class="row wrap">
        <button type="button" :class="{ on: minPopularity === 1000 }" @click="minPopularity = 1000">
          靈感探索 (>=1000)
        </button>
        <button type="button" :class="{ on: minPopularity === 5000 }" @click="minPopularity = 5000">
          單點嚴格 (>=5000)
        </button>
        <button class="primary" type="button" :disabled="loading" @click="parseTheme">✨ 解析主題並抽卡</button>
        <button type="button" :disabled="loading" @click="rerollUnlocked">🎲 僅重骰未鎖定槽位</button>
      </div>
      <p v-if="loading" class="note">抽卡中…</p>
      <p v-else-if="error" class="note err">{{ error }}</p>
      <p v-else-if="warning" class="note warn">{{ warning }}</p>
      <p v-else-if="status" class="note ok">{{ status }}</p>
    </div>

    <div class="grid">
      <article v-for="card in cards" :key="card.id" class="card" :class="{ locked: locked[card.id] }">
        <div class="card-head">
          <strong>{{ card.label }}</strong>
          <span class="badge" :data-source="card.tag?.source || 'empty'">
            {{ card.tag ? sourceLabel(card.tag.source) : '尚未抽出' }}
          </span>
          <div class="card-actions">
            <button type="button" :class="{ on: locked[card.id] }" :aria-label="locked[card.id] ? '解鎖' : '鎖定'" @click="toggleLock(card.id)">
              {{ locked[card.id] ? '🔒' : '🔓' }}
            </button>
            <button type="button" :disabled="locked[card.id] || loading" aria-label="單格重骰" @click="rerollOne(card.id)">🎲</button>
          </div>
        </div>
        <p class="en">{{ card.tag?.tagEn.replaceAll('_', ' ') || '—' }}</p>
        <p class="zh">{{ card.tag?.labelZh || '尚無中文名稱' }}</p>
        <p class="heat">貼文熱度 {{ card.tag ? heatLabel(card.tag.popularity) : '—' }}</p>
      </article>
    </div>

    <footer class="block output">
      <h2>組裝結果</h2>
      <textarea :value="assembled" readonly rows="4" />
      <div class="row">
        <button class="primary" type="button" :disabled="!assembled" @click="copyPrompt">
          {{ copied ? '已複製' : '一鍵複製完整 Prompt' }}
        </button>
        <button type="button" :disabled="!assembled" @click="sendToBasket">全部送入右側 Prompt 籃</button>
      </div>
    </footer>
  </section>
</template>

<style scoped>
.draw {
  display: grid;
  gap: 16px;
  min-height: 0;
  overflow: auto;
  padding: 4px 4px 28px;
  color: #111827;
  font-family: 'Microsoft JhengHei', '微軟正黑體', 'Noto Sans TC', sans-serif;
  font-size: 16px;
  font-weight: 500;
}

.block,
.card {
  border: 1px solid #d6c4a8;
  border-radius: 14px;
  background: #fff8ee;
  padding: 14px 16px;
}

.block h2,
.card-head strong {
  margin: 0;
  color: #111827;
  font-size: 16px;
  font-weight: 700;
}

.block p {
  margin: 6px 0 10px;
  color: #1f2937;
}

.block input,
.block textarea,
.output textarea {
  width: 100%;
  box-sizing: border-box;
  border: 1px solid #c4b39a;
  border-radius: 10px;
  background: #fffdf8;
  padding: 10px 12px;
  color: #111827;
  font: inherit;
  font-weight: 500;
}

.block textarea,
.output textarea {
  resize: vertical;
}

.row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 10px;
}

.row.wrap {
  align-items: center;
}

.row button,
.card-actions button {
  border: 1px solid #c4b39a;
  border-radius: 999px;
  background: #f4ead8;
  padding: 8px 14px;
  color: #111827;
  font: inherit;
  font-size: 15px;
  font-weight: 600;
  cursor: pointer;
}

.row button.on,
.card-actions button.on,
.row button.primary {
  background: #e8b84a;
  border-color: #c4921f;
}

.row button:disabled,
.card-actions button:disabled {
  cursor: not-allowed;
  opacity: 0.55;
}

.note {
  margin: 10px 0 0;
  color: #1f2937;
}

.note.err {
  color: #9a3412;
}

.note.warn {
  color: #9a3412;
}

.note.ok {
  color: #166534;
}

.grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
  gap: 12px;
}

.card {
  display: grid;
  gap: 6px;
}

.card.locked {
  outline: 2px solid #c4921f;
}

.card-head {
  display: grid;
  grid-template-columns: 1fr auto auto;
  gap: 8px;
  align-items: center;
}

.badge {
  border-radius: 999px;
  background: #efe4d0;
  padding: 2px 8px;
  color: #111827;
  font-size: 13px;
  font-weight: 700;
}

.badge[data-source='theme'] {
  background: #dbeafe;
}

.badge[data-source='locked'] {
  background: #fde68a;
}

.badge[data-source='random'] {
  background: #dcfce7;
}

.card-actions {
  display: flex;
  gap: 4px;
}

.card-actions button {
  width: 38px;
  padding: 6px 0;
}

.en,
.zh,
.heat {
  margin: 0;
  color: #1f2937;
}

.en {
  font-weight: 700;
}

.heat {
  font-size: 14px;
  font-weight: 600;
}
</style>
