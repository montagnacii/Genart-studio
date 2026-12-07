<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import { importCsv } from '@/api/imageApi'
import {
  downloadArtwork,
  galleryKey,
  listGallery,
  toggleArtworkVisibility,
  toggleGalleryFavorite,
  uploadArtwork,
  type GalleryItem,
  type GallerySource,
} from '@/api/galleryApi'
import ArtworkUploadModal from '@/components/safebooru/ArtworkUploadModal.vue'
import CompareDock from '@/components/safebooru/CompareDock.vue'
import CompareModal from '@/components/safebooru/CompareModal.vue'
import GalleryCard from '@/components/safebooru/GalleryCard.vue'
import GalleryDetailModal from '@/components/safebooru/GalleryDetailModal.vue'
import WorksPager from '@/components/safebooru/WorksPager.vue'
import { useAuth } from '@/composables/useAuth'

const sources = [
  { id: 'ALL', label: '全部 (All)', favoriteOnly: false },
  { id: 'MY_AIGC', label: '我的 AIGC 創作', favoriteOnly: false },
  { id: 'SAFEBOORU', label: '外部探索 (Safebooru)', favoriteOnly: false },
  { id: 'PUBLIC_EXPLORE', label: '公開作品廣場 (Public)', favoriteOnly: false },
  { id: 'FAVOURITES', label: '已收藏 (Favourites)', favoriteOnly: true },
] as const

const pageSizes = [25, 50, 100] as const
const sorts = [
  { id: 'createdAt,desc', label: '最新' },
  { id: 'score,desc', label: '最高分' },
] as const

const { isLoggedIn, token, openLogin } = useAuth()
const records = ref<GalleryItem[]>([])
const selected = ref<GalleryItem | null>(null)
const compared = ref<GalleryItem[]>([])
const compareOpen = ref(false)
const uploadOpen = ref(false)
const keywordDraft = ref('')
const source = ref<(typeof sources)[number]['id']>('ALL')
const sort = ref<(typeof sorts)[number]['id']>('createdAt,desc')
const pageSize = ref<(typeof pageSizes)[number]>(25)
const page = ref(1)
const totalPages = ref(0)
const totalElements = ref(0)
const favoriteCount = ref(0)
const errorMessage = ref('')
const toastMessage = ref('')
const uploadStatus = ref('')
const isLoading = ref(false)
const csvInput = ref<HTMLInputElement | null>(null)
const pageTop = ref<HTMLElement | null>(null)
const pageBottom = ref<HTMLElement | null>(null)

const comparedKeys = computed(() => new Set(compared.value.map((item) => galleryKey(item))))
let requestSerial = 0
let keywordTimer = 0
let toastTimer = 0

const activeSource = computed(() => sources.find((item) => item.id === source.value) ?? sources[0])

function showToast(message: string) {
  toastMessage.value = message
  window.clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => {
    toastMessage.value = ''
  }, 1600)
}

async function loadRecords() {
  if (!token.value) {
    records.value = []
    selected.value = null
    return
  }
  const serial = ++requestSerial
  isLoading.value = true
  errorMessage.value = ''
  try {
    const result = await listGallery(token.value, {
      page: page.value,
      size: pageSize.value,
      keyword: keywordDraft.value,
      favoriteOnly: activeSource.value.favoriteOnly,
      sort: sort.value,
      sourceFilter: activeSource.value.favoriteOnly ? 'ALL' : source.value as GallerySource,
    })
    if (serial !== requestSerial) {
      return
    }
    records.value = result.content
    page.value = result.currentPage
    totalPages.value = result.totalPages
    totalElements.value = result.totalElements
    favoriteCount.value = result.favoriteCount
    if (selected.value) {
      const key = galleryKey(selected.value)
      selected.value = result.content.find((item) => galleryKey(item) === key) ?? selected.value
    }
  } catch (error) {
    if (serial === requestSerial) {
      errorMessage.value = error instanceof Error ? error.message : '無法載入作品'
    }
  } finally {
    if (serial === requestSerial) {
      isLoading.value = false
    }
  }
}

function resetToFirstPage() {
  page.value = 1
  void loadRecords()
}

function chooseSource(next: (typeof sources)[number]['id']) {
  if (source.value === next) {
    return
  }
  source.value = next
  resetToFirstPage()
}

function setSort(next: (typeof sorts)[number]['id']) {
  if (sort.value === next) {
    return
  }
  sort.value = next
  resetToFirstPage()
}

function setPageSize(next: (typeof pageSizes)[number]) {
  if (pageSize.value === next) {
    return
  }
  pageSize.value = next
  resetToFirstPage()
}

function goToPage(next: number) {
  const last = Math.max(totalPages.value, 1)
  if (next === page.value) {
    return
  }
  if (next < 1 || next > last) {
    showToast('頁碼超出範圍')
    return
  }
  page.value = next
  void loadRecords()
  pageTop.value?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

function replaceItem(updated: GalleryItem) {
  const key = galleryKey(updated)
  records.value = records.value.map((item) => galleryKey(item) === key ? updated : item)
  compared.value = compared.value.map((item) => galleryKey(item) === key ? updated : item)
  if (selected.value && galleryKey(selected.value) === key) {
    selected.value = updated
  }
}

async function onFavorite(item: GalleryItem) {
  if (!token.value || !item.isOwner) {
    return
  }
  try {
    const updated = await toggleGalleryFavorite(token.value, item)
    favoriteCount.value += updated.isFavorite ? 1 : -1
    if (activeSource.value.favoriteOnly && !updated.isFavorite) {
      records.value = records.value.filter((entry) => galleryKey(entry) !== galleryKey(updated))
      totalElements.value = Math.max(0, totalElements.value - 1)
      totalPages.value = totalElements.value === 0 ? 0 : Math.ceil(totalElements.value / pageSize.value)
      if (records.value.length === 0 && page.value > 1) {
        page.value -= 1
        await loadRecords()
      }
      return
    }
    replaceItem(updated)
  } catch (error) {
    showToast(error instanceof Error ? error.message : '收藏更新失敗')
  }
}

function onCompare(item: GalleryItem) {
  const key = galleryKey(item)
  const index = compared.value.findIndex((entry) => galleryKey(entry) === key)
  if (index >= 0) {
    compared.value.splice(index, 1)
    if (compared.value.length < 2) {
      compareOpen.value = false
    }
    return
  }
  if (compared.value.length >= 4) {
    showToast('最多比較 4 張')
    return
  }
  compared.value.push(item)
}

async function copyText(text: string | null) {
  if (!text) {
    showToast('沒有可複製的提示詞')
    return
  }
  await navigator.clipboard.writeText(text)
  showToast('已複製')
}

async function onDownload(item: GalleryItem) {
  if (!token.value || item.itemType !== 'AIGC') {
    return
  }
  try {
    await downloadArtwork(token.value, item)
  } catch (error) {
    showToast(error instanceof Error ? error.message : '下載失敗')
  }
}

async function onVisibility() {
  if (!token.value || !selected.value || selected.value.itemType !== 'AIGC' || !selected.value.isOwner) {
    return
  }
  try {
    replaceItem(await toggleArtworkVisibility(token.value, selected.value.id))
  } catch (error) {
    showToast(error instanceof Error ? error.message : '無法切換公開狀態')
  }
}

function pngFiles(list: FileList | File[] | null): File[] {
  return [...(list ?? [])].filter((file) => file.name.toLowerCase().endsWith('.png'))
}

function onDropFiles(event: DragEvent) {
  const files = pngFiles(event.dataTransfer?.files ?? null)
  if (files.length === 0) {
    showToast('請丟入 PNG')
    return
  }
  void onUpload(files)
}

function onPickFiles(event: Event) {
  const input = event.target as HTMLInputElement
  const files = pngFiles(input.files)
  input.value = ''
  if (files.length > 0) {
    void onUpload(files)
  }
}

async function onUpload(files: File[]) {
  if (!token.value || files.length === 0) {
    return
  }
  uploadOpen.value = false
  const saved: string[] = []
  for (let index = 0; index < files.length; index += 1) {
    const file = files[index]
    if (!file) {
      continue
    }
    uploadStatus.value = `解析中 ${index + 1}/${files.length}：${file.name}`
    try {
      await uploadArtwork(token.value, file)
      saved.push(file.name)
    } catch (error) {
      showToast(error instanceof Error ? error.message : `${file.name} 上傳失敗`)
    }
  }
  uploadStatus.value = saved.length ? `已入庫 ${saved.length} 張` : ''
  source.value = 'MY_AIGC'
  resetToFirstPage()
}

async function onCsv(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.item(0)
  input.value = ''
  if (!file || !token.value) {
    return
  }
  uploadStatus.value = `匯入 ${file.name}`
  try {
    const result = await importCsv(token.value, file)
    uploadStatus.value = `CSV 匯入 ${result.imported} 筆，略過 ${result.skipped} 筆`
    source.value = 'SAFEBOORU'
    resetToFirstPage()
  } catch (error) {
    uploadStatus.value = ''
    showToast(error instanceof Error ? error.message : 'CSV 匯入失敗')
  }
}

function removeCompared(key: string) {
  compared.value = compared.value.filter((item) => galleryKey(item) !== key)
  if (compared.value.length < 2) {
    compareOpen.value = false
  }
}

function scrollToEdge(edge: 'top' | 'bottom') {
  const target = edge === 'top' ? pageTop.value : pageBottom.value
  target?.scrollIntoView({ behavior: 'smooth', block: edge === 'top' ? 'start' : 'end' })
}

watch(keywordDraft, () => {
  window.clearTimeout(keywordTimer)
  keywordTimer = window.setTimeout(() => resetToFirstPage(), 400)
})

watch(isLoggedIn, () => {
  compared.value = []
  compareOpen.value = false
  void loadRecords()
}, { immediate: true })

onUnmounted(() => {
  window.clearTimeout(keywordTimer)
  window.clearTimeout(toastTimer)
})
</script>

<template>
  <section ref="pageTop" class="library">
    <p class="section-kicker">Works</p>
    <h1 class="section-title">作品閱覽</h1>
    <p class="section-copy">
      同時瀏覽 Safebooru 參考圖與自己的 AIGC 作品。上傳 PNG 會保留原始檔，並用解析結果填入提示詞與參數。
    </p>

    <div v-if="!isLoggedIn" class="gate">
      <p>請先登入，才能查看自己的作品。</p>
      <button class="button" type="button" @click="openLogin">登入</button>
    </div>

    <template v-else>
      <div class="controls">
        <div class="tabs">
          <button
            v-for="option in sources"
            :key="option.id"
            type="button"
            :class="{ active: source === option.id }"
            @click="chooseSource(option.id)"
          >
            {{ option.id === 'FAVOURITES' ? `${option.label} ${favoriteCount}` : option.label }}
          </button>
        </div>
        <label
          class="drop-zone"
          @dragover.prevent
          @drop.prevent="onDropFiles"
        >
          <input type="file" accept="image/png,.png" multiple @change="onPickFiles">
          <strong>上傳／解析圖片</strong>
          <span>把 PNG 拖到這裡，或點擊選檔。選好後會立刻上傳並解析。</span>
        </label>
        <div class="imports">
          <button class="button" type="button" @click="uploadOpen = true">上傳 PNG 解析入庫</button>
          <button class="button button-secondary" type="button" @click="csvInput?.click()">匯入 Safebooru CSV</button>
          <input ref="csvInput" class="hidden-file" type="file" accept=".csv,text/csv" @change="onCsv">
          <span v-if="uploadStatus">{{ uploadStatus }}</span>
        </div>
        <label class="search">
          <span>搜尋提示詞</span>
          <input
            v-model="keywordDraft"
            type="search"
            placeholder="例如 1girl, library"
            @keydown.enter.prevent="resetToFirstPage"
          >
        </label>
        <div class="row">
          <div class="choices">
            <button
              v-for="option in sorts"
              :key="option.id"
              type="button"
              :class="{ active: sort === option.id }"
              @click="setSort(option.id)"
            >
              {{ option.label }}
            </button>
          </div>
          <div class="choices">
            <span>PER PAGE</span>
            <button
              v-for="size in pageSizes"
              :key="size"
              type="button"
              :class="{ active: pageSize === size }"
              @click="setPageSize(size)"
            >
              {{ size }}
            </button>
          </div>
        </div>
      </div>

      <WorksPager
        :current-page="page"
        :total-pages="totalPages"
        :total-elements="totalElements"
        @prev="goToPage(page - 1)"
        @next="goToPage(page + 1)"
        @go="goToPage"
      />
      <p v-if="isLoading" class="empty-state">載入中…</p>
      <p v-else-if="errorMessage" class="field-error" role="alert">{{ errorMessage }}</p>
      <p v-else-if="records.length === 0" class="empty-state">這個分類目前沒有作品。</p>
      <ul v-if="records.length > 0" class="grid">
        <li v-for="item in records" :key="galleryKey(item)">
          <GalleryCard
            :item="item"
            :compared="comparedKeys.has(galleryKey(item))"
            @open="selected = item"
            @favorite="onFavorite(item)"
            @compare="onCompare(item)"
            @copy="copyText(item.positivePrompt)"
            @download="onDownload(item)"
          />
        </li>
      </ul>
      <WorksPager
        :current-page="page"
        :total-pages="totalPages"
        :total-elements="totalElements"
        @prev="goToPage(page - 1)"
        @next="goToPage(page + 1)"
        @go="goToPage"
      />
      <div ref="pageBottom"></div>
    </template>

    <GalleryDetailModal
      :item="selected"
      @close="selected = null"
      @copy="copyText"
      @download="selected && onDownload(selected)"
      @visibility="onVisibility"
    />
    <ArtworkUploadModal :open="uploadOpen" @close="uploadOpen = false" @upload="onUpload" />
    <CompareDock
      v-if="compared.length > 0"
      :records="compared"
      @remove="removeCompared"
      @clear="compared = []; compareOpen = false"
      @compare="compareOpen = true"
    />
    <CompareModal :open="compareOpen" :records="compared" @close="compareOpen = false" />
    <div v-if="isLoggedIn" class="jumps" :class="{ raised: compared.length > 0 }">
      <button type="button" @click="scrollToEdge('top')">置頂</button>
      <button type="button" @click="scrollToEdge('bottom')">置底</button>
    </div>
    <p v-if="toastMessage" class="toast" role="status">{{ toastMessage }}</p>
  </section>
</template>

<style scoped>
.library {
  width: min(92rem, calc(100% - 2rem));
  margin: 0 auto;
  padding: 2rem 0 7rem;
}

.gate,
.controls,
.imports {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.6rem;
}

.controls {
  display: grid;
  margin-top: 1.25rem;
}

.drop-zone {
  display: grid;
  gap: 0.25rem;
  padding: 1.1rem 1rem;
  border: 1px dashed var(--color-border);
  background: rgba(229, 185, 107, 0.08);
  color: var(--color-heading);
  cursor: pointer;
}

.drop-zone input {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
}

.search {
  display: grid;
  gap: 0.35rem;
  max-width: 36rem;
  color: var(--color-heading);
}

.search input {
  padding: 0.55rem 0.7rem;
  border: 1px solid var(--color-border);
  background: var(--color-background);
  color: var(--color-heading);
}

.tabs,
.choices,
.row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.45rem;
}

.row {
  justify-content: space-between;
}

.tabs button,
.choices button,
.jumps button {
  border: 1px solid var(--color-border);
  background: transparent;
  color: var(--color-heading);
  cursor: pointer;
}

.tabs button,
.choices button {
  padding: 0.35rem 0.65rem;
}

.tabs button.active,
.choices button.active {
  background: var(--color-heading);
  color: var(--color-background);
}

.hidden-file {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
}

.field-error {
  color: #e8b4b4;
}

.grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(13rem, 1fr));
  gap: 0.85rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.jumps {
  position: fixed;
  z-index: 60;
  right: 1rem;
  bottom: 1rem;
  display: grid;
  gap: 0.4rem;
}

.jumps.raised {
  bottom: 6.4rem;
}

.jumps button {
  padding: 0.45rem 0.7rem;
  background: rgba(18, 20, 18, 0.92);
}

.toast {
  position: fixed;
  z-index: 100;
  bottom: 1rem;
  left: 50%;
  margin: 0;
  padding: 0.55rem 0.9rem;
  transform: translateX(-50%);
  background: #f3efe6;
  color: #1e2420;
}
</style>
