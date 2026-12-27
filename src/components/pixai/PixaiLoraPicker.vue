<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import {
  deletePixaiFavoriteLora,
  importPixaiFavoriteLoras,
  listPixaiFavoriteLoras,
  searchPixaiLoraMarket,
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
    weight: 0.8,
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
  const weight = Number.isFinite(raw) ? Math.min(1, Math.max(0, raw)) : 0.8
  emit(
    'update:selected',
    props.selected.map((item) => (item.versionId === versionId ? { ...item, weight } : item)),
  )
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
      <ul v-if="favorites.length" class="lora-grid">
        <li v-for="item in favorites" :key="item.modelVersionId">
          <article
            class="lora-card"
            :class="{ on: selectedIds.has(item.modelVersionId), blocked: !compatible(item) }"
          >
            <button
              class="lora-pick"
              type="button"
              :disabled="!compatible(item) || selectedIds.has(item.modelVersionId) || selected.length >= maxLoras"
              @click="addFavorite(item)"
            >
              <span class="thumb">
                <img
                  v-if="previewSrc({ thumbnailUrl: item.thumbnailUrl, versionId: item.modelVersionId })"
                  :src="previewSrc({ thumbnailUrl: item.thumbnailUrl, versionId: item.modelVersionId })"
                  :alt="item.title"
                  loading="lazy"
                  referrerpolicy="no-referrer"
                  @error="markBroken(item.modelVersionId)"
                >
                <span v-else class="thumb-fallback">無預覽</span>
              </span>
              <strong>{{ item.title }}</strong>
              <small>{{ item.loraBaseModelType || '未知基底' }}</small>
              <small v-if="item.note">{{ item.note }}</small>
              <small v-if="!compatible(item)" class="warn">與目前模型不相容</small>
              <small v-else-if="selectedIds.has(item.modelVersionId)">已加入</small>
            </button>
            <div class="fav-actions">
              <button
                v-if="item.triggerWords"
                class="button button-secondary"
                type="button"
                @click="appendTriggers(item)"
              >
                Trigger Words
              </button>
              <button
                class="button button-secondary fav-toggle"
                type="button"
                :disabled="favoriteBusy[item.modelVersionId]"
                @click="toggleFavorite(item.modelVersionId)"
              >
                已收藏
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
  border: 1px solid var(--color-border);
  background: #171717;
  color: var(--color-text-muted);
  padding: 0.45rem 0.8rem;
  cursor: pointer;
}

.lora-tab.on {
  border-color: var(--color-accent);
  color: var(--color-heading);
}

.lora-search,
.lora-import {
  display: grid;
  gap: 0.6rem;
  margin: 0.7rem 0;
}

.lora-search {
  grid-template-columns: minmax(0, 1fr) auto;
}

.lora-search input,
.lora-import textarea {
  width: 100%;
  padding: 0.65rem 0.7rem;
  border: 1px solid var(--color-border);
  background: #171717;
  color: var(--color-text);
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
  gap: 0.4rem;
  width: 100%;
  padding: 0.45rem;
  border: 1px solid var(--color-border);
  background: #141414;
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

.fav-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
}

.fav-toggle {
  justify-self: start;
}

.thumb {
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
