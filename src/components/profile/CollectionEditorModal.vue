<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import {
  listPublicBookCoverPresets,
  type ArtworkCollection,
  type BookCoverPreset,
  type SaveCollectionInput,
} from '@/api/collectionApi'
import type { GalleryItem } from '@/api/galleryApi'
import { hardcoverAssets } from '@/data/hardcoverAssets'
import { resolveThumbnailUrl } from '@/lib/resolveThumbnailUrl'

const SPINE_PALETTE = [
  { hex: '#2d5a43', name: '溫室松綠' },
  { hex: '#8d5a3c', name: '古書赭棕' },
  { hex: '#a33b4e', name: '絲絨酒紅' },
  { hex: '#2b3a4a', name: '夜讀靛藍' },
  { hex: '#9c722d', name: '燙金琥珀' },
]

const props = withDefaults(defineProps<{
  open: boolean
  editing: ArtworkCollection | null
  artworks: GalleryItem[]
  saving?: boolean
}>(), {
  saving: false,
})

const emit = defineEmits<{
  close: []
  save: [payload: SaveCollectionInput, editingId: number | null]
}>()

const PICKER_PAGE_SIZE = 9

const title = ref('')
const volumeLabel = ref('')
const description = ref('')
const spineColor = ref('#2d5a43')
const isPublic = ref(false)
const selectedIds = ref<number[]>([])
const coverArtworkId = ref<number | null>(null)
const coverPresetId = ref<number | null>(null)
const coverPresets = ref<BookCoverPreset[]>([])
const localError = ref('')
const pickerPage = ref(1)
const pickerQuery = ref('')

const artworkMap = computed(() => {
  const map = new Map<number, GalleryItem>()
  for (const item of props.artworks) {
    map.set(item.id, item)
  }
  return map
})

const filteredArtworks = computed(() => {
  const keyword = pickerQuery.value.trim().toLowerCase()
  if (!keyword) {
    return props.artworks
  }
  return props.artworks.filter((item) => {
    const label = artTitle(item).toLowerCase()
    const file = (item.fileName ?? '').toLowerCase()
    return label.includes(keyword) || file.includes(keyword)
  })
})

const totalPickerPages = computed(() =>
  Math.max(1, Math.ceil(filteredArtworks.value.length / PICKER_PAGE_SIZE)),
)

const pagedArtworks = computed(() => {
  const safePage = Math.min(Math.max(1, pickerPage.value), totalPickerPages.value)
  const start = (safePage - 1) * PICKER_PAGE_SIZE
  return filteredArtworks.value.slice(start, start + PICKER_PAGE_SIZE)
})

function setPickerPage(nextPage: number) {
  pickerPage.value = Math.min(Math.max(1, nextPage), totalPickerPages.value)
}

watch(pickerQuery, () => {
  pickerPage.value = 1
})

watch(totalPickerPages, (maxPage) => {
  if (pickerPage.value > maxPage) {
    pickerPage.value = maxPage
  }
})

const orderedSelected = computed(() =>
  selectedIds.value
    .map((id) => artworkMap.value.get(id))
    .filter((item): item is GalleryItem => Boolean(item)),
)

function resolvePresetCover(preset: BookCoverPreset): string {
  const url = preset.frontCoverUrl
  if (!url) {
    return encodeURI(hardcoverAssets.frontCover)
  }
  if (url.startsWith('/conservatory/')) {
    return encodeURI(url)
  }
  return resolveThumbnailUrl(url)
}

function selectCoverPreset(preset: BookCoverPreset) {
  coverPresetId.value = preset.id
  if (preset.spineColor) {
    spineColor.value = preset.spineColor
  }
}

async function ensureCoverPresetsLoaded() {
  if (coverPresets.value.length > 0) {
    return
  }
  try {
    coverPresets.value = await listPublicBookCoverPresets()
    if (coverPresetId.value == null && coverPresets.value[0]) {
      coverPresetId.value = coverPresets.value[0].id
    }
  } catch {
    coverPresets.value = []
  }
}

function artTitle(item: GalleryItem): string {
  if (item.title && item.title.trim()) {
    return item.title.trim()
  }
  return item.fileName ? item.fileName.replace(/\.png$/i, '') : `作品 #${item.id}`
}

function toggleArtwork(id: number) {
  if (selectedIds.value.includes(id)) {
    selectedIds.value = selectedIds.value.filter((entry) => entry !== id)
    if (coverArtworkId.value === id) {
      coverArtworkId.value = selectedIds.value[0] ?? null
    }
  } else {
    selectedIds.value = [...selectedIds.value, id]
    if (!coverArtworkId.value) {
      coverArtworkId.value = id
    }
  }
}

function moveOrder(index: number, delta: number) {
  const nextIndex = index + delta
  if (nextIndex < 0 || nextIndex >= selectedIds.value.length) {
    return
  }
  const copy = [...selectedIds.value]
  const current = copy[index]
  const target = copy[nextIndex]
  if (current === undefined || target === undefined) {
    return
  }
  copy[index] = target
  copy[nextIndex] = current
  selectedIds.value = copy
}

function onSubmit() {
  const trimmedTitle = title.value.trim()
  if (!trimmedTitle) {
    localError.value = '請輸入作品集標題'
    return
  }
  localError.value = ''
  emit(
    'save',
    {
      title: trimmedTitle,
      volumeLabel: volumeLabel.value.trim() || undefined,
      description: description.value.trim() || undefined,
      spineColor: spineColor.value,
      coverArtworkId: coverArtworkId.value,
      coverPresetId: coverPresetId.value,
      isPublic: isPublic.value,
      artworkIds: selectedIds.value,
    },
    props.editing?.id ?? null,
  )
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && !props.saving) {
    emit('close')
  }
}

watch(
  () => [props.open, props.editing] as const,
  ([open, editing]) => {
    if (!open) {
      document.removeEventListener('keydown', onKeydown)
      return
    }
    document.addEventListener('keydown', onKeydown)
    localError.value = ''
    pickerPage.value = 1
    pickerQuery.value = ''
    if (editing) {
      title.value = editing.title
      volumeLabel.value = editing.volumeLabel ?? ''
      description.value = editing.description ?? ''
      spineColor.value = editing.spineColor || '#2d5a43'
      isPublic.value = editing.isPublic
      selectedIds.value = [...editing.artworkIds]
      coverArtworkId.value = editing.coverArtworkId ?? editing.artworkIds[0] ?? null
      coverPresetId.value = editing.coverPresetId ?? null
    } else {
      title.value = ''
      volumeLabel.value = 'Vol. 01'
      description.value = ''
      spineColor.value = '#2d5a43'
      isPublic.value = false
      selectedIds.value = []
      coverArtworkId.value = null
      coverPresetId.value = coverPresets.value[0]?.id ?? null
    }
    void ensureCoverPresetsLoaded()
  },
)

onUnmounted(() => {
  document.removeEventListener('keydown', onKeydown)
})
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="col-overlay" @click.self="!saving && emit('close')">
      <form class="col-dialog" role="dialog" aria-modal="true" @submit.prevent="onSubmit">
        <div class="col-head">
          <div>
            <p class="col-kicker">Magazine / Folio</p>
            <h2 class="font-display">{{ editing ? '編輯作品集' : '建立新作品集' }}</h2>
          </div>
          <button class="close-btn" type="button" aria-label="關閉" :disabled="saving" @click="emit('close')">
            ✕
          </button>
        </div>

        <div class="col-body">
          <div class="meta-col">
            <label class="field">
              <span>作品集標題 *</span>
              <input v-model="title" type="text" maxlength="160" required placeholder="例如：溫室畫報・冬日特輯">
            </label>

            <div class="row-2">
              <label class="field">
                <span>卷號 / 期數</span>
                <input v-model="volumeLabel" type="text" maxlength="40" placeholder="例如：Vol. 01">
              </label>

              <div class="field">
                <span>書脊主色（對應未來書架）</span>
                <div class="swatch-row">
                  <button
                    v-for="swatch in SPINE_PALETTE"
                    :key="swatch.hex"
                    class="swatch"
                    :class="{ active: spineColor === swatch.hex }"
                    type="button"
                    :style="{ background: swatch.hex }"
                    :title="swatch.name"
                    @click="spineColor = swatch.hex"
                  ></button>
                </div>
              </div>
            </div>

            <div v-if="coverPresets.length > 0" class="field">
              <span>選擇平台書皮外觀（公開至 3D 書櫃時套用）</span>
              <div class="preset-strip">
                <button
                  v-for="preset in coverPresets"
                  :key="preset.id"
                  class="preset-card"
                  :class="{ active: coverPresetId === preset.id }"
                  type="button"
                  :title="preset.description || preset.name"
                  @click="selectCoverPreset(preset)"
                >
                  <img :src="resolvePresetCover(preset)" :alt="preset.name">
                  <span class="preset-name">{{ preset.name }}</span>
                  <span v-if="preset.themeTag" class="preset-tag">{{ preset.themeTag }}</span>
                </button>
              </div>
            </div>

            <label class="field">
              <span>編者語 / 作品集簡介</span>
              <textarea
                v-model="description"
                rows="3"
                maxlength="1000"
                placeholder="簡短記錄這本作品集的主題、靈感或收錄方向…"
              ></textarea>
            </label>

            <label class="public-toggle">
              <input v-model="isPublic" type="checkbox">
              <span>設為公開作品集（供未來外部圖書館書架收錄）</span>
            </label>

            <div v-if="orderedSelected.length > 0" class="order-box">
              <p class="order-title">已收錄頁序（共 {{ orderedSelected.length }} 頁）</p>
              <ul class="order-list">
                <li v-for="(item, idx) in orderedSelected" :key="item.id" class="order-row">
                  <span class="page-num">P.{{ idx + 1 }}</span>
                  <img :src="resolveThumbnailUrl(item.thumbnailUrl || item.originalFileUrl)" alt="">
                  <span class="order-name">{{ artTitle(item) }}</span>
                  <button
                    class="mini-pill"
                    :class="{ cover: coverArtworkId === item.id }"
                    type="button"
                    @click="coverArtworkId = item.id"
                  >
                    {{ coverArtworkId === item.id ? '封面' : '設為封面' }}
                  </button>
                  <button class="step-btn" type="button" :disabled="idx === 0" @click="moveOrder(idx, -1)">↑</button>
                  <button class="step-btn" type="button" :disabled="idx === orderedSelected.length - 1" @click="moveOrder(idx, 1)">↓</button>
                </li>
              </ul>
            </div>
          </div>

          <div class="picker-col">
            <div class="picker-head">
              <p class="picker-title">從個人作品中勾選收錄（{{ selectedIds.length }} 已選／共 {{ artworks.length }} 張）</p>
              <input
                v-if="artworks.length > PICKER_PAGE_SIZE"
                v-model="pickerQuery"
                class="picker-search"
                type="search"
                placeholder="篩選作品名稱…"
              >
            </div>
            <div v-if="artworks.length === 0" class="picker-empty">
              目前還沒有已上傳的作品，建立空白作品集後也可以隨時回來加入。
            </div>
            <div v-else-if="filteredArtworks.length === 0" class="picker-empty">
              找不到符合「{{ pickerQuery }}」的作品。
            </div>
            <template v-else>
              <div class="picker-grid">
                <button
                  v-for="art in pagedArtworks"
                  :key="art.id"
                  class="pick-tile"
                  :class="{ picked: selectedIds.includes(art.id) }"
                  type="button"
                  @click="toggleArtwork(art.id)"
                >
                  <img :src="resolveThumbnailUrl(art.thumbnailUrl || art.originalFileUrl)" :alt="artTitle(art)" loading="lazy">
                  <span v-if="selectedIds.includes(art.id)" class="pick-order">
                    {{ selectedIds.indexOf(art.id) + 1 }}
                  </span>
                  <span class="pick-caption">{{ artTitle(art) }}</span>
                </button>
              </div>
              <div v-if="totalPickerPages > 1" class="picker-pager" aria-label="作品選單分頁">
                <button
                  class="pager-btn"
                  type="button"
                  :disabled="pickerPage <= 1"
                  @click="setPickerPage(pickerPage - 1)"
                >
                  ← 上一頁
                </button>
                <span class="pager-info">第 {{ pickerPage }} / {{ totalPickerPages }} 頁</span>
                <button
                  class="pager-btn"
                  type="button"
                  :disabled="pickerPage >= totalPickerPages"
                  @click="setPickerPage(pickerPage + 1)"
                >
                  下一頁 →
                </button>
              </div>
            </template>
          </div>
        </div>

        <p v-if="localError" class="col-error" role="alert">{{ localError }}</p>

        <div class="col-foot">
          <button class="outline-btn" type="button" :disabled="saving" @click="emit('close')">取消</button>
          <button class="ink-btn" type="submit" :disabled="saving">
            {{ saving ? '儲存中…' : editing ? '儲存作品集' : '建立作品集' }}
          </button>
        </div>
      </form>
    </div>
  </Teleport>
</template>

<style scoped>
.col-overlay {
  position: fixed;
  inset: 0;
  z-index: 96;
  display: grid;
  place-items: center;
  padding: 1.25rem;
  background: rgba(15, 20, 17, 0.54);
  backdrop-filter: blur(5px);
}

.col-dialog {
  display: grid;
  gap: 1.1rem;
  width: min(56rem, 100%);
  max-height: 90vh;
  overflow: hidden;
  grid-template-rows: auto minmax(0, 1fr) auto;
  padding: 1.5rem 1.7rem;
  border: 1px solid rgba(30, 36, 32, 0.14);
  border-radius: 20px;
  background: #fffdf8;
  color: #1e2420;
  box-shadow: 0 22px 54px rgba(15, 20, 17, 0.22);
}

.col-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
}

.col-kicker {
  margin: 0 0 0.15rem;
  color: #9c722d;
  font-size: 0.72rem;
  font-weight: 700;
  letter-spacing: 0.14em;
  text-transform: uppercase;
}

.col-head h2 {
  margin: 0;
  font-size: 1.45rem;
  color: #1e2420;
}

.close-btn {
  width: 32px;
  height: 32px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: #6b746e;
  cursor: pointer;
}

.close-btn:hover {
  background: rgba(30, 36, 32, 0.08);
  color: #1e2420;
}

.col-body {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.05fr);
  gap: 1.4rem;
  overflow: auto;
  padding-right: 0.2rem;
}

.meta-col,
.picker-col {
  display: grid;
  align-content: start;
  gap: 0.9rem;
}

.row-2 {
  display: grid;
  grid-template-columns: 0.9fr 1.1fr;
  gap: 0.75rem;
}

.field {
  display: grid;
  gap: 0.35rem;
  font-size: 0.82rem;
  font-weight: 600;
  color: #363e39;
}

.field input,
.field textarea {
  width: 100%;
  padding: 0.5rem 0.7rem;
  border: 1px solid rgba(30, 36, 32, 0.18);
  border-radius: 10px;
  background: #f6f2ea;
  color: #1e2420;
  font: inherit;
  font-weight: 400;
}

.field input:focus,
.field textarea:focus {
  outline: none;
  border-color: #1e2420;
  background: #fffdf8;
}

.swatch-row {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  min-height: 36px;
}

.swatch {
  width: 24px;
  height: 24px;
  border: 2px solid transparent;
  border-radius: 999px;
  cursor: pointer;
  transition: transform 140ms ease;
}

.swatch.active {
  border-color: #1e2420;
  box-shadow: 0 0 0 2px #fffdf8 inset;
  transform: scale(1.12);
}

.preset-strip {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(6.2rem, 1fr));
  align-content: start;
  gap: 0.55rem;
  max-height: 280px;
  overflow-y: auto;
  padding: 0.45rem;
  border: 1px solid rgba(30, 36, 32, 0.12);
  border-radius: 12px;
  background: rgba(246, 242, 234, 0.55);
  scrollbar-width: thin;
  scrollbar-color: rgba(156, 114, 45, 0.45) transparent;
}

.preset-strip::-webkit-scrollbar {
  width: 6px;
}

.preset-strip::-webkit-scrollbar-thumb {
  background: rgba(156, 114, 45, 0.4);
  border-radius: 999px;
}

.preset-strip::-webkit-scrollbar-track {
  background: transparent;
}

.preset-card {
  display: grid;
  align-content: start;
  gap: 0.25rem;
  padding: 0.35rem;
  border: 2px solid rgba(30, 36, 32, 0.12);
  border-radius: 10px;
  background: #f6f2ea;
  color: #1e2420;
  text-align: left;
  cursor: pointer;
  transition: border-color 140ms ease, transform 140ms ease;
}

.preset-card.active {
  border-color: #9c722d;
  background: #fffdf8;
  box-shadow: 0 0 0 1px #9c722d;
}

.preset-card img {
  display: block;
  width: 100%;
  aspect-ratio: 2 / 3;
  border-radius: 6px;
  object-fit: cover;
}

.preset-name {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  font-size: 0.74rem;
  font-weight: 700;
  line-height: 1.25;
}

.preset-tag {
  font-size: 0.66rem;
  color: #6b746e;
}

.public-toggle {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.84rem;
  color: #363e39;
  cursor: pointer;
}

.order-box {
  display: grid;
  gap: 0.45rem;
  padding: 0.75rem;
  border: 1px solid rgba(30, 36, 32, 0.1);
  border-radius: 12px;
  background: #f6f2ea;
}

.order-title,
.picker-title {
  margin: 0;
  font-size: 0.82rem;
  font-weight: 700;
  color: #363e39;
}

.order-list {
  display: grid;
  gap: 0.35rem;
  max-height: 12rem;
  overflow: auto;
  margin: 0;
  padding: 0;
  list-style: none;
}

.order-row {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  padding: 0.3rem 0.4rem;
  border-radius: 8px;
  background: #fffdf8;
}

.page-num {
  font-size: 0.74rem;
  font-weight: 700;
  color: #9c722d;
  min-width: 1.8rem;
}

.order-row img {
  width: 28px;
  height: 28px;
  border-radius: 5px;
  object-fit: cover;
}

.order-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 0.8rem;
}

.mini-pill {
  padding: 0.16rem 0.48rem;
  border: 1px solid rgba(30, 36, 32, 0.18);
  border-radius: 999px;
  background: transparent;
  color: #5c665e;
  font-size: 0.7rem;
  font-weight: 600;
  cursor: pointer;
}

.mini-pill.cover {
  border-color: #9c722d;
  background: rgba(229, 185, 107, 0.3);
  color: #6d4910;
}

.step-btn {
  width: 22px;
  height: 22px;
  border: 1px solid rgba(30, 36, 32, 0.15);
  border-radius: 6px;
  background: #fffdf8;
  color: #1e2420;
  font-size: 0.72rem;
  cursor: pointer;
}

.step-btn:disabled {
  opacity: 0.35;
  cursor: default;
}

.picker-empty {
  padding: 2rem 1rem;
  border: 1px dashed rgba(30, 36, 32, 0.2);
  border-radius: 14px;
  color: #6b746e;
  font-size: 0.84rem;
  text-align: center;
}

.picker-head {
  display: grid;
  gap: 0.45rem;
}

.picker-search {
  width: 100%;
  padding: 0.42rem 0.65rem;
  border: 1px solid rgba(30, 36, 32, 0.18);
  border-radius: 9px;
  background: #f6f2ea;
  color: #1e2420;
  font: inherit;
  font-size: 0.82rem;
}

.picker-search:focus {
  outline: none;
  border-color: #1e2420;
  background: #fffdf8;
}

.picker-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  grid-auto-rows: max-content;
  align-content: start;
  gap: 0.6rem;
}

.picker-pager {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.6rem;
  padding-top: 0.35rem;
}

.pager-btn {
  padding: 0.34rem 0.72rem;
  border: 1px solid rgba(30, 36, 32, 0.2);
  border-radius: 8px;
  background: #fffdf8;
  color: #1e2420;
  font: inherit;
  font-size: 0.78rem;
  font-weight: 600;
  cursor: pointer;
}

.pager-btn:hover:not(:disabled) {
  border-color: #1e2420;
  background: #f6f2ea;
}

.pager-btn:disabled {
  opacity: 0.38;
  cursor: default;
}

.pager-info {
  font-size: 0.78rem;
  font-weight: 600;
  color: #5c665e;
}

.pick-tile {
  position: relative;
  display: grid;
  gap: 0.25rem;
  padding: 0;
  border: 2px solid transparent;
  border-radius: 10px;
  overflow: hidden;
  background: #f6f2ea;
  text-align: left;
  cursor: pointer;
  transition: border-color 140ms ease;
}

.pick-tile.picked {
  border-color: #1e2420;
}

.pick-tile img {
  display: block;
  width: 100%;
  aspect-ratio: 3 / 4;
  object-fit: cover;
}

.pick-order {
  position: absolute;
  top: 6px;
  right: 6px;
  display: grid;
  width: 22px;
  height: 22px;
  place-items: center;
  border-radius: 999px;
  background: #1e2420;
  color: #fffdf8;
  font-size: 0.72rem;
  font-weight: 700;
}

.pick-caption {
  padding: 0.2rem 0.4rem 0.35rem;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 0.74rem;
  color: #1e2420;
}

.col-error {
  margin: 0;
  color: #a93838;
  font-size: 0.84rem;
}

.col-foot {
  display: flex;
  justify-content: flex-end;
  gap: 0.6rem;
  padding-top: 0.7rem;
  border-top: 1px solid rgba(30, 36, 32, 0.08);
}

.ink-btn,
.outline-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 38px;
  padding: 0.45rem 1.05rem;
  border-radius: 10px;
  font: inherit;
  font-size: 0.88rem;
  font-weight: 600;
  cursor: pointer;
}

.ink-btn {
  border: 1px solid #1e2420;
  background: #1e2420;
  color: #fffdf8;
}

.outline-btn {
  border: 1px solid rgba(30, 36, 32, 0.2);
  background: #fffdf8;
  color: #1e2420;
}

@media (max-width: 760px) {
  .col-body {
    grid-template-columns: 1fr;
  }
}
</style>
