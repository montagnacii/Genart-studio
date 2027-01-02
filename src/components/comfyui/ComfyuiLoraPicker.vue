<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { ComfyUiLoraCatalogItem, StandardLoraItem } from '@/api/comfyuiApi'

const ALL_GROUP = '__ALL__'

const props = defineProps<{
  catalog: ComfyUiLoraCatalogItem[]
  selected: StandardLoraItem[]
  loading?: boolean
}>()

const emit = defineEmits<{
  'update:selected': [value: StandardLoraItem[]]
  appendTriggers: [words: string]
}>()

const modalOpen = ref(false)
const activeGroup = ref<string>(ALL_GROUP)
const search = ref('')
const brokenImages = ref<Record<string, boolean>>({})

watch(
  () => props.catalog,
  () => {
    brokenImages.value = {}
  },
)

const catalogByName = computed(() => {
  const map = new Map<string, ComfyUiLoraCatalogItem>()
  for (const item of props.catalog) {
    map.set(item.name, item)
  }
  return map
})

const selectedSet = computed(() => new Set(props.selected.map((item) => item.name)))

const groups = computed(() => {
  const counts = new Map<string, number>()
  for (const item of props.catalog) {
    counts.set(item.group, (counts.get(item.group) ?? 0) + 1)
  }
  return Array.from(counts.entries()).map(([name, count]) => ({ name, count }))
})

const filteredCatalog = computed(() => {
  const needle = search.value.trim().toLowerCase()
  return props.catalog.filter((item) => {
    if (activeGroup.value !== ALL_GROUP && item.group !== activeGroup.value) {
      return false
    }
    if (!needle) return true
    const hay = `${item.title} ${item.name} ${item.group} ${item.triggerWords || ''} ${item.baseModel || ''}`.toLowerCase()
    return hay.includes(needle)
  })
})

function metaFor(name: string): ComfyUiLoraCatalogItem | undefined {
  return catalogByName.value.get(name)
}

function shortTitle(name: string): string {
  return metaFor(name)?.title || (name.split(/[\\/]/).pop() || name).replace(/\.safetensors$/i, '')
}

function toggleSelect(item: ComfyUiLoraCatalogItem) {
  if (selectedSet.value.has(item.name)) {
    emit(
      'update:selected',
      props.selected.filter((s) => s.name !== item.name),
    )
    return
  }
  emit('update:selected', [
    ...props.selected,
    { name: item.name, strengthModel: 0.8, strengthClip: 0.8 },
  ])
}

function removeItem(name: string) {
  emit(
    'update:selected',
    props.selected.filter((s) => s.name !== name),
  )
}

function updateStrength(name: string, field: 'strengthModel' | 'strengthClip', value: number) {
  emit(
    'update:selected',
    props.selected.map((item) => (item.name === name ? { ...item, [field]: value } : item)),
  )
}

function markBroken(name: string) {
  brokenImages.value = { ...brokenImages.value, [name]: true }
}
</script>

<template>
  <div class="comfy-lora-picker">
    <button
      class="open-picker-btn"
      type="button"
      :disabled="loading && !catalog.length"
      @click="modalOpen = true"
    >
      <span>＋ 瀏覽本機 LoRA 圖庫</span>
      <small v-if="catalog.length">{{ catalog.length }} 個 · {{ groups.length }} 群組</small>
    </button>

    <div v-if="selected.length" class="selected-list">
      <div v-for="item in selected" :key="item.name" class="selected-card">
        <div class="selected-top">
          <div class="selected-thumb">
            <img
              v-if="metaFor(item.name)?.previewUrl && !brokenImages[item.name]"
              :src="metaFor(item.name)!.previewUrl!"
              :alt="shortTitle(item.name)"
              loading="lazy"
              @error="markBroken(item.name)"
            >
            <span v-else class="thumb-fallback">LoRA</span>
          </div>
          <div class="selected-info">
            <strong :title="item.name">{{ shortTitle(item.name) }}</strong>
            <span v-if="metaFor(item.name)?.group" class="group-tag">{{ metaFor(item.name)?.group }}</span>
          </div>
          <button class="remove-btn" type="button" aria-label="移除 LoRA" @click="removeItem(item.name)">✕</button>
        </div>

        <button
          v-if="metaFor(item.name)?.triggerWords"
          class="trigger-chip"
          type="button"
          title="點擊插入觸發詞到 Prompt"
          @click="emit('appendTriggers', metaFor(item.name)!.triggerWords!)"
        >
          ＋ 觸發詞：{{ metaFor(item.name)!.triggerWords }}
        </button>

        <label class="slider-row">
          <span>Model {{ item.strengthModel.toFixed(2) }}</span>
          <input
            :value="item.strengthModel"
            type="range"
            min="0"
            max="1.5"
            step="0.05"
            @input="updateStrength(item.name, 'strengthModel', Number(($event.target as HTMLInputElement).value))"
          >
        </label>
        <label class="slider-row">
          <span>CLIP {{ item.strengthClip.toFixed(2) }}</span>
          <input
            :value="item.strengthClip"
            type="range"
            min="0"
            max="1.5"
            step="0.05"
            @input="updateStrength(item.name, 'strengthClip', Number(($event.target as HTMLInputElement).value))"
          >
        </label>
      </div>
    </div>
    <p v-else class="hint">點擊上方開啟圖庫，可依資料夾群組與預覽圖勾選多顆 LoRA。</p>

    <!-- Visual LoRA Library Modal (PixAI Style) -->
    <Teleport to="body">
      <div v-if="modalOpen" class="lora-modal-backdrop" @click.self="modalOpen = false">
        <div class="lora-modal" role="dialog" aria-label="本機 LoRA 圖庫">
          <header class="lora-modal-head">
            <div>
              <h2>本機 LoRA 圖庫</h2>
              <p class="modal-sub">
                已選 {{ selected.length }} 顆 · 群組自動對應你的 LoRA 資料夾分類
              </p>
            </div>
            <button class="close-btn" type="button" aria-label="關閉" @click="modalOpen = false">✕</button>
          </header>

          <div class="lora-toolbar">
            <input
              v-model="search"
              class="lora-search"
              type="search"
              placeholder="搜尋 LoRA 名稱、群組或觸發詞…"
            >
          </div>

          <div class="group-pills" role="tablist" aria-label="LoRA 群組">
            <button
              class="group-pill"
              :class="{ active: activeGroup === ALL_GROUP }"
              type="button"
              @click="activeGroup = ALL_GROUP"
            >
              全部 <small>{{ catalog.length }}</small>
            </button>
            <button
              v-for="g in groups"
              :key="g.name"
              class="group-pill"
              :class="{ active: activeGroup === g.name }"
              type="button"
              @click="activeGroup = g.name"
            >
              {{ g.name }} <small>{{ g.count }}</small>
            </button>
          </div>

          <div class="lora-grid-wrap">
            <div v-if="!filteredCatalog.length" class="empty-state">
              {{ catalog.length ? '沒有符合篩選條件的 LoRA' : '請先連線 ComfyUI 以讀取本機 LoRA 清單' }}
            </div>
            <div v-else class="lora-grid">
              <button
                v-for="item in filteredCatalog"
                :key="item.name"
                class="lora-tile"
                :class="{ picked: selectedSet.has(item.name) }"
                type="button"
                @click="toggleSelect(item)"
              >
                <div class="tile-thumb">
                  <img
                    v-if="item.previewUrl && !brokenImages[item.name]"
                    :src="item.previewUrl"
                    :alt="item.title"
                    loading="lazy"
                    @error="markBroken(item.name)"
                  >
                  <div v-else class="tile-placeholder">
                    <span>{{ item.group }}</span>
                    <strong>{{ item.title }}</strong>
                  </div>
                  <span v-if="selectedSet.has(item.name)" class="picked-badge">✓ 已選</span>
                  <span class="tile-group-badge">{{ item.group }}</span>
                </div>
                <div class="tile-meta">
                  <strong :title="item.name">{{ item.title }}</strong>
                  <small v-if="item.baseModel">{{ item.baseModel }}</small>
                </div>
              </button>
            </div>
          </div>

          <footer class="lora-modal-foot">
            <span class="modal-sub">點擊卡片即可加入或取消；關閉後可在右側微調每顆 LoRA 權重</span>
            <button class="done-btn" type="button" @click="modalOpen = false">完成（{{ selected.length }}）</button>
          </footer>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.comfy-lora-picker {
  display: grid;
  gap: 0.55rem;
}

.open-picker-btn {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  padding: 0.5rem 0.72rem;
  border: 1px dashed rgba(255, 255, 255, 0.18);
  border-radius: 8px;
  background: #1c1c21;
  color: var(--color-heading);
  font: inherit;
  font-size: 0.8rem;
  font-weight: 600;
  cursor: pointer;
  transition: border-color 130ms ease, background-color 130ms ease;
}

.open-picker-btn:hover {
  border-color: rgba(212, 175, 55, 0.6);
  background: #24242b;
}

.open-picker-btn small {
  font-weight: 400;
  color: var(--color-text-muted);
  font-size: 0.72rem;
}

.selected-list {
  display: grid;
  gap: 0.5rem;
}

.selected-card {
  padding: 0.55rem;
  border-radius: 10px;
  background: #1c1c21;
  display: grid;
  gap: 0.38rem;
}

.selected-top {
  display: flex;
  align-items: center;
  gap: 0.55rem;
}

.selected-thumb {
  width: 40px;
  height: 40px;
  border-radius: 6px;
  overflow: hidden;
  background: #0a0a0c;
  flex-shrink: 0;
  display: grid;
  place-items: center;
}

.selected-thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.thumb-fallback {
  font-size: 0.65rem;
  font-weight: 700;
  color: var(--color-text-muted);
}

.selected-info {
  flex: 1;
  min-width: 0;
  display: grid;
  gap: 2px;
}

.selected-info strong {
  color: var(--color-heading);
  font-size: 0.8rem;
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.group-tag {
  display: inline-block;
  width: fit-content;
  padding: 0.05rem 0.4rem;
  border-radius: 999px;
  background: rgba(212, 175, 55, 0.14);
  font-size: 0.65rem;
  font-weight: 600;
  color: var(--color-accent);
}

.remove-btn {
  border: 0;
  background: transparent;
  color: var(--color-text-muted);
  cursor: pointer;
}

.remove-btn:hover {
  color: #ff9b8e;
}

.trigger-chip {
  text-align: left;
  padding: 0.24rem 0.5rem;
  border: 0;
  border-radius: 7px;
  background: rgba(212, 175, 55, 0.14);
  color: var(--color-accent);
  font: inherit;
  font-size: 0.72rem;
  cursor: pointer;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.trigger-chip:hover {
  background: rgba(212, 175, 55, 0.24);
}

.slider-row {
  display: grid;
  grid-template-columns: 78px 1fr;
  align-items: center;
  gap: 0.4rem;
  font-size: 0.73rem;
  color: var(--color-text-muted);
}

.slider-row input[type='range'] {
  accent-color: #d4af37;
}

.hint {
  margin: 0;
  font-size: 0.75rem;
  color: var(--color-text-muted);
}

/* Modal (PixAI Dark Theme) */
.lora-modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 160;
  display: grid;
  place-items: center;
  padding: 1.25rem;
  background: rgba(8, 8, 11, 0.78);
  backdrop-filter: blur(8px);
}

.lora-modal {
  width: min(920px, 100%);
  max-height: 86vh;
  display: flex;
  flex-direction: column;
  border-radius: 16px;
  background: #16161b;
  color: var(--color-text);
  overflow: hidden;
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.72), 0 0 0 1px rgba(255, 255, 255, 0.08);
}

.lora-modal-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0.9rem 1.15rem;
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
}

.lora-modal-head h2 {
  margin: 0;
  color: var(--color-heading);
  font-size: 0.98rem;
  font-weight: 600;
}

.modal-sub {
  margin: 0.15rem 0 0;
  font-size: 0.76rem;
  color: var(--color-text-muted);
}

.close-btn {
  width: 1.9rem;
  height: 1.9rem;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--color-text-muted);
  font-size: 0.95rem;
  cursor: pointer;
}

.close-btn:hover {
  background: rgba(255, 255, 255, 0.08);
  color: var(--color-heading);
}

.lora-toolbar {
  padding: 0.7rem 1.15rem 0.4rem;
}

.lora-search {
  width: 100%;
  box-sizing: border-box;
  padding: 0.5rem 0.85rem;
  border: 0;
  border-radius: 9px;
  background: #202028;
  color: var(--color-text);
  font: inherit;
  font-size: 0.84rem;
}

.lora-search:focus {
  outline: none;
  box-shadow: inset 0 0 0 1.5px rgba(212, 175, 55, 0.55);
}

.group-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
  padding: 0.45rem 1.15rem 0.75rem;
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
}

.group-pill {
  padding: 0.28rem 0.68rem;
  border: 0;
  border-radius: 999px;
  background: #202028;
  color: var(--color-text-muted);
  font: inherit;
  font-size: 0.76rem;
  font-weight: 500;
  cursor: pointer;
  transition: background-color 120ms ease, color 120ms ease;
}

.group-pill:hover {
  background: #2a2a35;
  color: var(--color-heading);
}

.group-pill small {
  margin-left: 0.2rem;
  opacity: 0.7;
}

.group-pill.active {
  background: rgba(212, 175, 55, 0.2);
  color: var(--color-accent);
  font-weight: 600;
}

.lora-grid-wrap {
  flex: 1;
  min-height: 240px;
  overflow-y: auto;
  padding: 1rem 1.15rem;
  background: #0f0f12;
  scrollbar-width: none;
  -ms-overflow-style: none;
}

.lora-grid-wrap::-webkit-scrollbar {
  display: none;
}

.empty-state {
  text-align: center;
  padding: 3rem 1rem;
  color: var(--color-text-muted);
  font-size: 0.86rem;
}

.lora-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(156px, 1fr));
  gap: 0.75rem;
}

.lora-tile {
  display: flex;
  flex-direction: column;
  padding: 0;
  border: 2px solid transparent;
  border-radius: 12px;
  background: #1c1c21;
  overflow: hidden;
  text-align: left;
  cursor: pointer;
  transition: transform 140ms ease, border-color 140ms ease, background-color 140ms ease;
}

.lora-tile:hover {
  transform: translateY(-2px);
  background: #23232a;
}

.lora-tile.picked {
  border-color: var(--color-accent);
  box-shadow: 0 0 0 1px rgba(212, 175, 55, 0.3);
}

.tile-thumb {
  position: relative;
  width: 100%;
  aspect-ratio: 3 / 4;
  background: #141418;
  overflow: hidden;
}

.tile-thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: top center;
  display: block;
}

.tile-placeholder {
  height: 100%;
  padding: 0.8rem;
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  gap: 0.25rem;
  background: linear-gradient(160deg, #1f1f26, #14141a);
}

.tile-placeholder span {
  font-size: 0.7rem;
  color: var(--color-text-muted);
}

.tile-placeholder strong {
  font-size: 0.82rem;
  color: var(--color-heading);
  word-break: break-word;
}

.picked-badge {
  position: absolute;
  top: 8px;
  left: 8px;
  padding: 0.16rem 0.5rem;
  border-radius: 999px;
  background: var(--color-accent);
  color: #141210;
  font-size: 0.7rem;
  font-weight: 700;
}

.tile-group-badge {
  position: absolute;
  right: 8px;
  bottom: 8px;
  padding: 0.12rem 0.45rem;
  border-radius: 999px;
  background: rgba(10, 10, 14, 0.76);
  color: #f4f1ea;
  font-size: 0.68rem;
}

.tile-meta {
  padding: 0.5rem 0.6rem;
  display: grid;
  gap: 2px;
}

.tile-meta strong {
  font-size: 0.78rem;
  color: var(--color-heading);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.tile-meta small {
  font-size: 0.7rem;
  color: var(--color-text-muted);
}

.lora-modal-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.8rem 1.15rem;
  border-top: 1px solid rgba(255, 255, 255, 0.06);
}

.done-btn {
  padding: 0.48rem 1.15rem;
  border: 0;
  border-radius: 9px;
  background: linear-gradient(135deg, #e5be70 0%, #c89543 100%);
  color: #141210;
  font: inherit;
  font-size: 0.84rem;
  font-weight: 700;
  cursor: pointer;
}

.done-btn:hover {
  filter: brightness(1.07);
}
</style>
