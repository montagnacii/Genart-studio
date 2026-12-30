<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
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

type LoraTab = 'favorites' | 'market'

const DEFAULT_FOLDERS = ['風格', '細節', '角色', '服裝構圖']
const CUSTOM_FOLDERS_KEY = 'genart.pixai.loraFolders'
const ALL_FOLDER = '__ALL__'
const UNCATEGORIZED_FOLDER = '__NONE__'

const props = defineProps<{
  token: string | null
  modelVersionId: string
  modelBaseType: string
  currentPrompt?: string
  selected: PickedLora[]
  maxLoras: number
  compact?: boolean
  hideHeading?: boolean
}>()

const emit = defineEmits<{
  'update:selected': [value: PickedLora[]]
  appendTriggers: [words: string]
}>()

const modalOpen = ref(false)
const tab = ref<LoraTab>('favorites')
const activeFolder = ref<string>(ALL_FOLDER)
const folderList = ref<string[]>(readStoredFolders())
const managingFolders = ref(false)
const editingFolder = ref<string | null>(null)
const editingFolderName = ref('')
const folderBusy = ref(false)
const addingFolder = ref(false)
const newFolderName = ref('')
const onlyCompatible = ref(true)
const favSearch = ref('')

const showImport = ref(false)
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
const normalizedPrompt = computed(() => (props.currentPrompt ?? '').toLowerCase())

const allFolderNames = computed(() => {
  const set = new Set<string>()
  for (const name of folderList.value) {
    if (name.trim()) {
      set.add(name.trim())
    }
  }
  for (const item of favorites.value) {
    if (item.note?.trim()) {
      set.add(item.note.trim())
    }
  }
  return Array.from(set)
})

const folderCounts = computed(() => {
  const counts: Record<string, number> = {
    [ALL_FOLDER]: 0,
    [UNCATEGORIZED_FOLDER]: 0,
  }
  for (const name of allFolderNames.value) {
    counts[name] = 0
  }
  for (const item of favorites.value) {
    if (onlyCompatible.value && !compatible(item)) {
      continue
    }
    counts[ALL_FOLDER] = (counts[ALL_FOLDER] ?? 0) + 1
    const folder = item.note?.trim() || ''
    if (!folder) {
      counts[UNCATEGORIZED_FOLDER] = (counts[UNCATEGORIZED_FOLDER] ?? 0) + 1
    } else {
      counts[folder] = (counts[folder] ?? 0) + 1
    }
  }
  return counts
})

const filteredFavorites = computed(() => {
  const q = favSearch.value.trim().toLowerCase()
  return favorites.value.filter((item) => {
    if (onlyCompatible.value && !compatible(item)) {
      return false
    }
    const folder = item.note?.trim() || ''
    if (activeFolder.value === UNCATEGORIZED_FOLDER) {
      if (folder) {
        return false
      }
    } else if (activeFolder.value !== ALL_FOLDER) {
      if (folder !== activeFolder.value) {
        return false
      }
    }
    if (q && !item.title.toLowerCase().includes(q) && !folder.toLowerCase().includes(q)) {
      return false
    }
    return true
  })
})

const sidebarFavorites = computed(() => filteredFavorites.value.slice(0, 6))

const activeImportFolder = computed(() => (
  activeFolder.value !== ALL_FOLDER && activeFolder.value !== UNCATEGORIZED_FOLDER
    ? activeFolder.value
    : ''
))

function readStoredFolders(): string[] {
  try {
    const raw = localStorage.getItem(CUSTOM_FOLDERS_KEY)
    if (raw === null) {
      return [...DEFAULT_FOLDERS]
    }
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed)
      ? parsed.filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
      : [...DEFAULT_FOLDERS]
  } catch {
    return [...DEFAULT_FOLDERS]
  }
}

function saveStoredFolders(list: string[]) {
  try {
    localStorage.setItem(CUSTOM_FOLDERS_KEY, JSON.stringify(list))
  } catch {
    // 忽略瀏覽器儲存限制
  }
}

function createFolder() {
  const name = newFolderName.value.trim()
  if (!name) {
    addingFolder.value = false
    return
  }
  if (!allFolderNames.value.includes(name)) {
    const next = [...allFolderNames.value, name]
    folderList.value = next
    saveStoredFolders(next)
  }
  activeFolder.value = name
  newFolderName.value = ''
  addingFolder.value = false
}

function startRenameFolder(name: string) {
  editingFolder.value = name
  editingFolderName.value = name
}

function cancelRenameFolder() {
  editingFolder.value = null
  editingFolderName.value = ''
}

async function commitRenameFolder() {
  const oldName = editingFolder.value
  const nextName = editingFolderName.value.trim()
  if (!oldName) {
    return
  }
  if (!nextName || nextName === oldName) {
    cancelRenameFolder()
    return
  }
  folderBusy.value = true
  favoriteError.value = ''
  try {
    const nextList: string[] = []
    for (const item of allFolderNames.value) {
      const mapped = item === oldName ? nextName : item
      if (!nextList.includes(mapped)) {
        nextList.push(mapped)
      }
    }
    folderList.value = nextList
    saveStoredFolders(nextList)
    if (activeFolder.value === oldName) {
      activeFolder.value = nextName
    }
    const affected = favorites.value.filter((item) => (item.note?.trim() || '') === oldName)
    if (props.token && affected.length) {
      for (const item of affected) {
        const updated = await updatePixaiFavoriteLora(props.token, item.modelVersionId, { note: nextName })
        favorites.value = favorites.value.map((f) => (f.modelVersionId === item.modelVersionId ? updated : f))
      }
    }
  } catch (caught) {
    favoriteError.value = caught instanceof Error ? caught.message : '改名失敗'
    await loadFavorites()
  } finally {
    folderBusy.value = false
    cancelRenameFolder()
  }
}

async function deleteFolder(name: string) {
  if (folderBusy.value) {
    return
  }
  folderBusy.value = true
  favoriteError.value = ''
  try {
    const nextList = allFolderNames.value.filter((item) => item !== name)
    folderList.value = nextList
    saveStoredFolders(nextList)
    if (activeFolder.value === name) {
      activeFolder.value = ALL_FOLDER
    }
    const affected = favorites.value.filter((item) => (item.note?.trim() || '') === name)
    if (props.token && affected.length) {
      for (const item of affected) {
        const updated = await updatePixaiFavoriteLora(props.token, item.modelVersionId, { note: '' })
        favorites.value = favorites.value.map((f) => (f.modelVersionId === item.modelVersionId ? updated : f))
      }
    }
  } catch (caught) {
    favoriteError.value = caught instanceof Error ? caught.message : '刪除資料夾失敗'
    await loadFavorites()
  } finally {
    folderBusy.value = false
  }
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && modalOpen.value) {
    modalOpen.value = false
  }
}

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
  document.addEventListener('keydown', onKeydown)
})

onUnmounted(() => {
  document.removeEventListener('keydown', onKeydown)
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

function triggerApplied(words: string | null): boolean {
  const trimmed = words?.trim().toLowerCase()
  if (!trimmed || !normalizedPrompt.value) {
    return false
  }
  if (normalizedPrompt.value.includes(trimmed)) {
    return true
  }
  const parts = trimmed
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean)
  return parts.length > 0 && parts.every((p) => normalizedPrompt.value.includes(p))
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
    weight: 0.7,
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

function openModal(initialTab: LoraTab = 'favorites') {
  tab.value = initialTab
  modalOpen.value = true
  if (initialTab === 'market' && !results.value.length) {
    void search(true)
  }
}

function toggleMarketLora(item: PixaiMarketItem) {
  if (selectedIds.value.has(item.versionId)) {
    removeLora(item.versionId)
    return
  }
  if (!compatible(item) || props.selected.length >= props.maxLoras) {
    return
  }
  emit('update:selected', [...props.selected, toPicked(item)])
}

function toggleFavoriteLora(item: PixaiFavoriteLora) {
  if (selectedIds.value.has(item.modelVersionId)) {
    removeLora(item.modelVersionId)
    return
  }
  const picked = favoriteToPicked(item)
  if (!compatible(picked) || props.selected.length >= props.maxLoras) {
    return
  }
  emit('update:selected', [...props.selected, picked])
}

function removeLora(versionId: string) {
  emit('update:selected', props.selected.filter((item) => item.versionId !== versionId))
}

function setWeight(versionId: string, raw: number) {
  const weight = Number.isFinite(raw) ? Math.min(1, Math.max(0, Math.round(raw * 100) / 100)) : 0.7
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
  patch: { defaultWeight?: number; agentEnabled?: boolean; note?: string },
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
      const result = await importPixaiFavoriteLoras(props.token, versionId, activeImportFolder.value || undefined)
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
    const result = await importPixaiFavoriteLoras(props.token, text, activeImportFolder.value || undefined)
    await loadFavorites()
    const failedText = result.failed.length
      ? `，${result.failed.length} 筆失敗：${result.failed.map((item) => item.message).join('；')}`
      : ''
    importNotice.value = `已匯入 ${result.items.length} 筆${activeImportFolder.value ? `至「${activeImportFolder.value}」` : ''}${failedText}`
    if (!result.failed.length) {
      importText.value = ''
      showImport.value = false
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

    <!-- 1. 右側欄置頂：本次生成已套用 -->
    <div v-if="selected.length" class="active-panel" aria-label="本次生成已套用 LoRA">
      <div class="active-panel-head">
        <span>本次生成已套用（{{ selected.length }}）</span>
        <button class="clear-all-btn" type="button" @click="emit('update:selected', [])">全部移除</button>
      </div>
      <ul class="active-list">
        <li v-for="item in selected" :key="item.versionId" class="active-item">
          <div class="active-item-top">
            <span class="mini-thumb">
              <img
                v-if="previewSrc(item)"
                :src="previewSrc(item)"
                :alt="item.title"
                loading="lazy"
                referrerpolicy="no-referrer"
                @error="markBroken(item.versionId)"
              >
              <span v-else class="thumb-fallback">LoRA</span>
            </span>
            <span class="active-title-wrap">
              <strong>{{ item.title }}</strong>
              <small v-if="!compatible(item)" class="warn">不相容</small>
            </span>
            <button
              class="row-x-btn"
              type="button"
              title="從本次生成移除"
              aria-label="從本次生成移除"
              @click="removeLora(item.versionId)"
            >
              ✕
            </button>
          </div>

          <div class="active-item-controls">
            <label class="weight-slider-wrap">
              <span class="weight-num">{{ item.weight.toFixed(2) }}</span>
              <input
                :value="item.weight"
                type="range"
                min="0"
                max="1"
                step="0.05"
                :aria-label="`${item.title} 權重`"
                @input="setWeight(item.versionId, Number(($event.target as HTMLInputElement).value))"
              >
            </label>

            <button
              v-if="item.triggerWords"
              class="trigger-chip"
              :class="{ applied: triggerApplied(item.triggerWords) }"
              type="button"
              :title="triggerApplied(item.triggerWords) ? `點擊取消套用 Trigger：${item.triggerWords}` : `點擊加入 Trigger：${item.triggerWords}`"
              @click="appendTriggers(item)"
            >
              {{ triggerApplied(item.triggerWords) ? '✓ Trigger 已套用' : '+ 加入 Trigger' }}
            </button>
          </div>
        </li>
      </ul>
    </div>

    <!-- 2. 右側欄：資料夾快速篩選列 -->
    <div class="folder-strip" role="tablist" aria-label="LoRA 資料夾">
      <button
        class="folder-pill"
        :class="{ active: activeFolder === ALL_FOLDER }"
        type="button"
        @click="activeFolder = ALL_FOLDER"
      >
        全部<span>{{ folderCounts[ALL_FOLDER] ?? 0 }}</span>
      </button>
      <button
        v-for="name in allFolderNames"
        :key="name"
        class="folder-pill"
        :class="{ active: activeFolder === name }"
        type="button"
        @click="activeFolder = name"
      >
        {{ name }}<span v-if="folderCounts[name]">{{ folderCounts[name] }}</span>
      </button>
      <button
        v-if="folderCounts[UNCATEGORIZED_FOLDER]"
        class="folder-pill"
        :class="{ active: activeFolder === UNCATEGORIZED_FOLDER }"
        type="button"
        @click="activeFolder = UNCATEGORIZED_FOLDER"
      >
        未分類<span>{{ folderCounts[UNCATEGORIZED_FOLDER] }}</span>
      </button>
    </div>

    <!-- 3. 右側欄：精簡縮圖 3 欄快速挑選（對齊影片右側欄） -->
    <p v-if="loadingFavorites" class="sub-hint">載入收藏中…</p>
    <p v-else-if="!sidebarFavorites.length" class="sub-hint">
      此資料夾尚無可用 LoRA，可點下方「查看全部 LoRA」分類或匯入。
    </p>
    <ul v-else class="sidebar-thumb-grid">
      <li v-for="item in sidebarFavorites" :key="item.modelVersionId">
        <button
          class="sidebar-thumb-card"
          :class="{
            selected: selectedIds.has(item.modelVersionId),
            blocked: !compatible(item),
          }"
          type="button"
          :disabled="!compatible(item) || (!selectedIds.has(item.modelVersionId) && selected.length >= maxLoras)"
          :title="item.title"
          @click="toggleFavoriteLora(item)"
        >
          <span class="sidebar-thumb-img">
            <img
              v-if="previewSrc({ thumbnailUrl: item.thumbnailUrl, versionId: item.modelVersionId })"
              :src="previewSrc({ thumbnailUrl: item.thumbnailUrl, versionId: item.modelVersionId })"
              :alt="item.title"
              loading="lazy"
              referrerpolicy="no-referrer"
              @error="markBroken(item.modelVersionId)"
            >
            <span v-else class="thumb-fallback">LoRA</span>
            <span v-if="selectedIds.has(item.modelVersionId)" class="mini-check" aria-hidden="true">✓</span>
            <span v-if="item.agentEnabled" class="mini-muse-dot" title="Muse 每日主題已啟用">M</span>
          </span>
          <span class="sidebar-thumb-name">{{ item.title }}</span>
        </button>
      </li>
    </ul>

    <button class="open-modal-btn" type="button" @click="openModal('favorites')">
      查看全部 LoRA 與資料夾（{{ favorites.length }}）
    </button>

    <p v-if="favoriteError" class="notice error" role="alert">{{ favoriteError }}</p>

    <!-- 4. 全螢幕 LoRA 選擇彈窗（對齊影片：左瀏覽＋資料夾分頁／右已選面板） -->
    <Teleport to="body">
      <div
        v-if="modalOpen"
        class="lora-modal-overlay"
        role="dialog"
        aria-modal="true"
        aria-label="選擇 LoRA"
        @click.self="modalOpen = false"
      >
        <div class="lora-modal">
          <div class="lora-modal-main">
            <header class="modal-top">
              <h3>LoRA</h3>
              <form
                v-if="tab === 'market'"
                class="modal-search"
                @submit.prevent="search(true)"
              >
                <input
                  v-model="keyword"
                  type="search"
                  maxlength="256"
                  placeholder="搜尋市集 LoRA 名稱…"
                >
                <button type="submit" :disabled="searching">
                  {{ searching ? '搜尋中…' : '搜尋' }}
                </button>
              </form>
              <div v-else class="modal-search">
                <input
                  v-model="favSearch"
                  type="search"
                  placeholder="篩選收藏 LoRA 名稱或資料夾…"
                >
              </div>
              <button
                class="modal-import-btn"
                :class="{ open: showImport }"
                type="button"
                @click="showImport = !showImport"
              >
                {{ showImport ? '收起匯入' : '+ 匯入網址 / ID' }}
              </button>
            </header>

            <form v-if="showImport" class="modal-import-box" @submit.prevent="importFavorites">
              <textarea
                v-model="importText"
                rows="2"
                :placeholder="activeImportFolder ? `貼上 PixAI 網址或 Version ID（將自動放入「${activeImportFolder}」）` : '貼上 PixAI 網址或 Version ID（每行一筆）'"
              />
              <button type="submit" :disabled="importing">
                {{ importing ? '匯入中…' : '匯入收藏' }}
              </button>
            </form>
            <p v-if="importNotice" class="sub-hint accent">{{ importNotice }}</p>

            <div class="modal-nav-row">
              <div class="modal-tabs" role="tablist">
                <button
                  class="modal-tab"
                  :class="{ on: tab === 'favorites' }"
                  type="button"
                  @click="tab = 'favorites'"
                >
                  收藏夾 <em>{{ favorites.length }}</em>
                </button>
                <button
                  class="modal-tab"
                  :class="{ on: tab === 'market' }"
                  type="button"
                  @click="openModal('market')"
                >
                  市集
                </button>
              </div>

              <label v-if="tab === 'favorites'" class="compat-check">
                <input v-model="onlyCompatible" type="checkbox">
                <span>僅顯示此模型可用的 LoRA</span>
              </label>
            </div>

            <!-- 收藏夾分頁：資料夾膠囊 + 4 欄卡片 -->
            <template v-if="tab === 'favorites'">
              <div class="modal-folder-bar">
                <button
                  class="folder-pill lg"
                  :class="{ active: activeFolder === ALL_FOLDER }"
                  type="button"
                  @click="activeFolder = ALL_FOLDER"
                >
                  我的收藏<span>{{ folderCounts[ALL_FOLDER] ?? 0 }}</span>
                </button>
                <span v-for="name in allFolderNames" :key="name" class="folder-pill-wrap">
                  <form
                    v-if="editingFolder === name"
                    class="new-folder-form"
                    @submit.prevent="commitRenameFolder"
                  >
                    <input
                      v-model="editingFolderName"
                      type="text"
                      maxlength="30"
                      :disabled="folderBusy"
                      aria-label="重新命名資料夾"
                      autofocus
                      @keydown.esc.stop.prevent="cancelRenameFolder"
                    >
                    <button type="submit" :disabled="folderBusy">確定</button>
                    <button type="button" :disabled="folderBusy" @click="cancelRenameFolder">取消</button>
                  </form>
                  <template v-else>
                    <button
                      class="folder-pill lg"
                      :class="{ active: activeFolder === name }"
                      type="button"
                      title="雙擊可重新命名資料夾"
                      @click="activeFolder = name"
                      @dblclick="startRenameFolder(name)"
                    >
                      {{ name }}<span>{{ folderCounts[name] ?? 0 }}</span>
                    </button>
                    <template v-if="managingFolders">
                      <button
                        class="folder-edit-btn"
                        type="button"
                        title="重新命名"
                        :disabled="folderBusy"
                        @click="startRenameFolder(name)"
                      >
                        ✎
                      </button>
                      <button
                        class="folder-del-x"
                        type="button"
                        title="刪除資料夾（內含 LoRA 將移至未分類）"
                        :disabled="folderBusy"
                        @click="deleteFolder(name)"
                      >
                        ×
                      </button>
                    </template>
                  </template>
                </span>
                <button
                  class="folder-pill lg"
                  :class="{ active: activeFolder === UNCATEGORIZED_FOLDER }"
                  type="button"
                  @click="activeFolder = UNCATEGORIZED_FOLDER"
                >
                  未分類<span>{{ folderCounts[UNCATEGORIZED_FOLDER] ?? 0 }}</span>
                </button>

                <form v-if="addingFolder" class="new-folder-form" @submit.prevent="createFolder">
                  <input
                    v-model="newFolderName"
                    type="text"
                    maxlength="30"
                    placeholder="資料夾名稱…"
                    autofocus
                  >
                  <button type="submit">新增</button>
                  <button type="button" @click="addingFolder = false; newFolderName = ''">取消</button>
                </form>
                <button
                  v-else
                  class="add-folder-btn"
                  type="button"
                  @click="addingFolder = true"
                >
                  + 新增資料夾
                </button>
                <button
                  class="manage-folder-btn"
                  :class="{ active: managingFolders }"
                  type="button"
                  @click="managingFolders = !managingFolders; cancelRenameFolder()"
                >
                  {{ managingFolders ? '完成管理' : '管理分類' }}
                </button>
              </div>

              <div class="modal-scroll">
                <p v-if="loadingFavorites" class="modal-empty">正在載入收藏…</p>
                <div v-else-if="!filteredFavorites.length" class="modal-empty">
                  <p>這個資料夾目前沒有 LoRA。</p>
                  <small>可在其他資料夾卡片下方選擇「歸類到此資料夾」，或直接點上方「+ 匯入」。</small>
                </div>
                <ul v-else class="modal-card-grid">
                  <li v-for="item in filteredFavorites" :key="item.modelVersionId">
                    <article
                      class="modal-lora-card"
                      :class="{
                        selected: selectedIds.has(item.modelVersionId),
                        blocked: !compatible(item),
                      }"
                    >
                      <button
                        class="modal-card-pick"
                        type="button"
                        :disabled="!compatible(item) || (!selectedIds.has(item.modelVersionId) && selected.length >= maxLoras)"
                        @click="toggleFavoriteLora(item)"
                      >
                        <span class="modal-card-thumb">
                          <img
                            v-if="previewSrc({ thumbnailUrl: item.thumbnailUrl, versionId: item.modelVersionId })"
                            :src="previewSrc({ thumbnailUrl: item.thumbnailUrl, versionId: item.modelVersionId })"
                            :alt="item.title"
                            loading="lazy"
                            referrerpolicy="no-referrer"
                            @error="markBroken(item.modelVersionId)"
                          >
                          <span v-else class="thumb-fallback">無預覽</span>
                          <span v-if="selectedIds.has(item.modelVersionId)" class="card-selected-tag">✓ 已選取</span>
                          <span v-else-if="!compatible(item)" class="card-warn-tag">不相容</span>
                        </span>
                        <strong class="modal-card-title" :title="item.title">{{ item.title }}</strong>
                      </button>

                      <div class="modal-card-tools">
                        <select
                          class="folder-select"
                          :value="item.note?.trim() || ''"
                          :disabled="favoriteBusy[item.modelVersionId]"
                          aria-label="移動到資料夾"
                          @change="saveFavoritePatch(item.modelVersionId, { note: ($event.target as HTMLSelectElement).value })"
                        >
                          <option value="">未分類</option>
                          <option v-for="f in allFolderNames" :key="f" :value="f">{{ f }}</option>
                        </select>

                        <button
                          class="muse-chip"
                          :class="{ active: item.agentEnabled }"
                          type="button"
                          :title="item.agentEnabled ? 'Muse 每日主題已啟用（點擊停用）' : '讓 Muse 每日主題自動套用'"
                          :disabled="favoriteBusy[item.modelVersionId]"
                          @click="saveFavoritePatch(item.modelVersionId, { agentEnabled: !item.agentEnabled })"
                        >
                          Muse
                        </button>

                        <button
                          class="row-x-btn"
                          type="button"
                          title="取消收藏"
                          aria-label="取消收藏"
                          :disabled="favoriteBusy[item.modelVersionId]"
                          @click="toggleFavorite(item.modelVersionId)"
                        >
                          ✕
                        </button>
                      </div>

                      <div v-if="item.agentEnabled" class="card-muse-weight">
                        <span>Muse {{ item.defaultWeight.toFixed(2) }}</span>
                        <input
                          :value="item.defaultWeight"
                          type="range"
                          min="0"
                          max="1"
                          step="0.05"
                          :disabled="favoriteBusy[item.modelVersionId]"
                          @input="previewFavoriteWeight(item.modelVersionId, Number(($event.target as HTMLInputElement).value))"
                          @change="saveFavoritePatch(item.modelVersionId, { defaultWeight: Number(($event.target as HTMLInputElement).value) })"
                        >
                      </div>
                    </article>
                  </li>
                </ul>
              </div>
            </template>

            <!-- 市集分頁 -->
            <template v-else>
              <div class="modal-scroll">
                <p v-if="error" class="notice error" role="alert">{{ error }}</p>
                <p v-if="!results.length && !searching" class="modal-empty">輸入關鍵字或直接按「搜尋」瀏覽熱門 LoRA。</p>
                <ul v-else class="modal-card-grid">
                  <li v-for="item in results" :key="item.versionId">
                    <article
                      class="modal-lora-card"
                      :class="{ selected: selectedIds.has(item.versionId), blocked: !compatible(item) }"
                    >
                      <button
                        class="modal-card-pick"
                        type="button"
                        :disabled="!compatible(item) || (!selectedIds.has(item.versionId) && selected.length >= maxLoras)"
                        @click="toggleMarketLora(item)"
                      >
                        <span class="modal-card-thumb">
                          <img
                            v-if="previewSrc(item)"
                            :src="previewSrc(item)"
                            :alt="item.title"
                            loading="lazy"
                            referrerpolicy="no-referrer"
                            @error="markBroken(item.versionId)"
                          >
                          <span v-else class="thumb-fallback">無預覽</span>
                          <span v-if="selectedIds.has(item.versionId)" class="card-selected-tag">✓ 已選取</span>
                        </span>
                        <strong class="modal-card-title" :title="item.title">{{ item.title }}</strong>
                      </button>
                      <div class="modal-card-tools">
                        <button
                          class="fav-mini-btn full"
                          :class="{ on: favoriteIds.has(item.versionId) }"
                          type="button"
                          :disabled="favoriteBusy[item.versionId]"
                          @click="toggleFavorite(item.versionId)"
                        >
                          {{ favoriteIds.has(item.versionId) ? '★ 已收藏' : '☆ 加入收藏' }}
                        </button>
                      </div>
                    </article>
                  </li>
                </ul>
                <button
                  v-if="hasMore"
                  class="load-more-btn"
                  type="button"
                  :disabled="searching"
                  @click="search(false)"
                >
                  載入更多
                </button>
              </div>
            </template>

            <footer class="modal-foot-hint">
              <span>Muse 每日主題固定 LoRA：{{ agentEnabledCount }} 個（已寫入資料庫）</span>
            </footer>
          </div>

          <!-- 右側：選定的 LoRA（對齊影片右側面板） -->
          <aside class="lora-modal-aside" aria-label="選定的 LoRA">
            <header class="modal-aside-head">
              <h4>選定的 LoRA <span>({{ selected.length }}/{{ maxLoras }})</span></h4>
              <button class="modal-close-x" type="button" aria-label="關閉" @click="modalOpen = false">✕</button>
            </header>

            <div class="modal-aside-list">
              <p v-if="!selected.length" class="modal-aside-empty">尚未選定 LoRA<br>點擊左側卡片即可加入</p>
              <ul v-else class="active-list">
                <li v-for="item in selected" :key="item.versionId" class="active-item">
                  <div class="active-item-top">
                    <span class="mini-thumb">
                      <img
                        v-if="previewSrc(item)"
                        :src="previewSrc(item)"
                        :alt="item.title"
                        loading="lazy"
                        referrerpolicy="no-referrer"
                        @error="markBroken(item.versionId)"
                      >
                      <span v-else class="thumb-fallback">LoRA</span>
                    </span>
                    <span class="active-title-wrap">
                      <strong>{{ item.title }}</strong>
                    </span>
                    <button
                      class="row-x-btn"
                      type="button"
                      aria-label="移除"
                      @click="removeLora(item.versionId)"
                    >
                      ✕
                    </button>
                  </div>
                  <div class="active-item-controls">
                    <label class="weight-slider-wrap">
                      <span class="weight-num">{{ item.weight.toFixed(2) }}</span>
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
                      class="trigger-chip"
                      :class="{ applied: triggerApplied(item.triggerWords) }"
                      type="button"
                      @click="appendTriggers(item)"
                    >
                      {{ triggerApplied(item.triggerWords) ? '✓ Trigger' : '+ Trigger' }}
                    </button>
                  </div>
                </li>
              </ul>
            </div>

            <footer class="modal-aside-foot">
              <button class="confirm-lora-btn" type="button" @click="modalOpen = false">
                確認選擇
              </button>
            </footer>
          </aside>
        </div>
      </div>
    </Teleport>
  </section>
</template>

<style scoped>
.lora-box {
  display: grid;
  gap: 0.55rem;
}

.lora-box h2 {
  margin: 0;
  color: var(--color-heading);
  font-size: 1rem;
}

/* 1. 置頂：本次生成已套用 */
.active-panel {
  display: grid;
  gap: 0.4rem;
  padding: 0.5rem;
  border-radius: 10px;
  background: rgba(212, 175, 55, 0.08);
  box-shadow: inset 0 0 0 1px rgba(212, 175, 55, 0.28);
}

.active-panel-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  color: var(--color-accent);
  font-size: 0.74rem;
  font-weight: 700;
}

.clear-all-btn {
  padding: 0.1rem 0.4rem;
  border: 0;
  border-radius: 5px;
  background: transparent;
  color: var(--color-text-muted);
  font-size: 0.7rem;
  cursor: pointer;
}

.clear-all-btn:hover {
  color: #ff9b8e;
  background: rgba(255, 155, 142, 0.1);
}

.active-list {
  display: grid;
  gap: 0.4rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.active-item {
  display: grid;
  gap: 0.35rem;
  padding: 0.42rem 0.48rem;
  border-radius: 8px;
  background: #17171c;
}

.active-item-top {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  min-width: 0;
}

.active-title-wrap {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 0.35rem;
}

.active-title-wrap strong {
  color: var(--color-heading);
  font-size: 0.79rem;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.active-item-controls {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  flex-wrap: wrap;
}

.weight-slider-wrap {
  flex: 1 1 7.2rem;
  display: flex;
  align-items: center;
  gap: 0.4rem;
  min-width: 0;
}

.weight-num {
  flex: 0 0 2rem;
  color: var(--color-accent);
  font-size: 0.73rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.weight-slider-wrap input[type='range'] {
  flex: 1 1 auto;
  min-width: 0;
  accent-color: #d4af37;
  cursor: pointer;
}

.trigger-chip {
  flex: 0 0 auto;
  padding: 0.18rem 0.5rem;
  border: 0;
  border-radius: 999px;
  background: rgba(212, 175, 55, 0.16);
  color: #f3d082;
  font-size: 0.69rem;
  font-weight: 600;
  cursor: pointer;
}

.trigger-chip:hover {
  background: rgba(212, 175, 55, 0.28);
}

.trigger-chip.applied {
  background: rgba(34, 197, 94, 0.18);
  color: #86efac;
}

/* 2. 資料夾膠囊列 */
.folder-strip {
  display: flex;
  flex-wrap: wrap;
  gap: 0.28rem;
}

.folder-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.26rem;
  padding: 0.22rem 0.52rem;
  border: 0;
  border-radius: 999px;
  background: #1c1c21;
  color: var(--color-text-muted);
  font-size: 0.72rem;
  font-weight: 500;
  cursor: pointer;
  transition: background-color 120ms ease, color 120ms ease;
}

.folder-pill.lg {
  padding: 0.3rem 0.72rem;
  font-size: 0.78rem;
}

.folder-pill span {
  opacity: 0.7;
  font-size: 0.66rem;
  font-variant-numeric: tabular-nums;
}

.folder-pill:hover {
  background: #272730;
  color: var(--color-heading);
}

.folder-pill.active {
  background: rgba(212, 175, 55, 0.2);
  color: var(--color-accent);
  font-weight: 600;
}

/* 3. 右側欄精簡 3 欄預覽網格（對齊影片右側欄） */
.sidebar-thumb-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.4rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.sidebar-thumb-card {
  display: grid;
  gap: 0.22rem;
  width: 100%;
  padding: 0.22rem;
  border: 0;
  border-radius: 8px;
  background: #1c1c21;
  color: var(--color-text);
  text-align: center;
  cursor: pointer;
  transition: background-color 120ms ease, box-shadow 120ms ease;
}

.sidebar-thumb-card:hover:not(:disabled) {
  background: #25252e;
}

.sidebar-thumb-card.selected {
  box-shadow: inset 0 0 0 1.5px var(--color-accent);
  background: rgba(212, 175, 55, 0.1);
}

.sidebar-thumb-card.blocked {
  opacity: 0.45;
  cursor: not-allowed;
}

.sidebar-thumb-img {
  position: relative;
  display: grid;
  place-items: center;
  width: 100%;
  aspect-ratio: 1;
  border-radius: 6px;
  overflow: hidden;
  background: #0d0d10;
}

.sidebar-thumb-img img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.mini-check {
  position: absolute;
  top: 4px;
  right: 4px;
  width: 18px;
  height: 18px;
  border-radius: 999px;
  background: var(--color-accent);
  color: #141210;
  font-size: 0.68rem;
  font-weight: 800;
  display: grid;
  place-items: center;
}

.mini-muse-dot {
  position: absolute;
  left: 4px;
  bottom: 4px;
  padding: 0 4px;
  border-radius: 4px;
  background: rgba(22, 163, 74, 0.9);
  color: #f0fdf4;
  font-size: 0.6rem;
  font-weight: 700;
}

.sidebar-thumb-name {
  font-size: 0.69rem;
  color: var(--color-text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.open-modal-btn {
  width: 100%;
  padding: 0.46rem 0.7rem;
  border: 0;
  border-radius: 8px;
  background: #1c1c21;
  color: var(--color-heading);
  font-size: 0.78rem;
  font-weight: 500;
  cursor: pointer;
  transition: background-color 130ms ease, color 130ms ease;
}

.open-modal-btn:hover {
  background: #272732;
  color: var(--color-accent);
}

.mini-thumb {
  flex: 0 0 30px;
  width: 30px;
  height: 30px;
  border-radius: 6px;
  overflow: hidden;
  display: grid;
  place-items: center;
  background: #0d0d10;
}

.mini-thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.thumb-fallback {
  color: var(--color-text-muted);
  font-size: 0.66rem;
}

.sub-hint {
  margin: 0;
  color: var(--color-text-muted);
  font-size: 0.72rem;
  line-height: 1.4;
}

.sub-hint.accent {
  color: var(--color-accent);
}

.warn {
  color: #ff9b8e;
  font-size: 0.68rem;
}

.row-x-btn {
  flex: 0 0 1.45rem;
  width: 1.45rem;
  height: 1.45rem;
  padding: 0;
  border: 0;
  border-radius: 5px;
  background: transparent;
  color: var(--color-text-muted);
  font-size: 0.72rem;
  cursor: pointer;
}

.row-x-btn:hover:not(:disabled) {
  background: rgba(255, 155, 142, 0.14);
  color: #ff9b8e;
}

.notice.error {
  margin: 0.25rem 0 0;
  color: #ff9b8e;
  font-size: 0.76rem;
}

/* 4. 全螢幕 LoRA 選擇彈窗 */
.lora-modal-overlay {
  position: fixed;
  inset: 0;
  z-index: 150;
  display: grid;
  place-items: center;
  padding: 1.2rem;
  background: rgba(8, 8, 11, 0.78);
  backdrop-filter: blur(8px);
}

.lora-modal {
  width: min(1040px, 100%);
  height: min(82dvh, 720px);
  display: grid;
  grid-template-columns: minmax(0, 1fr) 290px;
  border-radius: 16px;
  background: #141418;
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.75), 0 0 0 1px rgba(255, 255, 255, 0.08);
  color: var(--color-text);
  overflow: hidden;
}

.lora-modal-main {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  padding: 1rem 1.15rem 0.75rem;
  gap: 0.65rem;
}

.modal-top {
  display: flex;
  align-items: center;
  gap: 0.7rem;
  flex-wrap: wrap;
}

.modal-top h3 {
  margin: 0;
  color: var(--color-heading);
  font-size: 1rem;
  font-weight: 700;
}

.modal-search {
  flex: 1 1 14rem;
  display: flex;
  gap: 0.4rem;
}

.modal-search input {
  flex: 1 1 auto;
  min-width: 0;
  padding: 0.42rem 0.7rem;
  border: 0;
  border-radius: 999px;
  background: #1e1e25;
  color: var(--color-text);
  font-size: 0.8rem;
}

.modal-search input:focus {
  outline: none;
  box-shadow: inset 0 0 0 1.5px rgba(212, 175, 55, 0.5);
}

.modal-search button,
.modal-import-btn,
.modal-import-box button,
.load-more-btn {
  padding: 0.4rem 0.78rem;
  border: 0;
  border-radius: 999px;
  background: #23232c;
  color: var(--color-heading);
  font-size: 0.76rem;
  font-weight: 500;
  cursor: pointer;
}

.modal-import-btn.open,
.modal-search button:hover,
.modal-import-btn:hover {
  background: #2e2e3a;
  color: var(--color-accent);
}

.modal-import-box {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 0.5rem;
  align-items: end;
}

.modal-import-box textarea {
  width: 100%;
  padding: 0.45rem 0.65rem;
  border: 0;
  border-radius: 8px;
  background: #1e1e25;
  color: var(--color-text);
  font-size: 0.78rem;
  resize: none;
}

.modal-nav-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 0.6rem;
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
  padding-bottom: 0.45rem;
}

.modal-tabs {
  display: inline-flex;
  gap: 0.9rem;
}

.modal-tab {
  position: relative;
  padding: 0.2rem 0.1rem 0.35rem;
  border: 0;
  background: transparent;
  color: var(--color-text-muted);
  font-size: 0.84rem;
  font-weight: 500;
  cursor: pointer;
}

.modal-tab em {
  font-style: normal;
  font-size: 0.72rem;
  opacity: 0.75;
}

.modal-tab.on {
  color: var(--color-heading);
  font-weight: 700;
}

.modal-tab.on::after {
  content: '';
  position: absolute;
  left: 0;
  right: 0;
  bottom: -0.46rem;
  height: 2px;
  border-radius: 2px;
  background: var(--color-accent);
}

.compat-check {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  color: var(--color-text-muted);
  font-size: 0.76rem;
  cursor: pointer;
}

.compat-check input {
  accent-color: #d4af37;
}

.modal-folder-bar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.38rem;
}

.folder-pill-wrap {
  display: inline-flex;
  align-items: center;
  gap: 2px;
}

.folder-edit-btn,
.folder-del-x {
  width: 1.25rem;
  height: 1.25rem;
  padding: 0;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--color-text-muted);
  font-size: 0.75rem;
  cursor: pointer;
}

.folder-edit-btn:hover:not(:disabled) {
  background: rgba(212, 175, 55, 0.18);
  color: var(--color-accent);
}

.folder-del-x:hover:not(:disabled) {
  background: rgba(255, 155, 142, 0.16);
  color: #ff9b8e;
}

.manage-folder-btn {
  padding: 0.28rem 0.62rem;
  border: 0;
  border-radius: 999px;
  background: #23232c;
  color: var(--color-text-muted);
  font-size: 0.74rem;
  cursor: pointer;
}

.manage-folder-btn:hover,
.manage-folder-btn.active {
  background: rgba(212, 175, 55, 0.18);
  color: var(--color-accent);
}

.add-folder-btn {
  padding: 0.28rem 0.65rem;
  border: 1px dashed rgba(255, 255, 255, 0.2);
  border-radius: 999px;
  background: transparent;
  color: var(--color-text-muted);
  font-size: 0.75rem;
  cursor: pointer;
}

.add-folder-btn:hover {
  border-color: var(--color-accent);
  color: var(--color-accent);
}

.new-folder-form {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
}

.new-folder-form input {
  width: 7.5rem;
  padding: 0.24rem 0.5rem;
  border: 0;
  border-radius: 999px;
  background: #23232c;
  color: var(--color-heading);
  font-size: 0.75rem;
}

.new-folder-form button {
  padding: 0.22rem 0.5rem;
  border: 0;
  border-radius: 999px;
  background: #2c2c38;
  color: var(--color-heading);
  font-size: 0.72rem;
  cursor: pointer;
}

.modal-scroll {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  padding-right: 0.15rem;
  scrollbar-width: none;
}

.modal-scroll::-webkit-scrollbar {
  display: none;
}

.modal-empty {
  display: grid;
  place-items: center;
  gap: 0.3rem;
  padding: 3rem 1rem;
  color: var(--color-text-muted);
  font-size: 0.84rem;
  text-align: center;
}

.modal-card-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 0.65rem;
  margin: 0 0 0.65rem;
  padding: 0;
  list-style: none;
}

.modal-lora-card {
  display: grid;
  gap: 0.35rem;
  padding: 0.35rem;
  border-radius: 10px;
  background: #1c1c22;
  transition: box-shadow 130ms ease, background-color 130ms ease;
}

.modal-lora-card.selected {
  box-shadow: inset 0 0 0 1.5px var(--color-accent);
  background: rgba(212, 175, 55, 0.08);
}

.modal-lora-card.blocked {
  opacity: 0.5;
}

.modal-card-pick {
  display: grid;
  gap: 0.32rem;
  width: 100%;
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  text-align: left;
  cursor: pointer;
}

.modal-card-pick:disabled {
  cursor: not-allowed;
}

.modal-card-thumb {
  position: relative;
  display: grid;
  place-items: center;
  width: 100%;
  aspect-ratio: 1;
  border-radius: 7px;
  overflow: hidden;
  background: #0d0d10;
}

.modal-card-thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.card-selected-tag,
.card-warn-tag {
  position: absolute;
  left: 0.35rem;
  bottom: 0.35rem;
  padding: 0.12rem 0.45rem;
  border-radius: 999px;
  font-size: 0.68rem;
  font-weight: 700;
}

.card-selected-tag {
  background: var(--color-accent);
  color: #141210;
}

.card-warn-tag {
  background: rgba(185, 28, 28, 0.85);
  color: #fee2e2;
}

.modal-card-title {
  color: var(--color-heading);
  font-size: 0.78rem;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.modal-card-tools {
  display: flex;
  align-items: center;
  gap: 0.25rem;
}

.folder-select {
  flex: 1 1 auto;
  min-width: 0;
  padding: 0.18rem 0.3rem;
  border: 0;
  border-radius: 6px;
  background: #25252e;
  color: var(--color-text);
  font-size: 0.69rem;
  cursor: pointer;
}

.muse-chip {
  flex: 0 0 auto;
  padding: 0.16rem 0.4rem;
  border: 0;
  border-radius: 6px;
  background: rgba(255, 255, 255, 0.06);
  color: var(--color-text-muted);
  font-size: 0.66rem;
  font-weight: 600;
  cursor: pointer;
}

.muse-chip.active {
  background: rgba(34, 197, 94, 0.22);
  color: #86efac;
}

.card-muse-weight {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  font-size: 0.67rem;
  color: #86efac;
}

.card-muse-weight input[type='range'] {
  flex: 1 1 auto;
  min-width: 0;
  accent-color: #22c55e;
}

.fav-mini-btn {
  padding: 0.24rem 0.45rem;
  border: 0;
  border-radius: 6px;
  background: #25252e;
  color: var(--color-text-muted);
  font-size: 0.7rem;
  cursor: pointer;
}

.fav-mini-btn.full {
  width: 100%;
}

.fav-mini-btn.on {
  color: var(--color-accent);
}

.modal-foot-hint {
  padding-top: 0.35rem;
  border-top: 1px solid rgba(255, 255, 255, 0.06);
  color: var(--color-text-muted);
  font-size: 0.72rem;
}

/* 彈窗右側：選定的 LoRA */
.lora-modal-aside {
  display: flex;
  flex-direction: column;
  min-height: 0;
  background: #101014;
  border-left: 1px solid rgba(255, 255, 255, 0.06);
  padding: 0.9rem 0.85rem;
  gap: 0.65rem;
}

.modal-aside-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.modal-aside-head h4 {
  margin: 0;
  color: var(--color-heading);
  font-size: 0.88rem;
  font-weight: 600;
}

.modal-aside-head h4 span {
  color: var(--color-text-muted);
  font-weight: 400;
  font-size: 0.78rem;
}

.modal-close-x {
  width: 1.8rem;
  height: 1.8rem;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--color-text-muted);
  font-size: 0.9rem;
  cursor: pointer;
}

.modal-close-x:hover {
  background: rgba(255, 255, 255, 0.08);
  color: var(--color-heading);
}

.modal-aside-list {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  scrollbar-width: none;
}

.modal-aside-list::-webkit-scrollbar {
  display: none;
}

.modal-aside-empty {
  margin: 2.5rem 0;
  color: var(--color-text-muted);
  font-size: 0.78rem;
  line-height: 1.6;
  text-align: center;
}

.confirm-lora-btn {
  width: 100%;
  height: 2.45rem;
  border: 0;
  border-radius: 9px;
  background: linear-gradient(135deg, #e5be70 0%, #c89543 100%);
  color: #141210;
  font-size: 0.86rem;
  font-weight: 700;
  cursor: pointer;
}

.confirm-lora-btn:hover {
  filter: brightness(1.06);
}

@media (max-width: 900px) {
  .lora-modal {
    grid-template-columns: 1fr;
    height: 90dvh;
  }

  .modal-card-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .lora-modal-aside {
    max-height: 36dvh;
    border-left: 0;
    border-top: 1px solid rgba(255, 255, 255, 0.06);
  }
}
</style>
