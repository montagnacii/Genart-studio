<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { drawPrompt, type DrawResult, type DrawSlot } from '@/api/promptLibraryApi'
import PixaiGeneratePanel from '@/components/prompt/PixaiGeneratePanel.vue'
import { useAuth } from '@/composables/useAuth'
import { writeBasketPrompt } from '@/lib/pixaiStudioMemory'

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

type CoreSlotId = (typeof CORE_SLOTS)[number]['id']
type SyntaxMode = 'plain' | 'illustrious' | 'novelai' | 'anima'

const SLOT_IDS = CORE_SLOTS.map((slot) => slot.id)
const SLOT_KEY = 'genart.prompt.draw.enabledSlots'
const LIVE_KEY = 'genart.prompt.draw.live'
const THEME_PROP = 'theme_prop'
const POP_STEPS = [0, 100, 500, 1000, 5000, 10000] as const
const THEME_PARSE = import.meta.env.VITE_ENABLE_THEME_PARSE === 'true'
const SYNTAX_MODES = [
  { id: 'plain', label: '一般詞組' },
  { id: 'illustrious', label: 'Illustrious' },
  { id: 'novelai', label: 'NovelAI' },
  { id: 'anima', label: 'Anima' },
] as const

function loadEnabledSlots(): CoreSlotId[] {
  try {
    const raw = localStorage.getItem(SLOT_KEY)
    if (!raw) {
      return [...SLOT_IDS]
    }
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) {
      return [...SLOT_IDS]
    }
    const allowed = new Set<string>(SLOT_IDS)
    const next = parsed.filter((id): id is CoreSlotId => typeof id === 'string' && allowed.has(id))
    return [...new Set(next)]
  } catch {
    return [...SLOT_IDS]
  }
}

function loadMinPopularity(): number {
  const n = Number(localStorage.getItem('genart.prompt.draw.minPopularity') || '1000')
  return (POP_STEPS as readonly number[]).includes(n) ? n : 1000
}

const props = defineProps<{
  pickedCharacters: { tag: string; name: string; tags: string[] }[]
  syntaxMode: SyntaxMode
  basketCount: number
}>()

const emit = defineEmits<{
  apply: [payload: { characterTags: string; slots: DrawSlot[] }]
  'update:syntaxMode': [mode: SyntaxMode]
  'go-characters': []
  'open-basket': []
  copied: [text: string]
}>()

const characterTags = ref(localStorage.getItem('genart.prompt.draw.character') || '')
const characterLocked = ref(localStorage.getItem('genart.prompt.draw.characterLocked') === 'on')
const themePrompt = ref('')
const minPopularity = ref(loadMinPopularity())
const enabledIds = ref<CoreSlotId[]>(loadEnabledSlots())
const locked = ref<Record<string, boolean>>({})
const bySlot = ref<Record<string, DrawSlot>>({})
const themeProp = ref<DrawSlot | null>(null)
const warning = ref('')
const error = ref('')
const loading = ref(false)
const copied = ref(false)
const flash = ref(false)
const slotMenuOpen = ref(false)
const resultCollapsed = ref(false)
const characterFlash = ref(false)
let copyTimer = 0
let flashTimer = 0
let characterFlashTimer = 0
let lastDraw: { withTheme: boolean; rerollSlots?: string[]; lockedSlots?: Record<string, string> } | null = null
const resultPanel = ref<HTMLElement | null>(null)
const pixaiPanel = ref<{ startGenerate: () => void } | null>(null)
const { isAdmin } = useAuth()

try {
  const raw = sessionStorage.getItem(LIVE_KEY)
  if (raw) {
    const saved = JSON.parse(raw) as {
      locked?: Record<string, boolean>
      bySlot?: Record<string, DrawSlot>
      themeProp?: DrawSlot | null
    }
    if (saved.locked) {
      locked.value = saved.locked
    }
    if (saved.bySlot) {
      bySlot.value = saved.bySlot
    }
    if (saved.themeProp) {
      themeProp.value = saved.themeProp
    }
  }
} catch {
  /* ignore */
}

watch(characterTags, (value) => {
  localStorage.setItem('genart.prompt.draw.character', value)
})
watch(characterLocked, (value) => {
  localStorage.setItem('genart.prompt.draw.characterLocked', value ? 'on' : 'off')
})
watch(minPopularity, (value) => {
  localStorage.setItem('genart.prompt.draw.minPopularity', String(value))
})
watch(enabledIds, (value) => {
  localStorage.setItem(SLOT_KEY, JSON.stringify(value))
}, { deep: true })
watch([bySlot, locked, themeProp], () => {
  sessionStorage.setItem(LIVE_KEY, JSON.stringify({
    locked: locked.value,
    bySlot: bySlot.value,
    themeProp: themeProp.value,
  }))
}, { deep: true })

const activeSlots = computed(() => CORE_SLOTS.filter((slot) => enabledIds.value.includes(slot.id)))
const idleSlots = computed(() => CORE_SLOTS.filter((slot) => !enabledIds.value.includes(slot.id)))
const basketEmpty = computed(() => !props.pickedCharacters.length)
const hasDrawn = computed(() => cards.value.some((card) => card.tag))

const cards = computed(() => {
  const rows: { id: string; label: string; tag: DrawSlot | null; removable: boolean }[] = activeSlots.value.map((slot) => ({
    id: slot.id,
    label: slot.label,
    tag: bySlot.value[slot.id] ?? null,
    removable: true,
  }))
  if (themeProp.value) {
    rows.push({ id: THEME_PROP, label: '主題道具', tag: themeProp.value, removable: false })
  }
  return rows
})

function formatDrawTag(tag: string) {
  const mode = props.syntaxMode
  if (mode === 'plain') {
    return tag.replaceAll('_', ' ')
  }
  if (mode === 'illustrious') {
    return tag.replaceAll('(', '\\(').replaceAll(')', '\\)')
  }
  if (mode === 'novelai') {
    return tag.replaceAll('_', ' ')
  }
  return tag.replaceAll('_', ' ').replaceAll('(', '\\(').replaceAll(')', '\\)')
}

const assembledParts = computed(() => {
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
    parts.push(formatDrawTag(tag))
  }
  for (const piece of characterTags.value.split(',')) {
    push(piece)
  }
  for (const slot of activeSlots.value) {
    push(bySlot.value[slot.id]?.tagEn)
  }
  push(themeProp.value?.tagEn)
  return parts
})

const assembled = computed(() => assembledParts.value.join(', '))
const tagCount = computed(() => assembledParts.value.length)
const reducedMotion = ref(false)

function bumpResult() {
  if (reducedMotion.value) {
    return
  }
  flash.value = false
  window.clearTimeout(flashTimer)
  requestAnimationFrame(() => {
    flash.value = true
    flashTimer = window.setTimeout(() => {
      flash.value = false
    }, 600)
  })
}

function lockedSlotsPayload(except?: string) {
  const next: Record<string, string> = {}
  for (const slot of activeSlots.value) {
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
  bumpResult()
}

function scrollResultIntoView() {
  if (window.matchMedia('(min-width: 768px)').matches) {
    return
  }
  const behavior: ScrollBehavior = reducedMotion.value ? 'auto' : 'smooth'
  resultPanel.value?.scrollIntoView({ behavior, block: 'start' })
}

async function runDraw(input: {
  withTheme: boolean
  rerollSlots?: string[]
  lockedSlots?: Record<string, string>
}) {
  error.value = ''
  warning.value = ''
  lastDraw = input
  loading.value = true
  try {
    const result = await drawPrompt({
      characterTags: characterTags.value,
      themePrompt: THEME_PARSE && input.withTheme ? themePrompt.value.trim() : '',
      lockedSlots: input.lockedSlots ?? lockedSlotsPayload(),
      minPopularity: minPopularity.value,
      includeRestricted: false,
      rerollSlots: input.rerollSlots,
      enabledSlots: enabledIds.value,
    })
    applyResult(result)
    await nextTick()
    scrollResultIntoView()
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '連不到提示詞服務，後端可能正在喚醒。'
  } finally {
    loading.value = false
  }
}

function parseTheme() {
  if (!themePrompt.value.trim()) {
    error.value = '請先輸入主題描述，或改按抽卡。'
    return
  }
  if (!enabledIds.value.length) {
    error.value = '請先加入至少一個槽位。'
    return
  }
  void runDraw({ withTheme: true })
}

function drawAll() {
  if (!enabledIds.value.length) {
    error.value = '請先加入至少一個槽位。'
    return
  }
  void runDraw({ withTheme: false })
}

function rerollUnlocked() {
  if (!enabledIds.value.length) {
    error.value = '請先加入至少一個槽位。'
    return
  }
  void runDraw({ withTheme: false })
}

function retryLast() {
  if (lastDraw) {
    void runDraw(lastDraw)
    return
  }
  drawAll()
}

function rerollOne(slotId: string) {
  if (locked.value[slotId]) {
    return
  }
  const lockedSlots = lockedSlotsPayload(slotId)
  for (const slot of activeSlots.value) {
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
  bumpResult()
}

function addSlot(id: CoreSlotId) {
  if (enabledIds.value.includes(id)) {
    return
  }
  enabledIds.value = SLOT_IDS.filter((slot) => slot === id || enabledIds.value.includes(slot))
  slotMenuOpen.value = false
  error.value = ''
}

function removeSlot(id: string) {
  enabledIds.value = enabledIds.value.filter((slot) => slot !== id)
  const nextLocked = { ...locked.value }
  delete nextLocked[id]
  locked.value = nextLocked
  const nextBySlot = { ...bySlot.value }
  delete nextBySlot[id]
  bySlot.value = nextBySlot
  bumpResult()
}

function restoreSlots() {
  enabledIds.value = [...SLOT_IDS]
  slotMenuOpen.value = false
}

function bringCharacters() {
  const seen = new Set<string>()
  const tags: string[] = []
  for (const item of props.pickedCharacters) {
    for (const raw of item.tags) {
      const tag = raw.trim()
      if (!tag) {
        continue
      }
      const key = tag.toLowerCase().replaceAll(' ', '_')
      if (seen.has(key)) {
        continue
      }
      seen.add(key)
      tags.push(tag)
    }
  }
  if (!tags.length) {
    return
  }
  error.value = ''
  characterTags.value = tags.join(', ')
  characterLocked.value = true
  characterFlash.value = true
  window.clearTimeout(characterFlashTimer)
  characterFlashTimer = window.setTimeout(() => {
    characterFlash.value = false
  }, 600)
}

async function copyPrompt() {
  if (!assembled.value) {
    return
  }
  try {
    await navigator.clipboard.writeText(assembled.value)
    copied.value = true
    emit('copied', assembled.value)
    window.clearTimeout(copyTimer)
    copyTimer = window.setTimeout(() => {
      copied.value = false
    }, 1400)
  } catch {
    error.value = '複製失敗，請再試一次。'
  }
}

function sendToBasket() {
  const slots = [
    ...activeSlots.value.map((slot) => bySlot.value[slot.id]).filter((item): item is DrawSlot => Boolean(item)),
    ...(themeProp.value ? [themeProp.value] : []),
  ]
  emit('apply', { characterTags: characterTags.value, slots })
}

function clearResult() {
  bySlot.value = {}
  themeProp.value = null
  warning.value = ''
  error.value = ''
}

function heatLabel(value: number) {
  return value.toLocaleString()
}

function popLabel(value: number) {
  if (value === 0) {
    return '不限'
  }
  return `≥${value.toLocaleString()}`
}

function onKey(event: KeyboardEvent) {
  if (event.key !== 'Enter' || event.defaultPrevented) {
    return
  }
  const target = event.target as HTMLElement | null
  if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
    return
  }
  if (loading.value) {
    return
  }
  event.preventDefault()
  drawAll()
}

function onDocClick(event: MouseEvent) {
  if (!slotMenuOpen.value) {
    return
  }
  const target = event.target as Node | null
  const menu = document.querySelector('.slot-menu')
  if (menu && target && !menu.contains(target)) {
    slotMenuOpen.value = false
  }
}

onMounted(() => {
  reducedMotion.value = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  window.addEventListener('keydown', onKey)
  document.addEventListener('click', onDocClick)
})

onUnmounted(() => {
  window.removeEventListener('keydown', onKey)
  document.removeEventListener('click', onDocClick)
  window.clearTimeout(copyTimer)
  window.clearTimeout(flashTimer)
  window.clearTimeout(characterFlashTimer)
})
</script>

<template>
  <section class="draw">
    <div class="work">
      <div class="controls">
        <header class="title-row">
          <h1>構圖抽卡機</h1>
          <button class="basket-entry" type="button" @click="emit('open-basket')">
            Prompt 籃 ({{ basketCount }})
          </button>
        </header>

        <div class="field-row">
          <label class="field-label" for="draw-character">固定角色</label>
          <input
            id="draw-character"
            v-model="characterTags"
            class="character-input"
            :class="{ locked: characterLocked, flash: characterFlash }"
            :readonly="characterLocked"
            type="text"
            placeholder="例如：1girl, solo, ceobe_(arknights)"
          >
          <button type="button" @click="bringCharacters">帶入已選角色</button>
          <button
            type="button"
            class="icon-btn"
            :class="{ on: characterLocked }"
            :aria-pressed="characterLocked"
            :title="characterLocked ? '解鎖角色' : '鎖定角色'"
            :aria-label="characterLocked ? '解鎖角色' : '鎖定角色'"
            @click="characterLocked = !characterLocked"
          >
            {{ characterLocked ? '🔒' : '🔓' }}
          </button>
          <p v-if="basketEmpty" class="hint" role="status" aria-live="polite">
            Prompt 籃還沒有角色。請先在角色頁加入。
            <button class="text-link" type="button" @click="emit('go-characters')">去角色頁加入 →</button>
          </p>
        </div>
        <p class="help">重骰時這一行不會被改寫。可直接貼 Tag，或從 Prompt 籃帶入已選角色。</p>

        <div v-if="THEME_PARSE" class="theme-row">
          <label class="field-label" for="draw-theme">主題</label>
          <input
            id="draw-theme"
            v-model="themePrompt"
            type="text"
            placeholder="輸入想測試的場景，例如：下雨天在窗邊看書"
          >
          <button type="button" :disabled="loading" @click="parseTheme">解析主題並抽卡</button>
        </div>

        <div class="pop-row">
          <span class="field-label">熱門程度</span>
          <div class="segments" role="radiogroup" aria-label="熱門程度">
            <button
              v-for="step in POP_STEPS"
              :key="step"
              type="button"
              role="radio"
              :class="{ on: minPopularity === step }"
              :aria-checked="minPopularity === step"
              @click="minPopularity = step"
            >
              {{ popLabel(step) }}
            </button>
          </div>
        </div>
        <p class="help">
          只抽貼文數 {{ minPopularity === 0 ? '不限' : `≥ ${minPopularity.toLocaleString()}` }} 的 tag。
          數值越高，抽到的 tag 越主流、變化越少；數值越低，越容易抽到冷門組合。
        </p>

        <div class="cta-row">
          <button class="primary" type="button" :disabled="loading || !enabledIds.length" @click="drawAll">
            {{ loading ? '抽卡中…' : hasDrawn ? '🎲 全部重骰' : '🎲 抽卡' }}
          </button>
          <button type="button" :disabled="loading || !enabledIds.length" @click="rerollUnlocked">僅重骰未鎖定</button>
          <div class="slot-menu">
            <button type="button" :aria-expanded="slotMenuOpen" @click.stop="slotMenuOpen = !slotMenuOpen">
              槽位管理 ▾
            </button>
            <div v-if="slotMenuOpen" class="menu" role="menu">
              <p>拿掉不需要的分類；加回從這裡選。</p>
              <button
                v-for="slot in idleSlots"
                :key="slot.id"
                type="button"
                role="menuitem"
                @click="addSlot(slot.id)"
              >
                ＋ {{ slot.label }}
              </button>
              <button v-if="idleSlots.length > 1" type="button" role="menuitem" @click="restoreSlots">全部加回</button>
              <p v-if="!idleSlots.length" class="menu-empty">十個槽位都在使用中。</p>
            </div>
          </div>
        </div>
      </div>

      <aside ref="resultPanel" class="result" :class="{ flash, collapsed: resultCollapsed }">
        <div class="result-head">
          <h2>組裝結果</h2>
          <span>{{ tagCount ? `共 ${tagCount} 個 tag` : '尚未抽卡' }}</span>
          <div class="result-tools">
            <button class="text-btn" type="button" :disabled="!assembled && !characterTags" @click="clearResult">清空</button>
            <div class="syntax" role="radiogroup" aria-label="模型語法格式">
              <button
                v-for="mode in SYNTAX_MODES"
                :key="mode.id"
                type="button"
                role="radio"
                :class="{ on: syntaxMode === mode.id }"
                :aria-checked="syntaxMode === mode.id"
                @click="emit('update:syntaxMode', mode.id)"
              >
                {{ mode.label }}
              </button>
            </div>
          </div>
          <button class="collapse" type="button" @click="resultCollapsed = !resultCollapsed">
            {{ resultCollapsed ? '展開' : '收合' }}
          </button>
        </div>
        <p v-if="error" class="result-error" role="alert">
          {{ error }}
          <button type="button" @click="retryLast">重試</button>
        </p>
        <p v-else-if="warning" class="result-warn">{{ warning }}</p>
        <pre v-if="assembled" class="result-body">{{ assembled }}</pre>
        <p v-else class="result-placeholder">抽卡後，完整 Prompt 會出現在這裡，可直接複製。</p>
        <div class="result-actions">
          <button class="primary" type="button" :disabled="!assembled" @click="copyPrompt">
            {{ copied ? '已複製 ✓' : '一鍵複製完整 Prompt' }}
          </button>
          <button class="ghost" type="button" :disabled="!assembled" @click="sendToBasket">全部送入 Prompt 籃</button>
        </div>
        <PixaiGeneratePanel ref="pixaiPanel" :prompt="assembled" :disabled="!assembled" />
        <p v-if="isAdmin && assembled" class="draw-studio-link">
          <RouterLink
            :to="{ path: '/admin/pixai', query: { from: 'basket' } }"
            @click="writeBasketPrompt(assembled)"
          >
            將整串 Prompt 送到生圖工作台 →
          </RouterLink>
        </p>
      </aside>

      <div class="grid">
        <article
          v-for="card in cards"
          :key="card.id"
          class="card"
          :class="{ locked: locked[card.id], loading }"
        >
          <div class="card-head">
            <strong>{{ card.label }}</strong>
            <div class="card-actions">
              <button
                type="button"
                class="icon-btn"
                :class="{ on: locked[card.id] }"
                :aria-label="locked[card.id] ? '解鎖' : '鎖定'"
                :title="locked[card.id] ? '已鎖定' : '鎖定'"
                @click="toggleLock(card.id)"
              >
                {{ locked[card.id] ? '🔒' : '🔓' }}
              </button>
              <button
                type="button"
                class="icon-btn"
                :disabled="locked[card.id] || loading"
                :aria-label="locked[card.id] ? '已鎖定' : '單格重骰'"
                :title="locked[card.id] ? '已鎖定' : '單格重骰'"
                @click="rerollOne(card.id)"
              >
                🎲
              </button>
              <button
                v-if="card.removable"
                type="button"
                class="icon-btn"
                :aria-label="`移出${card.label}`"
                :title="`移出${card.label}`"
                :disabled="loading"
                @click="removeSlot(card.id)"
              >
                ×
              </button>
            </div>
          </div>
          <template v-if="card.tag">
            <p class="en">{{ card.tag.tagEn.replaceAll('_', ' ') }}</p>
            <p class="meta">{{ card.tag.labelZh }} · 貼文熱度 {{ heatLabel(card.tag.popularity) }}</p>
          </template>
          <p v-else class="empty-line">尚未抽出</p>
        </article>
        <button
          v-if="idleSlots.length"
          type="button"
          class="add-slot"
          @click="slotMenuOpen = true"
        >
          ＋ 加回槽位
        </button>
        <p v-if="!cards.length" class="empty-slots">還沒有槽位。從槽位管理加回要抽的項目。</p>
      </div>
    </div>

    <div class="mobile-bar" :class="{ admin: isAdmin }">
      <button class="primary" type="button" :disabled="loading || !enabledIds.length" @click="drawAll">
        {{ loading ? '抽卡中…' : hasDrawn ? '🎲 全部重骰' : '🎲 抽卡' }}
      </button>
      <button type="button" @click="scrollResultIntoView">看結果 ({{ tagCount }})</button>
      <button
        v-if="isAdmin"
        type="button"
        :disabled="!assembled"
        @click="scrollResultIntoView(); pixaiPanel?.startGenerate()"
      >
        使用 PixAI 直接生成
      </button>
    </div>
  </section>
</template>

<style scoped>
.draw {
  --ink: #111827;
  --muted: #4b5563;
  --line: #d6c4a8;
  --paper: #fff8ee;
  --gold: #e8b84a;
  display: flex;
  min-height: 0;
  flex-direction: column;
  padding: 4px 8px 28px 4px;
  color: var(--ink);
  font-family: 'Microsoft JhengHei', '微軟正黑體', 'Noto Sans TC', sans-serif;
  font-size: 15px;
  font-weight: 500;
}

.work {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(400px, 440px);
  grid-template-rows: auto 1fr;
  grid-template-areas:
    'controls result'
    'slots result';
  gap: 20px;
  align-items: start;
}

.controls { grid-area: controls; display: grid; gap: 8px; }
.grid { grid-area: slots; }
.result { grid-area: result; }

.title-row,
.field-row,
.pop-row,
.cta-row,
.result-head,
.result-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.title-row {
  justify-content: space-between;
  margin-bottom: 4px;
}

.title-row h1,
.result-head h2 {
  margin: 0;
  font-size: 18px;
  font-weight: 800;
}

.basket-entry {
  border: 1px solid var(--line);
  border-radius: 999px;
  background: #f4ead8;
  padding: 8px 14px;
  color: var(--ink);
  font: inherit;
  font-weight: 700;
  cursor: pointer;
}

.field-label {
  flex: none;
  min-width: 4.5em;
  font-weight: 700;
}

.character-input,
.theme-row input {
  flex: 1 1 180px;
  min-width: 0;
  box-sizing: border-box;
  border: 1px solid #c4b39a;
  border-radius: 10px;
  background: #fffdf8;
  padding: 8px 12px;
  color: var(--ink);
  font: inherit;
}

.character-input.locked {
  border-color: #c4921f;
  box-shadow: 0 0 0 2px rgba(196, 146, 31, 0.25);
}

.character-input.flash,
.result.flash {
  animation: flash 600ms ease;
}

.field-row button,
.cta-row button,
.result-actions button,
.syntax button,
.add-slot,
.theme-row button,
.mobile-bar button,
.result-error button,
.collapse {
  border: 1px solid var(--line);
  border-radius: 999px;
  background: #f4ead8;
  padding: 8px 14px;
  color: var(--ink);
  font: inherit;
  font-weight: 700;
  cursor: pointer;
}

.field-row button:disabled,
.cta-row button:disabled,
.result-actions button:disabled,
.card-actions button:disabled,
.mobile-bar button:disabled {
  border-color: #d1d5db;
  background: #e5e7eb;
  color: #6b7280;
  cursor: not-allowed;
  opacity: 1;
}

.primary {
  background: var(--gold);
  border-color: #c4921f;
}

.primary:disabled {
  background: #e5e7eb;
  border-color: #d1d5db;
  color: #6b7280;
}

.ghost {
  background: transparent;
}

.text-btn,
.text-link,
.collapse {
  border: 0;
  background: transparent;
  padding: 4px 6px;
  color: var(--muted);
  text-decoration: underline;
}

.icon-btn {
  display: grid;
  width: 32px;
  height: 32px;
  flex: none;
  place-items: center;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: #f4ead8;
  padding: 0;
  cursor: pointer;
}

.icon-btn.on {
  background: #111827;
  border-color: #111827;
  color: #fffdf8;
}

.icon-btn:focus-visible,
.field-row button:focus-visible,
.cta-row button:focus-visible,
.result-actions button:focus-visible,
.syntax button:focus-visible,
.segments button:focus-visible {
  outline: 2px solid #c4921f;
  outline-offset: 2px;
}

.hint {
  flex: 1 1 220px;
  margin: 0;
  color: #92400e;
  font-size: 13px;
}

.field-row .icon-btn {
  width: 32px;
  height: 32px;
  padding: 0;
}

.help {
  margin: 0 0 4px 4.5em;
  color: var(--muted);
  font-size: 13px;
  line-height: 1.45;
}

.segments {
  display: flex;
  flex: 1;
  flex-wrap: wrap;
  gap: 4px;
}

.segments button {
  border: 1px solid var(--line);
  border-radius: 999px;
  background: #fffdf8;
  padding: 6px 10px;
  color: var(--ink);
  font: inherit;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
}

.segments button.on {
  background: #111827;
  border-color: #111827;
  color: #fffdf8;
}

.slot-menu {
  position: relative;
  margin-left: auto;
}

.slot-menu .menu {
  position: absolute;
  z-index: 4;
  right: 0;
  top: calc(100% + 6px);
  width: 220px;
  display: grid;
  gap: 4px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: #fffdf8;
  padding: 10px;
  box-shadow: 0 12px 28px rgba(17, 24, 39, 0.12);
}

.slot-menu .menu p,
.menu-empty {
  margin: 0 0 4px;
  color: var(--muted);
  font-size: 12px;
}

.slot-menu .menu button {
  width: 100%;
  justify-content: flex-start;
  border-radius: 8px;
}

.result {
  position: sticky;
  top: 16px;
  display: flex;
  min-width: 0;
  height: calc(100dvh - 148px);
  flex-direction: column;
  gap: 10px;
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: 16px;
  background: var(--paper);
  padding: 16px;
}

.result-head {
  min-width: 0;
}

.result-head span {
  color: var(--muted);
  font-size: 13px;
}

.result-tools {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 8px;
  margin-left: auto;
}

.result-head .collapse {
  display: none;
}

.result-body,
.result-placeholder {
  flex: 1;
  min-height: 180px;
  margin: 0;
  overflow: auto;
  border: 1px solid #e7d7bd;
  border-radius: 12px;
  background: #fffdf8;
  padding: 12px 14px;
  font: inherit;
  font-size: 14px;
  line-height: 1.6;
  white-space: pre-wrap;
}

.result-placeholder {
  color: var(--muted);
}

.result-error,
.result-warn {
  margin: 0;
  color: #92400e;
  font-size: 13px;
}

.result-error button {
  margin-left: 8px;
  padding: 4px 10px;
}

.result-actions {
  flex: none;
}

.result-actions .primary,
.result-actions .ghost {
  flex: 1 1 100%;
}

.syntax {
  display: flex;
  flex: none;
  flex-wrap: nowrap;
  gap: 4px;
  min-width: 0;
  overflow-x: auto;
}

.syntax button {
  flex: none;
  padding: 6px 10px;
  font-size: 13px;
}

.syntax button.on {
  background: #111827;
  border-color: #111827;
  color: #fffdf8;
}

.grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(260px, 1fr));
  gap: 12px;
}

.card {
  display: grid;
  gap: 6px;
  min-width: 0;
  border: 1px solid var(--line);
  border-radius: 14px;
  background: var(--paper);
  padding: 12px 14px;
}

.card.locked {
  border-color: #c4921f;
  box-shadow: 0 0 0 2px rgba(196, 146, 31, 0.28);
}

.card.loading {
  animation: pulse 1.2s ease-in-out infinite;
}

.card-head {
  display: flex;
  align-items: center;
  gap: 8px;
}

.card-head strong {
  min-width: 0;
  margin: 0;
  overflow: hidden;
  font-size: 15px;
  font-weight: 800;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.card-actions {
  display: flex;
  margin-left: auto;
  gap: 4px;
}

.en {
  margin: 0;
  font-size: 16px;
  font-weight: 700;
}

.meta,
.empty-line {
  margin: 0;
  color: var(--muted);
  font-size: 13px;
}

.add-slot {
  min-height: 72px;
  border-style: dashed;
  background: transparent;
}

.empty-slots {
  grid-column: 1 / -1;
  margin: 0;
  color: var(--muted);
}

.mobile-bar {
  display: none;
}

.theme-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
}

@keyframes flash {
  from { box-shadow: 0 0 0 0 rgba(232, 184, 74, 0.7); }
  to { box-shadow: 0 0 0 8px rgba(232, 184, 74, 0); }
}

@keyframes pulse {
  50% { opacity: 0.55; }
}

@media (prefers-reduced-motion: reduce) {
  .character-input.flash,
  .result.flash,
  .card.loading {
    animation: none;
  }
}

@media (max-width: 1279px) {
  .work {
    grid-template-columns: minmax(0, 1fr);
    grid-template-areas:
      'controls'
      'result'
      'slots';
  }

  .result {
    position: sticky;
    top: 0;
    z-index: 3;
    height: auto;
    max-height: 40vh;
    overflow: auto;
  }

  .result.collapsed .result-body,
  .result.collapsed .result-placeholder,
  .result.collapsed .result-error,
  .result.collapsed .result-warn {
    display: none;
  }

  .result.collapsed {
    max-height: none;
  }

  .result-head .collapse {
    display: inline;
  }

  .grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .help {
    margin-left: 0;
  }
}

@media (max-width: 767px) {
  .draw {
    padding-bottom: calc(88px + env(safe-area-inset-bottom));
  }

  .draw:has(.mobile-bar.admin) {
    padding-bottom: calc(136px + env(safe-area-inset-bottom));
  }

  .grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .hint {
    flex-basis: 100%;
  }

  .mobile-bar {
    position: fixed;
    z-index: 5;
    right: 12px;
    bottom: 0;
    left: 12px;
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
    padding: 10px 0 calc(10px + env(safe-area-inset-bottom));
    background: linear-gradient(to top, #fff8ee 70%, rgba(255, 248, 238, 0));
  }

  .mobile-bar.admin {
    grid-template-columns: 1fr 1fr;
  }

  .mobile-bar.admin button:last-child {
    grid-column: 1 / -1;
  }

  .cta-row .primary {
    display: none;
  }
}
</style>
