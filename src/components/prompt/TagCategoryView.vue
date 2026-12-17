<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import {
  ARTIST_CATEGORY_COLORS,
  artistCategoryColor,
  listCatalog,
  type ArtistCategory,
  type LensTag,
} from '@/api/promptLibraryApi'
import LibraryThumb from '@/components/prompt/LibraryThumb.vue'
import WorksPager from '@/components/safebooru/WorksPager.vue'
import { useAuth } from '@/composables/useAuth'
import { CATALOG_LABEL, type CatalogType } from '@/lib/catalogTypes'
import { resolveThumbnailUrl } from '@/lib/resolveThumbnailUrl'

const props = defineProps<{
  categoryType: CatalogType
  selectedTagEns: string[]
}>()

const emit = defineEmits<{
  toggle: [tag: LensTag, event?: Event]
}>()

const { token, openLogin, user } = useAuth()
const pageSizes = [25, 50, 100] as const
const groups = ref<{ group: string; tags: LensTag[] }[]>([])
const hiddenCount = ref(0)
const groupFilter = ref('')
const query = ref('')
const minPopularity = ref(0)
const page = ref(1)
const pageSize = ref<(typeof pageSizes)[number]>(25)
const loading = ref(false)
const error = ref('')
const copiedKey = ref('')
const preview = ref<LensTag | null>(null)
const consentOpen = ref(false)
const menuTag = ref('')
const menuPos = ref({ top: 0, left: 0 })
const newFolderName = ref('')
let copyTimer = 0

const protect = ref(readProtect())
const favorites = ref<LensTag[]>(readList('Favorites', (item) => Boolean(item?.tagEn)))
const folders = ref<ArtistCategory[]>(readList('Folders', (item) => Boolean(item?.id && item?.name)))
const links = ref<{ categoryId: number; tagEn: string }[]>(
  readList('Links', (item) => Boolean(item?.categoryId && item?.tagEn)),
)

watch(
  () => props.categoryType,
  () => {
    groupFilter.value = ''
    page.value = 1
    query.value = ''
    protect.value = readProtect()
    favorites.value = readList('Favorites', (item) => Boolean(item?.tagEn))
    folders.value = readList('Folders', (item) => Boolean(item?.id && item?.name))
    links.value = readList('Links', (item) => Boolean(item?.categoryId && item?.tagEn))
    void load()
  },
  { immediate: true },
)

watch(protect, () => {
  persistProtect()
  page.value = 1
  void load()
})

const visible = computed(() => {
  const needle = query.value.trim().toLowerCase()
  return groups.value
    .filter((group) => {
      if (groupFilter.value === 'fav') {
        return true
      }
      return !groupFilter.value || group.group === groupFilter.value
    })
    .flatMap((group) => group.tags)
    .filter((tag) => {
      if (groupFilter.value === 'fav' && !favorite(tag.tagEn)) {
        return false
      }
      if ((tag.popularity ?? 0) < minPopularity.value) {
        return false
      }
      if (!needle) {
        return true
      }
      const aliases = tag.aliases ?? ''
      return `${tag.tagEn} ${tag.labelZh} ${aliases}`.toLowerCase().includes(needle)
    })
})

const groupCounts = computed(() => {
  const needle = query.value.trim().toLowerCase()
  return groups.value.map((group) => ({
    id: group.group,
    label: group.group,
    count: group.tags.filter((tag) => {
      if ((tag.popularity ?? 0) < minPopularity.value) {
        return false
      }
      if (!needle) {
        return true
      }
      return `${tag.tagEn} ${tag.labelZh} ${tag.aliases ?? ''}`.toLowerCase().includes(needle)
    }).length,
  }))
})

const catalogTotal = computed(() => groupCounts.value.reduce((sum, group) => sum + group.count, 0))

const totalElements = computed(() => visible.value.length)
const totalPages = computed(() => (totalElements.value === 0 ? 0 : Math.ceil(totalElements.value / pageSize.value)))
const paged = computed(() => {
  const start = (page.value - 1) * pageSize.value
  return visible.value.slice(start, start + pageSize.value)
})

watch([visible, pageSize], () => {
  if (totalPages.value > 0 && page.value > totalPages.value) {
    page.value = totalPages.value
  }
})

function storeKey(kind: string) {
  return `genart.prompt.catalog.${kind}.${props.categoryType}.${user.value?.id ?? 'guest'}`
}

function readProtect() {
  return localStorage.getItem(`genart.prompt.catalogProtect.${props.categoryType}`) !== 'off'
}

function persistProtect() {
  localStorage.setItem(`genart.prompt.catalogProtect.${props.categoryType}`, protect.value ? 'on' : 'off')
}

function readList<T>(kind: string, keep: (item: T) => boolean): T[] {
  try {
    const raw = JSON.parse(localStorage.getItem(storeKey(kind)) || '[]') as T[]
    return Array.isArray(raw) ? raw.filter(keep) : []
  } catch {
    return []
  }
}

function persistLibrary() {
  localStorage.setItem(storeKey('Favorites'), JSON.stringify(favorites.value))
  localStorage.setItem(storeKey('Folders'), JSON.stringify(folders.value))
  localStorage.setItem(storeKey('Links'), JSON.stringify(links.value))
}

async function load() {
  loading.value = true
  error.value = ''
  try {
    const catalogue = await listCatalog(props.categoryType, !protect.value)
    groups.value = catalogue.groups
    hiddenCount.value = catalogue.hiddenCount
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '讀取失敗'
    groups.value = []
    hiddenCount.value = 0
  } finally {
    loading.value = false
  }
}

function promptText(tag: LensTag) {
  return tag.tagEn.replaceAll('_', ' ')
}

function hasThumb(url: string | null | undefined) {
  return Boolean(url && url.trim())
}

function favorite(tagEn: string) {
  return favorites.value.some((item) => item.tagEn === tagEn)
}

function folderColor(tagEn: string) {
  const link = links.value.find((item) => item.tagEn === tagEn)
  return folders.value.find((item) => item.id === link?.categoryId)?.color ?? ''
}

function selected(tag: LensTag) {
  return props.selectedTagEns.includes(tag.tagEn)
}

function requestProtectChange() {
  if (protect.value) {
    consentOpen.value = true
    return
  }
  protect.value = true
  persistProtect()
}

function agreeReveal() {
  protect.value = false
  consentOpen.value = false
  persistProtect()
}

function toggleFavorite(tag: LensTag) {
  if (!token.value) {
    openLogin()
    return
  }
  favorites.value = favorite(tag.tagEn)
    ? favorites.value.filter((item) => item.tagEn !== tag.tagEn)
    : [tag, ...favorites.value]
  persistLibrary()
}

function openFolder(tag: LensTag, event: MouseEvent) {
  if (!token.value) {
    openLogin()
    return
  }
  if (menuTag.value === tag.tagEn) {
    menuTag.value = ''
    return
  }
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
  menuPos.value = {
    top: rect.bottom + 8,
    left: Math.max(8, Math.min(rect.right - 220, window.innerWidth - 228)),
  }
  menuTag.value = tag.tagEn
}

function toggleFolder(categoryId: number) {
  if (!menuTag.value) {
    return
  }
  const tagEn = menuTag.value
  const exists = links.value.some((item) => item.categoryId === categoryId && item.tagEn === tagEn)
  links.value = exists
    ? links.value.filter((item) => !(item.categoryId === categoryId && item.tagEn === tagEn))
    : [...links.value, { categoryId, tagEn }]
  folders.value = folders.value.map((folder) => ({
    ...folder,
    artistCount: links.value.filter((item) => item.categoryId === folder.id).length,
  }))
  persistLibrary()
}

function addFolder() {
  const name = newFolderName.value.trim()
  if (!name) {
    return
  }
  const id = Date.now()
  folders.value = [
    ...folders.value,
    {
      id,
      name,
      color: artistCategoryColor(folders.value.length),
      sortOrder: folders.value.length,
      artistCount: 0,
    },
  ]
  newFolderName.value = ''
  persistLibrary()
}

async function copyTag(tag: LensTag) {
  const key = `${tag.group}:${tag.tagEn}`
  try {
    await navigator.clipboard.writeText(promptText(tag))
    copiedKey.value = key
  } catch {
    copiedKey.value = `${key}-fail`
  }
  window.clearTimeout(copyTimer)
  copyTimer = window.setTimeout(() => {
    copiedKey.value = ''
  }, 1400)
}

function emptyText() {
  if (!query.value.trim() && protect.value && hiddenCount.value > 0 && visible.value.length === 0) {
    return '保護模式已開，限制級內容不會顯示。'
  }
  return `沒有符合的${CATALOG_LABEL[props.categoryType]}詞。`
}

function goToPage(next: number) {
  if (next < 1 || (totalPages.value && next > totalPages.value)) {
    return
  }
  page.value = next
}

function setPageSize(next: (typeof pageSizes)[number]) {
  pageSize.value = next
  page.value = 1
}
</script>

<template>
  <div class="catalog">
    <aside class="rail">
      <section class="facet">
        <div class="facet-head">大分類</div>
        <div class="facet-list">
          <button type="button" class="facet-option" :class="{ on: !groupFilter }" @click="groupFilter = ''; page = 1">
            <span>全部</span>
            <em>{{ catalogTotal.toLocaleString() }}</em>
          </button>
          <button
            v-if="favorites.length"
            type="button"
            class="facet-option"
            :class="{ on: groupFilter === 'fav' }"
            @click="groupFilter = 'fav'; page = 1"
          >
            <span>收藏</span>
            <em>{{ favorites.length }}</em>
          </button>
          <button
            v-for="chip in groupCounts"
            :key="chip.id"
            type="button"
            class="facet-option"
            :class="{ on: groupFilter === chip.id }"
            @click="groupFilter = chip.id; page = 1"
          >
            <span>{{ chip.label }}</span>
            <em>{{ chip.count }}</em>
          </button>
        </div>
        <p v-if="protect && hiddenCount" class="hidden-note">已隱藏 {{ hiddenCount }} 筆限制級</p>
      </section>
    </aside>

    <div class="stage">
      <div class="toolbar">
        <input v-model="query" type="search" :placeholder="`搜尋${CATALOG_LABEL[categoryType]}中英文或別名`" @input="page = 1">
        <div class="tools">
          <button type="button" :class="{ on: minPopularity === 0 }" @click="minPopularity = 0; page = 1">全部</button>
          <button type="button" :class="{ on: minPopularity === 1000 }" @click="minPopularity = 1000; page = 1">>=1000</button>
          <button type="button" :class="{ on: minPopularity === 5000 }" @click="minPopularity = 5000; page = 1">>=5000</button>
          <button type="button" :class="{ on: protect }" @click="requestProtectChange">保護模式 {{ protect ? '開' : '關' }}</button>
        </div>
      </div>
      <p v-if="error" class="banner">{{ error }}</p>
      <p v-else-if="loading" class="banner">正在讀取{{ CATALOG_LABEL[categoryType] }}…</p>
      <p v-else-if="!paged.length" class="banner">{{ emptyText() }}</p>
      <div v-else class="pager-row">
        <div class="tools">
          <span>PER PAGE</span>
          <button v-for="size in pageSizes" :key="size" type="button" :class="{ on: pageSize === size }" @click="setPageSize(size)">{{ size }}</button>
        </div>
        <WorksPager
          :current-page="page"
          :total-pages="totalPages"
          :total-elements="totalElements"
          unit="筆"
          tone="ink"
          @prev="goToPage(page - 1)"
          @next="goToPage(page + 1)"
          @go="goToPage"
        />
      </div>
      <div v-if="paged.length" class="masonry">
        <article
          v-for="tag in paged"
          :key="`${tag.group}:${tag.tagEn}`"
          class="card"
          :class="{ picked: selected(tag), 'no-thumb': !hasThumb(tag.previewUrl) }"
        >
          <div class="frame">
            <LibraryThumb :src="hasThumb(tag.previewUrl) ? resolveThumbnailUrl(tag.previewUrl) : ''" :alt="promptText(tag)">
              <div class="placeholder">
                <strong>{{ tag.labelZh }}</strong>
                <span>{{ promptText(tag) }}</span>
                <span>貼文熱度 {{ (tag.popularity ?? 0).toLocaleString() }}</span>
              </div>
            </LibraryThumb>
            <button v-if="hasThumb(tag.previewUrl)" class="ov-full" type="button" aria-label="預覽" @click.stop="preview = tag">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></svg>
            </button>
            <button class="love" type="button" :aria-pressed="favorite(tag.tagEn)" @click.stop="toggleFavorite(tag)">
              {{ favorite(tag.tagEn) ? '♥' : '♡' }}
            </button>
            <button class="folder" type="button" @click.stop="openFolder(tag, $event)">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path :fill="folderColor(tag.tagEn) || '#fff'" d="M10 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-8l-2-2Z" />
              </svg>
            </button>
            <div class="actions">
              <button type="button" @click.stop="emit('toggle', tag, $event)">{{ selected(tag) ? '✓ 已加入' : '加入 Prompt' }}</button>
              <button type="button" @click.stop="copyTag(tag)">
                {{ copiedKey === `${tag.group}:${tag.tagEn}` ? '已複製' : copiedKey === `${tag.group}:${tag.tagEn}-fail` ? '複製失敗' : '複製 Prompt' }}
              </button>
            </div>
          </div>
          <div class="meta">
            <div>
              <strong :title="tag.tagEn">{{ promptText(tag) }}</strong>
              <span>{{ tag.labelZh }} · {{ (tag.popularity ?? 0).toLocaleString() }}</span>
            </div>
          </div>
        </article>
      </div>
    </div>

    <div v-if="preview" class="sheet" @click.self="preview = null">
      <figure class="preview">
        <img v-if="hasThumb(preview.previewUrl)" :src="resolveThumbnailUrl(preview.previewUrl)" :alt="promptText(preview)">
        <div v-else class="placeholder preview-ph">
          <strong>{{ preview.labelZh }}</strong>
          <span>{{ promptText(preview) }}</span>
        </div>
        <figcaption>
          <strong>{{ promptText(preview) }}</strong>
          <span>{{ preview.labelZh }}</span>
        </figcaption>
        <div class="actions bar">
          <button type="button" @click="copyTag(preview)">複製 Prompt</button>
          <button type="button" @click="emit('toggle', preview, $event)">{{ selected(preview) ? '✓ 已加入' : '加入 Prompt' }}</button>
        </div>
      </figure>
    </div>

    <div v-if="consentOpen" class="sheet" @click.self="consentOpen = false">
      <div class="dialog">
        <h2>顯示限制級內容</h2>
        <p>保護模式會把標成限制級的詞整筆藏起來，同意之後才會出現在這個分類裡。</p>
        <div class="row">
          <button type="button" @click="consentOpen = false">保持保護</button>
          <button class="gold" type="button" @click="agreeReveal">同意顯示</button>
        </div>
      </div>
    </div>

    <div v-if="menuTag" class="pop-backdrop" @click="menuTag = ''">
      <div class="folder-pop" :style="{ top: `${menuPos.top}px`, left: `${menuPos.left}px` }" @click.stop>
        <button v-for="folder in folders" :key="folder.id" type="button" @click="toggleFolder(folder.id)">
          <i :style="{ background: folder.color }"></i>
          <span>{{ folder.name }}</span>
          <em>{{ links.some((item) => item.categoryId === folder.id && item.tagEn === menuTag) ? '✓' : '' }}</em>
        </button>
        <form @submit.prevent="addFolder">
          <input v-model="newFolderName" maxlength="40" placeholder="新群組名稱">
          <button type="submit">新增</button>
        </form>
      </div>
    </div>
  </div>
</template>

<style scoped>
.catalog {
  display: grid;
  grid-template-columns: 240px minmax(0, 1fr);
  gap: 16px;
  min-height: 0;
  height: 100%;
  color: #111827;
  font-family: 'Microsoft JhengHei', '微軟正黑體', 'Noto Sans TC', sans-serif;
  font-size: 16px;
  font-weight: 500;
}

.rail {
  min-width: 0;
  overflow: auto;
}

.facet {
  border: 1px solid #d6c4a8;
  border-radius: 14px;
  background: #fff8ee;
  padding: 12px;
}

.facet-head {
  margin-bottom: 8px;
  color: #111827;
  font-weight: 700;
}

.facet-list {
  display: grid;
  gap: 4px;
}

.facet-option,
.tools button,
.actions button,
.dialog button,
.folder-pop button,
.folder-pop form button {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  border: 1px solid #c4b39a;
  border-radius: 10px;
  background: #f4ead8;
  padding: 8px 10px;
  color: #111827;
  font: inherit;
  font-weight: 600;
  cursor: pointer;
  text-align: left;
}

.facet-option.on,
.tools button.on {
  background: #e8b84a;
  border-color: #c4921f;
}

.facet-option em {
  color: #1f2937;
  font-style: normal;
  font-weight: 700;
}

.hidden-note,
.banner,
.meta span,
.meta em,
.placeholder span {
  color: #1f2937;
}

.stage {
  display: flex;
  min-width: 0;
  min-height: 0;
  flex-direction: column;
  overflow: auto;
  padding-bottom: 72px;
}

.toolbar {
  display: grid;
  gap: 10px;
  margin-bottom: 12px;
}

.toolbar input {
  width: 100%;
  box-sizing: border-box;
  border: 1px solid #c4b39a;
  border-radius: 999px;
  background: #fffdf8;
  padding: 10px 14px;
  color: #111827;
  font: inherit;
}

.tools {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
}

.tools button {
  width: auto;
  border-radius: 999px;
  padding: 8px 14px;
}

.pager-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 12px;
}

.masonry {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(186px, 1fr));
  gap: 22px 16px;
}

.card {
  min-width: 0;
}

.card.picked .frame {
  outline: 2px solid #e8b84a;
  outline-offset: 3px;
}

.frame {
  position: relative;
  overflow: hidden;
  aspect-ratio: 297 / 445;
  border-radius: 16px;
  background: #efe6d6;
  box-shadow: 0 0 0 1px rgba(17, 17, 17, 0.08);
}

.frame :deep(img) {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: top center;
}

.placeholder {
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  gap: 6px;
  box-sizing: border-box;
  height: 100%;
  padding: 16px;
  background: #f4ead8;
  color: #111827;
}

.placeholder strong,
.meta strong {
  color: #111827;
  font-weight: 700;
}

.love,
.folder,
.ov-full {
  position: absolute;
  top: 8px;
  display: grid;
  width: 28px;
  height: 28px;
  place-items: center;
  border: 1px solid #fff;
  border-radius: 8px;
  background: rgba(17, 17, 17, 0.45);
  color: #fff;
  cursor: pointer;
}

.love { right: 8px; }
.folder { right: 40px; padding: 0; }
.ov-full { left: 8px; }
.folder svg { width: 16px; height: 16px; }
.ov-full svg { width: 14px; height: 14px; fill: none; stroke: #fff; stroke-width: 1.8; }

.actions {
  position: absolute;
  right: 8px;
  bottom: 8px;
  left: 8px;
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 4px;
  opacity: 0;
}

.card:hover .actions,
.card:focus-within .actions,
.card.no-thumb .actions {
  opacity: 1;
}

.actions button {
  border-color: #fff;
  background: rgba(17, 17, 17, 0.55);
  color: #fff;
  border-radius: 999px;
  font-size: 14px;
  justify-content: center;
}

.actions.bar {
  position: static;
  opacity: 1;
  margin-top: 8px;
}

.actions.bar button,
.dialog .gold {
  background: #e8b84a;
  border-color: #c4921f;
  color: #111827;
}

.meta {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 2px 0;
}

.meta > div {
  min-width: 0;
  width: 100%;
}

.meta strong {
  display: block;
  overflow: hidden;
  font-size: 16px;
  font-weight: 650;
  line-height: 1.35;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.meta span {
  display: block;
  overflow: hidden;
  color: var(--ink-muted);
  font-size: 15px;
  line-height: 1.35;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.sheet {
  position: fixed;
  inset: 0;
  z-index: 30;
  display: grid;
  place-items: center;
  background: rgba(17, 17, 17, 0.45);
}

.preview,
.dialog {
  width: min(520px, calc(100vw - 32px));
  border: 1px solid #d6c4a8;
  border-radius: 16px;
  background: #fff8ee;
  padding: 16px;
  color: #111827;
}

.preview img {
  width: 100%;
  max-height: 70vh;
  object-fit: contain;
  object-position: top center;
  background: #efe6d6;
}

.dialog h2 {
  margin: 0 0 8px;
}

.dialog .row {
  display: flex;
  gap: 8px;
  margin-top: 12px;
}

.dialog .row button {
  width: auto;
  flex: 1;
  justify-content: center;
  border-radius: 999px;
}

.pop-backdrop {
  position: fixed;
  inset: 0;
  z-index: 24;
}

.folder-pop {
  position: fixed;
  z-index: 25;
  width: 220px;
  display: grid;
  gap: 6px;
  border: 1px solid #d6c4a8;
  border-radius: 12px;
  background: #fff8ee;
  padding: 10px;
}

.folder-pop i {
  display: inline-block;
  width: 10px;
  height: 10px;
  border-radius: 99px;
}

.folder-pop form {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 6px;
}

.folder-pop input {
  border: 1px solid #c4b39a;
  border-radius: 8px;
  padding: 6px 8px;
  color: #111827;
  font: inherit;
}

@media (max-width: 840px) {
  .catalog {
    grid-template-columns: 1fr;
  }
}
</style>
