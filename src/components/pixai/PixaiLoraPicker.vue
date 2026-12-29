<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import {
  deletePixaiFavoriteLora,
  importPixaiFavoriteLoras,
  listPixaiFavoriteLoras,
  searchPixaiLoraMarket,
  updatePixaiFavoriteLora,
  type PixaiFavoriteLora,
  type PixaiMarketItem,
} from '@/api/pixaiApi'

export type PickedLora = {
  modelId: string
  versionId: string
  title: string
  triggerWords: string | null
  thumbnailUrl: string | null
  previewUrl: string | null
  loraBaseModelType: string | null
  loraBaseModelTypes: string[]
  weight: number
}

type LoraTab = 'market' | 'favorites'

const props = defineProps<{
  token: string | null
  modelVersionId: string
  modelBaseType: string
  selected: PickedLora[]
  maxLoras: number
  compact?: boolean
  hideHeading?: boolean
}>()

const emit = defineEmits<{
  'update:selected': [value: PickedLora[]]
  appendTriggers: [words: string]
}>()

const tab = ref<LoraTab>('market')
const keyword = ref('')
const results = ref<PixaiMarketItem[]>([])
const favorites = ref<PixaiFavoriteLora[]>([])
const searching = ref(false)
const loadingFavorites = ref(false)
const importing = ref(false)
const favoriteBusy = ref<Record<string, boolean>>({})
const error = ref('')
const favoriteError = ref('')
const importText = ref('')
const importNotice = ref('')
const hasMore = ref(false)
const offset = ref(0)
const broken = ref<Record<string, boolean>>({})

const selectedIds = computed(() => new Set(props.selected.map((item) => item.versionId)))
const favoriteIds = computed(() => new Set(favorites.value.map((item) => item.modelVersionId)))
const agentEnabledCount = computed(() => favorites.value.filter((item) => item.agentEnabled).length)

watch(
  () => props.modelVersionId,
  () => {
    results.value = []
    hasMore.value = false
    offset.value = 0
    error.value = ''
    broken.value = {}
  },
)

onMounted(() => {
  void loadFavorites()
})

watch(
  () => props.token,
  () => {
    void loadFavorites()
  },
)

function previewSrc(item: { thumbnailUrl: string | null; previewUrl?: string | null; versionId: string }) {
  if (broken.value[item.versionId]) {
    return ''
  }
  return item.thumbnailUrl || item.previewUrl || ''
}

function markBroken(versionId: string) {
  broken.value = { ...broken.value, [versionId]: true }
}

function compatible(item: { loraBaseModelType: string | null; loraBaseModelTypes?: string[] }) {
  const base = props.modelBaseType
  if (!base) {
    return true
  }
  if (item.loraBaseModelType) {
    return item.loraBaseModelType === base
  }
  if (item.loraBaseModelTypes?.length) {
    return item.loraBaseModelTypes.includes(base)
  }
  return true
}

function toPicked(item: PixaiMarketItem): PickedLora {
  return {
    modelId: item.id || item.versionId,
    versionId: item.versionId,
    title: item.title,
    triggerWords: item.triggerWords,
    thumbnailUrl: item.thumbnailUrl,
    previewUrl: item.previewUrl,
    loraBaseModelType: item.loraBaseModelType,
    loraBaseModelTypes: item.loraBaseModelTypes,
    weight: 0.7,
  }
}

function favoriteToPicked(item: PixaiFavoriteLora): PickedLora {
  return {
    modelId: item.modelVersionId,
    versionId: item.modelVersionId,
    title: item.title,
    triggerWords: item.triggerWords,
    thumbnailUrl: item.thumbnailUrl,
    previewUrl: item.thumbnailUrl,
    loraBaseModelType: item.loraBaseModelType,
    loraBaseModelTypes: item.loraBaseModelType ? [item.loraBaseModelType] : [],
    weight: item.defaultWeight,
  }
}

async function loadFavorites() {
  if (!props.token) {
    favorites.value = []
    return
  }
  loadingFavorites.value = true
  favoriteError.value = ''
  try {
    favorites.value = await listPixaiFavoriteLoras(props.token)
  } catch (caught) {
    favoriteError.value = caught instanceof Error ? caught.message : '無法載入收藏 LoRA'
  } finally {
    loadingFavorites.value = false
  }
}

async function search(reset = true) {
  if (!props.token || !props.modelVersionId) {
    error.value = '請先登入管理員帳號'
    return
  }
  searching.value = true
  error.value = ''
  const nextOffset = reset ? 0 : offset.value
  try {
    const result = await searchPixaiLoraMarket(props.token, {
      modelVersionId: props.modelVersionId,
      keyword: keyword.value,
      offset: nextOffset,
      size: 12,
    })
    results.value = reset ? result.items : [...results.value, ...result.items]
    hasMore.value = result.hasMore
    offset.value = nextOffset + result.items.length
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : '無法搜尋 LoRA'
  } finally {
    searching.value = false
  }
}

function addLora(item: PixaiMarketItem) {
  if (!compatible(item) || selectedIds.value.has(item.versionId) || props.selected.length >= props.maxLoras) {
    return
  }
  emit('update:selected', [...props.selected, toPicked(item)])
}

function addFavorite(item: PixaiFavoriteLora) {
  const picked = favoriteToPicked(item)
  if (!compatible(picked) || selectedIds.value.has(picked.versionId) || props.selected.length >= props.maxLoras) {
    return
  }
  emit('update:selected', [...props.selected, picked])
}

function removeLora(versionId: string) {
  emit('update:selected', props.selected.filter((item) => item.versionId !== versionId))
}

function setWeight(versionId: string, raw: number) {
  const weight = Number.isFinite(raw) ? Math.min(1, Math.max(0, raw)) : 0.7
  emit(
    'update:selected',
    props.selected.map((item) => (item.versionId === versionId ? { ...item, weight } : item)),
  )
}

function previewFavoriteWeight(versionId: string, raw: number) {
  const weight = Number.isFinite(raw) ? Math.min(1, Math.max(0, Math.round(raw * 100) / 100)) : 0.7
  favorites.value = favorites.value.map((item) =>
    item.modelVersionId === versionId ? { ...item, defaultWeight: weight } : item,
  )
}

async function saveFavoritePatch(
  versionId: string,
  patch: { defaultWeight?: number; agentEnabled?: boolean },
) {
  if (!props.token || favoriteBusy.value[versionId]) {
    return
  }
  favoriteBusy.value = { ...favoriteBusy.value, [versionId]: true }
  favoriteError.value = ''
  try {
    const updated = await updatePixaiFavoriteLora(props.token, versionId, patch)
    favorites.value = favorites.value.map((item) =>
      item.modelVersionId === versionId ? updated : item,
    )
  } catch (caught) {
    favoriteError.value = caught instanceof Error ? caught.message : '無法更新 LoRA 設定'
    await loadFavorites()
  } finally {
    favoriteBusy.value = { ...favoriteBusy.value, [versionId]: false }
  }
}

function appendTriggers(item: { triggerWords: string | null }) {
  if (item.triggerWords) {
    emit('appendTriggers', item.triggerWords)
  }
}

async function toggleFavorite(versionId: string) {
  if (!props.token || favoriteBusy.value[versionId]) {
    return
  }
  favoriteBusy.value = { ...favoriteBusy.value, [versionId]: true }
  favoriteError.value = ''
  try {
    if (favoriteIds.value.has(versionId)) {
      await deletePixaiFavoriteLora(props.token, versionId)
      favorites.value = favorites.value.filter((item) => item.modelVersionId !== versionId)
    } else {
      const result = await importPixaiFavoriteLoras(props.token, versionId)
      const saved = result.items[0]
      if (saved) {
        favorites.value = [saved, ...favorites.value.filter((item) => item.modelVersionId !== saved.modelVersionId)]
      } else {
        await loadFavorites()
      }
    }
  } catch (caught) {
    favoriteError.value = caught instanceof Error ? caught.message : '無法更新收藏'
  } finally {
    favoriteBusy.value = { ...favoriteBusy.value, [versionId]: false }
  }
}

async function importFavorites() {
  if (!props.token) {
    favoriteError.value = '請先登入管理員帳號'
    return
  }
  const text = importText.value.trim()
  if (!text) {
    favoriteError.value = '請貼上 PixAI 網址或 Version ID'
    return
  }
  importing.value = true
  favoriteError.value = ''
  importNotice.value = ''
  try {
    const result = await importPixaiFavoriteLoras(props.token, text)
    await loadFavorites()
    const failedText = result.failed.length
      ? `，${result.failed.length} 筆失敗：${result.failed.map((item) => item.message).join('；')}`
      : ''
    importNotice.value = `已匯入 ${result.items.length} 筆${failedText}`
    if (!result.failed.length) {
      importText.value = ''
    }
    tab.value = 'favorites'
  } catch (caught) {
    favoriteError.value = caught instanceof Error ? caught.message : '無法匯入收藏'
  } finally {
    importing.value = false
  }
}
</script>

<template>
  <section class="lora-box" :class="{ compact: props.compact }">
    <h2 v-if="!props.hideHeading">LoRA</h2>
    <p class="hint">會依目前模型搜尋可用 LoRA。不相容的項目會標示並禁止選取。非會員最多 3 個，會員最多 15 個。</p>
    <div class="lora-tabs" role="tablist" aria-label="LoRA 來源">
      <button
        class="lora-tab"
        type="button"
        role="tab"
        :aria-selected="tab === 'market'"
        :class="{ on: tab === 'market' }"
        @click="tab = 'market'"
      >
        搜尋市集
      </button>
      <button
        class="lora-tab"
        type="button"
        role="tab"
        :aria-selected="tab === 'favorites'"
        :class="{ on: tab === 'favorites' }"
        @click="tab = 'favorites'"
      >
        我的收藏
      </button>
    </div>

    <div v-if="tab === 'market'">
      <form class="lora-search" @submit.prevent="search(true)">
        <input v-model="keyword" type="search" maxlength="256" placeholder="搜尋 LoRA，可留空看熱門">
        <button class="button button-secondary" type="submit" :disabled="searching">
          {{ searching ? '搜尋中…' : '搜尋' }}
        </button>
      </form>
      <p v-if="error" class="notice error" role="alert">{{ error }}</p>
      <ul v-if="results.length" class="lora-grid">
        <li v-for="item in results" :key="item.versionId">
          <article
            class="lora-card"
            :class="{ on: selectedIds.has(item.versionId), blocked: !compatible(item) }"
          >
            <button
              class="lora-pick"
              type="button"
              :disabled="!compatible(item) || selectedIds.has(item.versionId) || selected.length >= maxLoras"
              @click="addLora(item)"
            >
              <span class="thumb">
                <img
                  v-if="previewSrc(item)"
                  :src="previewSrc(item)"
                  :alt="item.title"
                  loading="lazy"
                  referrerpolicy="no-referrer"
                  @error="markBroken(item.versionId)"
                >
                <span v-else class="thumb-fallback">無預覽</span>
              </span>
              <strong>{{ item.title }}</strong>
              <small>{{ item.loraBaseModelType || item.type || '未知基底' }}</small>
              <small v-if="!compatible(item)" class="warn">與目前模型不相容</small>
              <small v-else-if="selectedIds.has(item.versionId)">已加入</small>
            </button>
            <button
              class="button button-secondary fav-toggle"
              type="button"
              :disabled="favoriteBusy[item.versionId]"
              @click="toggleFavorite(item.versionId)"
            >
              {{ favoriteIds.has(item.versionId) ? '已收藏' : '收藏' }}
            </button>
          </article>
        </li>
      </ul>
      <button
        v-if="hasMore"
        class="button button-secondary"
        type="button"
        :disabled="searching"
        @click="search(false)"
      >
        載入更多
      </button>
    </div>

    <div v-else>
      <form class="lora-import" @submit.prevent="importFavorites">
        <label>
          貼上 PixAI 網址 / ID 快速匯入
          <textarea
            v-model="importText"
            rows="3"
            placeholder="每行一筆，可貼 Version ID 或 https://pixai.art/model/... 網址"
          />
        </label>
        <button class="button button-secondary" type="submit" :disabled="importing">
          {{ importing ? '匯入中…' : '匯入收藏' }}
        </button>
      </form>
      <p v-if="importNotice" class="hint">{{ importNotice }}</p>
      <p v-if="loadingFavorites" class="hint">正在載入收藏…</p>
      <p v-else-if="!favorites.length" class="hint">還沒有收藏。可從市集按「收藏」，或在上方貼上網址匯入。</p>
      <p v-else class="hint">
        已啟用為每日主題（Muse）固定 LoRA：{{ agentEnabledCount }} 個（每組固定生成 4 張，預設權重 0.70）
      </p>
      <ul v-if="favorites.length" class="fav-list">
        <li v-for="item in favorites" :key="item.modelVersionId">
          <article
            class="fav-row"
            :class="{
              on: selectedIds.has(item.modelVersionId),
              'agent-on': item.agentEnabled,
              blocked: !compatible(item),
            }"
          >
            <button
              class="fav-row-main"
              type="button"
              :disabled="!compatible(item) || selectedIds.has(item.modelVersionId) || selected.length >= maxLoras"
              @click="addFavorite(item)"
            >
              <span class="fav-thumb">
                <img
                  v-if="previewSrc({ thumbnailUrl: item.thumbnailUrl, versionId: item.modelVersionId })"
                  :src="previewSrc({ thumbnailUrl: item.thumbnailUrl, versionId: item.modelVersionId })"
                  :alt="item.title"
                  loading="lazy"
                  referrerpolicy="no-referrer"
                  @error="markBroken(item.modelVersionId)"
                >
                <span v-else class="thumb-fallback">無圖</span>
              </span>
              <span class="fav-meta">
                <span class="fav-title-line">
                  <strong>{{ item.title }}</strong>
                  <span v-if="item.agentEnabled" class="agent-pill">每日主題 ON</span>
                  <span v-else-if="selectedIds.has(item.modelVersionId)" class="picked-pill">已加入</span>
                </span>
                <small>{{ item.loraBaseModelType || '未知基底' }}<template v-if="item.note"> · {{ item.note }}</template></small>
                <small v-if="!compatible(item)" class="warn">與目前模型不相容</small>
              </span>
            </button>

            <div class="fav-row-controls">
              <label class="fav-weight-inline" :class="{ active: item.agentEnabled }">
                <span class="fav-weight-num">{{ item.defaultWeight.toFixed(2) }}</span>
                <input
                  :value="item.defaultWeight"
                  type="range"
                  min="0"
                  max="1"
                  step="0.05"
                  :aria-label="`${item.title} 預設權重`"
                  :disabled="favoriteBusy[item.modelVersionId]"
                  @input="previewFavoriteWeight(item.modelVersionId, Number(($event.target as HTMLInputElement).value))"
                  @change="saveFavoritePatch(item.modelVersionId, { defaultWeight: Number(($event.target as HTMLInputElement).value) })"
                >
              </label>

              <button
                class="agent-switch-inline"
                :class="{ active: item.agentEnabled }"
                type="button"
                role="switch"
                :aria-checked="item.agentEnabled"
                :title="item.agentEnabled ? '停用每日主題套用' : '套用至每日主題（Muse）'"
                :disabled="favoriteBusy[item.modelVersionId]"
                @click="saveFavoritePatch(item.modelVersionId, { agentEnabled: !item.agentEnabled })"
              >
                <span class="agent-switch-track" aria-hidden="true">
                  <span class="agent-switch-thumb" />
                </span>
                <span>{{ item.agentEnabled ? '每日主題' : '未啟用' }}</span>
              </button>

              <button
                v-if="item.triggerWords"
                class="fav-sub-btn"
                type="button"
                @click="appendTriggers(item)"
              >
                Trigger
              </button>
              <button
                class="fav-sub-btn fav-remove"
                type="button"
                :disabled="favoriteBusy[item.modelVersionId]"
                @click="toggleFavorite(item.modelVersionId)"
              >
                移除
              </button>
            </div>
          </article>
        </li>
      </ul>
    </div>

    <p v-if="favoriteError" class="notice error" role="alert">{{ favoriteError }}</p>

    <ul v-if="selected.length" class="lora-selected">
      <li v-for="item in selected" :key="item.versionId">
        <span class="thumb small">
          <img
            v-if="previewSrc(item)"
            :src="previewSrc(item)"
            :alt="item.title"
            loading="lazy"
            referrerpolicy="no-referrer"
            @error="markBroken(item.versionId)"
          >
          <span v-else class="thumb-fallback">無預覽</span>
        </span>
        <div class="picked-body">
          <strong>{{ item.title }}</strong>
          <small>{{ item.loraBaseModelType || '未知基底' }}</small>
          <small v-if="!compatible(item)" class="warn">與目前模型不相容</small>
          <label>
            權重 {{ item.weight.toFixed(2) }}
            <input
              :value="item.weight"
              type="range"
              min="0"
              max="1"
              step="0.05"
              @input="setWeight(item.versionId, Number(($event.target as HTMLInputElement).value))"
            >
          </label>
          <button
            v-if="item.triggerWords"
            class="button button-secondary trigger"
            type="button"
            @click="appendTriggers(item)"
          >
            加入 Trigger Words
          </button>
        </div>
        <button class="button button-secondary" type="button" @click="removeLora(item.versionId)">移除</button>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.lora-box h2 {
  margin: 0 0 0.8rem;
  color: var(--color-heading);
  font-size: 1.15rem;
}

.hint,
.lora-card small,
.picked-body small,
.picked-body label,
.lora-import label {
  color: var(--color-text-muted);
  font-size: 0.8rem;
}

.hint {
  margin: 0 0 0.8rem;
}

.lora-tabs {
  display: flex;
  gap: 0.45rem;
  margin: 0 0 0.8rem;
}

.lora-tab {
  border: 0;
  border-radius: 6px;
  background: #1c1c21;
  color: var(--color-text-muted);
  padding: 0.38rem 0.72rem;
  font-size: 0.8rem;
  cursor: pointer;
  transition: background-color 130ms ease, color 130ms ease;
}

.lora-tab.on {
  background: rgba(212, 175, 55, 0.16);
  color: var(--color-accent);
  font-weight: 600;
}

.lora-search,
.lora-import {
  display: grid;
  gap: 0.45rem;
  margin: 0.5rem 0;
}

.lora-search {
  grid-template-columns: minmax(0, 1fr) auto;
}

.lora-search input,
.lora-import textarea {
  width: 100%;
  padding: 0.48rem 0.6rem;
  border: 0;
  border-radius: 7px;
  background: #1c1c21;
  color: var(--color-text);
  font-size: 0.82rem;
}

.lora-import label {
  display: grid;
  gap: 0.35rem;
}

.lora-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.7rem;
  margin: 0.7rem 0;
  padding: 0;
  list-style: none;
}

.lora-card {
  display: grid;
  gap: 0.35rem;
  width: 100%;
  padding: 0.4rem;
  border-radius: 7px;
  border: 1px solid transparent;
  background: #1c1c21;
  color: inherit;
}

.lora-pick {
  display: grid;
  gap: 0.35rem;
  width: 100%;
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  text-align: left;
  cursor: pointer;
}

.lora-card strong,
.picked-body strong {
  color: var(--color-heading);
  font-size: 0.88rem;
  line-height: 1.3;
}

.lora-card.on {
  border-color: var(--color-accent);
}

.lora-card.blocked .lora-pick,
.lora-pick:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.fav-list {
  display: grid;
  gap: 0.5rem;
  margin: 0.7rem 0;
  padding: 0;
  list-style: none;
}

.fav-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.45rem 0.6rem;
  padding: 0.45rem 0.55rem;
  border-radius: 8px;
  border: 1px solid transparent;
  background: #1c1c21;
  transition: background-color 140ms ease, box-shadow 140ms ease;
}

.fav-row.on {
  background: #23232a;
  box-shadow: inset 2px 0 0 var(--color-accent);
}

.fav-row.agent-on {
  box-shadow: inset 3px 0 0 #22c55e;
  background: linear-gradient(90deg, rgba(34, 197, 94, 0.14) 0%, #1c1c21 55%);
}

.fav-row.blocked .fav-row-main,
.fav-row-main:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.fav-row-main {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  flex: 1 1 13rem;
  min-width: 0;
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  text-align: left;
  cursor: pointer;
}

.fav-thumb {
  flex: 0 0 48px;
  width: 48px;
  height: 48px;
  border-radius: 4px;
  overflow: hidden;
  display: grid;
  place-items: center;
  background: #0d0d0d;
}

.fav-thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.fav-meta {
  display: grid;
  gap: 0.12rem;
  min-width: 0;
}

.fav-title-line {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  min-width: 0;
}

.fav-title-line strong {
  color: var(--color-heading);
  font-size: 0.88rem;
  line-height: 1.25;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.fav-meta small {
  color: var(--color-text-muted);
  font-size: 0.75rem;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.agent-pill,
.picked-pill {
  flex: 0 0 auto;
  padding: 0.08rem 0.4rem;
  border-radius: 999px;
  font-size: 0.68rem;
  font-weight: 700;
  line-height: 1.4;
}

.agent-pill {
  background: rgba(22, 163, 74, 0.9);
  color: #f0fdf4;
}

.picked-pill {
  background: rgba(255, 255, 255, 0.12);
  color: var(--color-heading);
}

.fav-row-controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.45rem;
  flex: 0 1 auto;
}

.fav-weight-inline {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.25rem 0.5rem;
  border-radius: 5px;
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.09);
  color: var(--color-text-muted);
  font-size: 0.76rem;
}

.fav-weight-inline.active {
  border-color: rgba(34, 197, 94, 0.4);
}

.fav-weight-num {
  min-width: 2.1rem;
  text-align: right;
  font-variant-numeric: tabular-nums;
  font-weight: 600;
  color: var(--color-heading);
}

.fav-weight-inline.active .fav-weight-num {
  color: #86efac;
}

.fav-weight-inline input[type='range'] {
  width: 5.5rem;
  accent-color: #22c55e;
}

.agent-switch-inline {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.28rem 0.55rem 0.28rem 0.35rem;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  background: #1b1b1b;
  color: var(--color-text-muted);
  font-size: 0.76rem;
  font-weight: 500;
  cursor: pointer;
  transition: background-color 140ms ease, border-color 140ms ease, color 140ms ease;
}

.agent-switch-inline:hover:not(:disabled) {
  border-color: rgba(255, 255, 255, 0.3);
  color: var(--color-text);
}

.agent-switch-inline.active {
  border-color: rgba(34, 197, 94, 0.75);
  background: rgba(34, 197, 94, 0.18);
  color: #dcfce7;
  font-weight: 600;
}

.agent-switch-inline:disabled {
  opacity: 0.6;
  cursor: wait;
}

.agent-switch-track {
  position: relative;
  flex: 0 0 1.9rem;
  width: 1.9rem;
  height: 1.05rem;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.2);
  transition: background-color 140ms ease;
}

.agent-switch-inline.active .agent-switch-track {
  background: #22c55e;
}

.agent-switch-thumb {
  position: absolute;
  top: 2px;
  left: 2px;
  width: calc(1.05rem - 4px);
  height: calc(1.05rem - 4px);
  border-radius: 999px;
  background: #e5e5e5;
  transition: transform 140ms ease, background-color 140ms ease;
}

.agent-switch-inline.active .agent-switch-thumb {
  transform: translateX(0.85rem);
  background: #ffffff;
}

.fav-sub-btn {
  padding: 0.3rem 0.55rem;
  border-radius: 4px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: transparent;
  color: var(--color-text-muted);
  font-size: 0.75rem;
  cursor: pointer;
  transition: border-color 140ms ease, color 140ms ease, background-color 140ms ease;
}

.fav-sub-btn:hover:not(:disabled) {
  border-color: rgba(255, 255, 255, 0.32);
  color: var(--color-heading);
  background: rgba(255, 255, 255, 0.05);
}

.fav-sub-btn.fav-remove:hover:not(:disabled) {
  border-color: rgba(255, 155, 142, 0.55);
  color: #ff9b8e;
}

.fav-toggle {
  justify-self: start;
}

.thumb {
  position: relative;
  display: grid;
  place-items: center;
  overflow: hidden;
  aspect-ratio: 1;
  background: #0d0d0d;
}

.thumb.small {
  width: 4.2rem;
  flex: 0 0 4.2rem;
}

.thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.thumb-fallback {
  color: var(--color-text-muted);
  font-size: 0.75rem;
}

.warn {
  color: #ff9b8e;
}

.lora-selected {
  display: grid;
  gap: 0.6rem;
  margin: 0.7rem 0;
  padding: 0;
  list-style: none;
}

.lora-selected li {
  display: flex;
  gap: 0.7rem;
  align-items: start;
  padding: 0.65rem 0.7rem;
  border: 1px solid var(--color-border);
}

.picked-body {
  display: grid;
  gap: 0.3rem;
  flex: 1 1 auto;
  min-width: 0;
}

.picked-body input[type='range'] {
  width: 100%;
}

.trigger {
  justify-self: start;
}

.notice.error {
  margin: 0.85rem 0 0;
  color: #ff9b8e;
}

.lora-box.compact .lora-grid {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.lora-box.compact .hint {
  margin-bottom: 0.55rem;
}

@media (max-width: 767px) {
  .lora-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .lora-search {
    grid-template-columns: 1fr;
  }

  .lora-selected li {
    flex-wrap: wrap;
  }

  .lora-tab,
  .lora-search input,
  .lora-search .button,
  .lora-import .button,
  .lora-import textarea,
  .fav-toggle,
  .trigger,
  .lora-selected .button {
    min-height: 44px;
  }
}
</style>
