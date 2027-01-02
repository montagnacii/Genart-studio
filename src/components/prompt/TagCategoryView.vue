<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import {
  ARTIST_CATEGORY_COLORS,
  artistCategoryColor,
  listCatalog,
  updateCatalogTagRestricted,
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
  query: string
  railOpen: boolean
}>()

const emit = defineEmits<{
  toggle: [tag: LensTag, event?: Event]
}>()

const { token, openLogin, user, isAdmin } = useAuth()
const pageSizes = [25, 50, 100] as const
const groups = ref<{ group: string; tags: LensTag[] }[]>([])
const hiddenCount = ref(0)
const groupFilter = ref('')
const minPopularity = ref(0)
const page = ref(1)
const pageSize = ref<(typeof pageSizes)[number]>(25)
const loading = ref(false)
const error = ref('')
const copiedKey = ref('')
const savingRestrictedIds = ref<number[]>([])
const preview = ref<LensTag | null>(null)
const COMPOUND_EXPRESSION_GROUP = '精選複合表情'
const COMPOUND_OUTFIT_GROUP = '套裝'
const COMPOUND_EXPRESSION_ORIGIN_URL = '/files/catalog-previews/expression/compound-origin.webp'

function isCompoundGroup(group: string) {
  return group === COMPOUND_EXPRESSION_GROUP || group === COMPOUND_OUTFIT_GROUP
}

function isOutfitTag(tag: LensTag) {
  return props.categoryType === 'clothing' && tag.group === COMPOUND_OUTFIT_GROUP
}
const previewCompareOrigin = computed(() => (
  props.categoryType === 'expression' && preview.value?.group === COMPOUND_EXPRESSION_GROUP
    ? resolveThumbnailUrl(COMPOUND_EXPRESSION_ORIGIN_URL)
    : ''
))
const consentOpen = ref(false)
const menuTag = ref('')
const menuPos = ref({ top: 0, left: 0 })
const newFolderName = ref('')
const newFolderColor = ref<string>(ARTIST_CATEGORY_COLORS[0])
const manageOpen = ref(false)
const libraryOpen = ref(true)
const groupsOpen = ref(true)
const filtersOpen = ref(true)
let copyTimer = 0
let wasNarrow = false
let wasPhone = false
const PHONE_MAX = 767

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
    menuTag.value = ''
    manageOpen.value = false
    protect.value = readProtect()
    favorites.value = readList('Favorites', (item) => Boolean(item?.tagEn))
    folders.value = readList('Folders', (item) => Boolean(item?.id && item?.name))
    links.value = readList('Links', (item) => Boolean(item?.categoryId && item?.tagEn))
    groupsOpen.value = window.innerWidth > PHONE_MAX
    filtersOpen.value = window.innerWidth > PHONE_MAX
    void load()
  },
  { immediate: true },
)

watch(protect, () => {
  persistProtect()
  page.value = 1
  void load()
})

watch(
  () => user.value?.id,
  () => {
    favorites.value = readList('Favorites', (item) => Boolean(item?.tagEn))
    folders.value = readList('Folders', (item) => Boolean(item?.id && item?.name))
    links.value = readList('Links', (item) => Boolean(item?.categoryId && item?.tagEn))
    if (groupFilter.value === 'fav' || groupFilter.value.startsWith('folder:')) {
      groupFilter.value = ''
      page.value = 1
    }
  },
)

const folderFilterId = computed(() => {
  if (!groupFilter.value.startsWith('folder:')) {
    return 0
  }
  return Number(groupFilter.value.slice(7)) || 0
})

watch(
  () => props.query,
  () => {
    page.value = 1
  },
)

const visible = computed(() => {
  const needle = props.query.trim().toLowerCase()
  const folderId = folderFilterId.value
  return groups.value
    .filter((group) => {
      if (!groupFilter.value || groupFilter.value === 'fav' || folderId) {
        return true
      }
      return group.group === groupFilter.value
    })
    .flatMap((group) => group.tags)
    .filter((tag) => {
      if (groupFilter.value === 'fav' && !favorite(tag.tagEn)) {
        return false
      }
      if (folderId && !inFolder(tag.tagEn, folderId)) {
        return false
      }
      if (!isCompoundGroup(tag.group) && (tag.popularity ?? 0) < minPopularity.value) {
        return false
      }
      if (!needle) {
        return true
      }
      const aliases = tag.aliases ?? ''
      return `${tag.tagEn} ${promptText(tag)} ${tag.labelZh} ${aliases}`.toLowerCase().includes(needle)
    })
})

const groupCounts = computed(() => {
  const needle = props.query.trim().toLowerCase()
  return groups.value.map((group) => ({
    id: group.group,
    label: group.group,
    count: group.tags.filter((tag) => {
      if (!isCompoundGroup(tag.group) && (tag.popularity ?? 0) < minPopularity.value) {
        return false
      }
      if (!needle) {
        return true
      }
      return `${tag.tagEn} ${promptText(tag)} ${tag.labelZh} ${tag.aliases ?? ''}`.toLowerCase().includes(needle)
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

function inFolder(tagEn: string, categoryId: number) {
  return links.value.some((item) => item.categoryId === categoryId && item.tagEn === tagEn)
}

function folderCount(categoryId: number) {
  return links.value.filter((item) => item.categoryId === categoryId).length
}

function selectFilter(next: string, fromLibrary = false) {
  groupFilter.value = next
  page.value = 1
  if (fromLibrary && window.innerWidth <= 840) {
    libraryOpen.value = false
  }
  if (!fromLibrary && window.innerWidth <= PHONE_MAX) {
    groupsOpen.value = false
  }
}

function syncLibraryOpen() {
  const narrow = window.innerWidth <= 840
  const phone = window.innerWidth <= PHONE_MAX
  if (narrow && !wasNarrow) {
    libraryOpen.value = false
  }
  if (!narrow) {
    libraryOpen.value = true
  }
  if (phone && !wasPhone) {
    groupsOpen.value = false
    filtersOpen.value = false
  }
  if (!phone) {
    groupsOpen.value = true
    filtersOpen.value = true
  }
  wasNarrow = narrow
  wasPhone = phone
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

async function toggleRestricted(tag: LensTag) {
  if (!isAdmin.value || !token.value || savingRestrictedIds.value.includes(tag.id)) {
    return
  }
  const nextRestricted = !tag.restricted
  savingRestrictedIds.value = [...savingRestrictedIds.value, tag.id]
  error.value = ''
  try {
    const updated = await updateCatalogTagRestricted(token.value, tag.id, nextRestricted)
    if (protect.value && updated.restricted) {
      groups.value = groups.value
        .map((group) => ({
          ...group,
          tags: group.tags.filter((item) => item.id !== tag.id),
        }))
        .filter((group) => group.tags.length > 0)
      hiddenCount.value += 1
      if (preview.value?.id === tag.id) {
        preview.value = null
      }
    } else {
      groups.value = groups.value.map((group) => ({
        ...group,
        tags: group.tags.map((item) => (
          item.id === tag.id ? { ...item, restricted: updated.restricted } : item
        )),
      }))
      if (preview.value?.id === tag.id) {
        preview.value = { ...preview.value, restricted: updated.restricted }
      }
    }
  } catch (err) {
    error.value = err instanceof Error ? err.message : '更新限制級標註失敗'
  } finally {
    savingRestrictedIds.value = savingRestrictedIds.value.filter((id) => id !== tag.id)
  }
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
  const popWidth = 240
  menuPos.value = {
    top: rect.bottom + 8,
    left: Math.max(8, Math.min(rect.right - popWidth, window.innerWidth - popWidth - 8)),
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
      color: newFolderColor.value || artistCategoryColor(folders.value.length),
      sortOrder: folders.value.length,
      artistCount: 0,
    },
  ]
  newFolderName.value = ''
  newFolderColor.value = artistCategoryColor(folders.value.length)
  persistLibrary()
}

function openManage() {
  if (!token.value) {
    openLogin()
    return
  }
  menuTag.value = ''
  manageOpen.value = true
}

function renameFolder(folder: ArtistCategory, name: string) {
  const next = name.trim()
  if (!next || next === folder.name) {
    return
  }
  folders.value = folders.value.map((item) => (
    item.id === folder.id ? { ...item, name: next } : item
  ))
  persistLibrary()
}

function recolorFolder(folder: ArtistCategory, color: string) {
  if (color === folder.color) {
    return
  }
  folders.value = folders.value.map((item) => (
    item.id === folder.id ? { ...item, color } : item
  ))
  persistLibrary()
}

function removeFolder(folder: ArtistCategory) {
  folders.value = folders.value.filter((item) => item.id !== folder.id)
  links.value = links.value.filter((item) => item.categoryId !== folder.id)
  if (groupFilter.value === `folder:${folder.id}`) {
    groupFilter.value = ''
    page.value = 1
  }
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
  if (groupFilter.value === 'fav' && !props.query.trim()) {
    return '還沒有收藏。'
  }
  if (folderFilterId.value && !props.query.trim()) {
    return '這個群組還沒有詞。'
  }
  if (!props.query.trim() && protect.value && hiddenCount.value > 0 && visible.value.length === 0) {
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

function setMinPopularity(next: number) {
  minPopularity.value = next
  page.value = 1
  if (window.innerWidth <= PHONE_MAX) {
    filtersOpen.value = false
  }
}

onMounted(() => {
  wasNarrow = window.innerWidth <= 840
  wasPhone = window.innerWidth <= PHONE_MAX
  libraryOpen.value = !wasNarrow
  groupsOpen.value = !wasPhone
  filtersOpen.value = !wasPhone
  window.addEventListener('resize', syncLibraryOpen)
})

onUnmounted(() => {
  window.removeEventListener('resize', syncLibraryOpen)
})

defineExpose({
  folders,
  groupFilter,
  selectFilter,
})
</script>

<template>
  <div class="catalog" :class="{ 'rail-closed': !railOpen }">
    <aside id="catalog-rail" class="rail" aria-label="篩選" :inert="!railOpen">
      <section class="facet library-facet">
        <button type="button" class="facet-head toggle" @click="libraryOpen = !libraryOpen">
          <span>收藏與群組</span>
          <span class="facet-meta">
            <span v-if="groupFilter === 'fav' || folderFilterId" class="facet-badge">1</span>
            <span>{{ libraryOpen ? '▴' : '▾' }}</span>
          </span>
        </button>
        <div v-show="libraryOpen" class="facet-body">
          <div class="facet-list">
            <button
              type="button"
              class="facet-option"
              :class="{ on: groupFilter === 'fav' }"
              @click="selectFilter('fav', true)"
            >
              <span>我的收藏</span>
              <em>{{ favorites.length }}</em>
            </button>
            <button
              v-for="folder in folders"
              :key="folder.id"
              type="button"
              class="facet-option"
              :class="{ on: groupFilter === `folder:${folder.id}` }"
              @click="selectFilter(`folder:${folder.id}`, true)"
            >
              <i class="chip-dot" :style="{ background: folder.color }"></i>
              <span>{{ folder.name }}</span>
              <em>{{ folderCount(folder.id) }}</em>
            </button>
          </div>
          <button type="button" class="manage-link" @click="openManage">管理群組</button>
        </div>
      </section>
      <section class="facet">
        <button type="button" class="facet-head toggle" @click="groupsOpen = !groupsOpen">
          <span>大分類</span>
          <span class="facet-meta">
            <span v-if="groupFilter && groupFilter !== 'fav' && !groupFilter.startsWith('folder:')" class="facet-badge">1</span>
            <span>{{ groupsOpen ? '▴' : '▾' }}</span>
          </span>
        </button>
        <div v-show="groupsOpen" class="facet-list">
          <button type="button" class="facet-option" :class="{ on: !groupFilter }" @click="selectFilter('')">
            <span>全部</span>
            <em>{{ catalogTotal.toLocaleString() }}</em>
          </button>
          <button
            v-for="chip in groupCounts"
            :key="chip.id"
            type="button"
            class="facet-option"
            :class="{ on: groupFilter === chip.id }"
            @click="selectFilter(chip.id)"
          >
            <span>{{ chip.label }}</span>
            <em>{{ chip.count }}</em>
          </button>
        </div>
        <p v-if="protect && hiddenCount" class="hidden-note">已隱藏 {{ hiddenCount }} 筆限制級</p>
      </section>
      <section class="facet">
        <button type="button" class="facet-head toggle" @click="filtersOpen = !filtersOpen">
          <span>篩選</span>
          <span class="facet-meta">
            <span v-if="minPopularity || !protect" class="facet-badge">1</span>
            <span>{{ filtersOpen ? '▴' : '▾' }}</span>
          </span>
        </button>
        <div v-show="filtersOpen" class="facet-list">
          <button type="button" class="facet-option" :class="{ on: minPopularity === 0 }" @click="setMinPopularity(0)">
            <span>全部</span>
          </button>
          <button type="button" class="facet-option" :class="{ on: minPopularity === 1000 }" @click="setMinPopularity(1000)">
            <span>>=1000</span>
          </button>
          <button type="button" class="facet-option" :class="{ on: minPopularity === 5000 }" @click="setMinPopularity(5000)">
            <span>>=5000</span>
          </button>
          <button type="button" class="facet-option" :class="{ on: protect }" @click="requestProtectChange">
            <span>保護模式 {{ protect ? '開' : '關' }}</span>
          </button>
        </div>
      </section>
    </aside>

    <div class="stage">
      <p v-if="error" class="banner">{{ error }}</p>
      <p v-else-if="loading" class="banner">正在讀取{{ CATALOG_LABEL[categoryType] }}…</p>
      <template v-else>
        <div class="active-filters">
          <strong>{{ totalElements.toLocaleString() }} 筆</strong>
        </div>
        <p v-if="!paged.length" class="banner">{{ emptyText() }}</p>
        <div v-else class="pager-row">
          <div class="page-tools">
            <span>每頁</span>
            <button
              v-for="size in pageSizes"
              :key="size"
              type="button"
              :class="{ on: pageSize === size }"
              @click="setPageSize(size)"
            >
              {{ size }}
            </button>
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
      </template>
      <div v-if="paged.length" class="masonry">
        <article
          v-for="tag in paged"
          :key="`${tag.group}:${tag.tagEn}`"
          class="card"
          :class="{ picked: selected(tag), 'no-thumb': !hasThumb(tag.previewUrl) }"
        >
          <div class="frame">
            <LibraryThumb
              :src="hasThumb(tag.previewUrl) ? resolveThumbnailUrl(tag.previewUrl) : ''"
              :alt="isOutfitTag(tag) ? (tag.labelZh || promptText(tag)) : promptText(tag)"
              :subtitle="tag.labelZh || promptText(tag)"
            />
            <button class="ov-full edge lower" type="button" aria-label="預覽" @click.stop="preview = tag">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></svg>
            </button>
            <button
              class="love in-frame"
              type="button"
              :aria-pressed="favorite(tag.tagEn)"
              :aria-label="favorite(tag.tagEn) ? '取消收藏' : '收藏'"
              @click.stop="toggleFavorite(tag)"
            >
              {{ favorite(tag.tagEn) ? '♥' : '♡' }}
            </button>
            <button
              class="folder"
              type="button"
              :aria-label="folderColor(tag.tagEn) ? '已分類' : '加入群組'"
              @click.stop="openFolder(tag, $event)"
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path :fill="folderColor(tag.tagEn) || '#fff'" d="M10 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-8l-2-2Z" />
              </svg>
            </button>
            <div class="artist-actions">
              <button type="button" @click.stop="emit('toggle', tag, $event)">{{ selected(tag) ? '✓ 已加入' : '＋ 加入' }}</button>
              <button type="button" @click.stop="copyTag(tag)">
                {{ copiedKey === `${tag.group}:${tag.tagEn}` ? '已複製' : copiedKey === `${tag.group}:${tag.tagEn}-fail` ? '複製失敗' : '複製' }}
              </button>
            </div>
          </div>
          <div class="meta">
            <div>
              <strong :title="isOutfitTag(tag) ? (tag.labelZh || tag.tagEn) : tag.tagEn">
                {{ isOutfitTag(tag) ? (tag.labelZh || promptText(tag)) : promptText(tag) }}
              </strong>
              <span :title="isOutfitTag(tag) ? promptText(tag) : undefined">
                <template v-if="isOutfitTag(tag)">{{ promptText(tag) }}</template>
                <template v-else>{{ tag.labelZh }}<template v-if="(tag.popularity ?? 0) > 0"> · {{ (tag.popularity ?? 0).toLocaleString() }}</template></template>
              </span>
            </div>
            <button
              v-if="isAdmin"
              type="button"
              class="restricted-toggle"
              :class="{ on: Boolean(tag.restricted) }"
              :disabled="savingRestrictedIds.includes(tag.id)"
              :aria-pressed="Boolean(tag.restricted)"
              :title="tag.restricted ? '目前為限制級，點擊取消限制級標註' : '目前為一般標籤，點擊標註為限制級'"
              @click.stop="toggleRestricted(tag)"
            >
              {{ savingRestrictedIds.includes(tag.id) ? '…' : '18+' }}
            </button>
          </div>
        </article>
      </div>
      <div v-if="!loading && !error && paged.length" class="pager-row">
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
    </div>

    <div v-if="preview" class="sheet" @click.self="preview = null">
      <figure class="preview" :class="{ compare: Boolean(previewCompareOrigin) }">
        <div v-if="previewCompareOrigin" class="preview-compare">
          <div class="compare-pane">
            <span class="compare-badge">原圖</span>
            <img
              :src="previewCompareOrigin"
              alt="原圖基準"
              loading="lazy"
              decoding="async"
            >
          </div>
          <div class="compare-pane">
            <span class="compare-badge is-after">套用後</span>
            <img
              v-if="hasThumb(preview.previewUrl)"
              :src="resolveThumbnailUrl(preview.previewUrl)"
              :alt="promptText(preview)"
              loading="lazy"
              decoding="async"
            >
            <div v-else class="preview-ph">
              <LibraryThumb src="" :alt="promptText(preview)" :subtitle="preview.labelZh || promptText(preview)" />
            </div>
          </div>
        </div>
        <img
          v-else-if="hasThumb(preview.previewUrl)"
          :src="resolveThumbnailUrl(preview.previewUrl)"
          :alt="promptText(preview)"
          loading="lazy"
          decoding="async"
        >
        <div v-else class="preview-ph">
          <LibraryThumb src="" :alt="promptText(preview)" :subtitle="preview.labelZh || promptText(preview)" />
        </div>
        <figcaption>
          <strong>{{ isOutfitTag(preview) ? (preview.labelZh || promptText(preview)) : promptText(preview) }}</strong>
          <span>{{ isOutfitTag(preview) ? promptText(preview) : preview.labelZh }}</span>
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
        <p v-if="!folders.length" class="pop-empty">還沒有群組</p>
        <form @submit.prevent="addFolder">
          <input v-model="newFolderName" maxlength="40" placeholder="新群組名稱">
          <button type="submit">新增</button>
        </form>
        <button class="manage" type="button" @click="openManage">+ 管理群組</button>
      </div>
    </div>

    <div v-if="manageOpen" class="sheet" @click.self="manageOpen = false">
      <section class="category-modal" role="dialog" aria-labelledby="manage-title">
        <header>
          <h2 id="manage-title">管理群組</h2>
          <button type="button" @click="manageOpen = false">關閉</button>
        </header>
        <form @submit.prevent="addFolder">
          <input v-model="newFolderName" maxlength="40" placeholder="新群組名稱">
          <div class="swatches">
            <button
              v-for="color in ARTIST_CATEGORY_COLORS"
              :key="color"
              type="button"
              :class="{ on: newFolderColor === color }"
              :style="{ background: color }"
              :aria-label="color"
              @click="newFolderColor = color"
            ></button>
          </div>
          <button class="add" type="submit">新增群組</button>
        </form>
        <ul>
          <li v-for="folder in folders" :key="folder.id">
            <input :value="folder.name" maxlength="40" @change="renameFolder(folder, ($event.target as HTMLInputElement).value)">
            <div class="swatches">
              <button
                v-for="color in ARTIST_CATEGORY_COLORS"
                :key="color"
                type="button"
                :class="{ on: folder.color === color }"
                :style="{ background: color }"
                :aria-label="color"
                @click="recolorFolder(folder, color)"
              ></button>
            </div>
            <span>{{ folderCount(folder.id) }}</span>
            <button type="button" @click="removeFolder(folder)">刪除</button>
          </li>
        </ul>
      </section>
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
  transition: grid-template-columns 280ms cubic-bezier(0.22, 1, 0.36, 1), gap 280ms cubic-bezier(0.22, 1, 0.36, 1);
}

.catalog.rail-closed {
  grid-template-columns: 0 minmax(0, 1fr);
  gap: 0;
}

.rail {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: 10px;
  overflow: auto;
  font-family: 'Cormorant Garamond', 'Noto Serif TC', serif;
  font-size: 16px;
  font-weight: 600;
}

.catalog.rail-closed .rail {
  overflow: hidden;
  opacity: 0;
  pointer-events: none;
}

.facet {
  border: 1px solid rgba(30, 36, 32, 0.16);
  border-radius: 12px;
  background: #fffdf8;
}

.facet-head {
  margin-bottom: 0;
  color: var(--ink-dark, #1e2420);
  font-weight: 600;
}

.facet-head.toggle {
  display: flex;
  width: 100%;
  min-height: 40px;
  align-items: center;
  justify-content: space-between;
  margin: 0;
  border: 0;
  border-radius: 12px;
  background: transparent;
  padding: 8px 10px;
  color: inherit;
  font: inherit;
  font-weight: 600;
  cursor: pointer;
}

.facet-head.toggle:hover {
  background: rgba(229, 185, 107, 0.22);
}

.library-facet .facet-head.toggle {
  margin-bottom: 0;
}

.library-facet .facet-body {
  display: grid;
  gap: 8px;
  padding: 0 8px 8px;
}

.facet-meta {
  display: flex;
  align-items: center;
  gap: 6px;
}

.facet-badge {
  min-width: 18px;
  border-radius: 999px;
  background: #e8b84a;
  padding: 0 6px;
  color: #111827;
  font-size: 13px;
  line-height: 18px;
  text-align: center;
}

.chip-dot {
  display: block;
  width: 8px;
  height: 8px;
  flex: none;
  border-radius: 999px;
}

.manage-link {
  width: 100%;
  border: 1px solid transparent;
  border-radius: 8px;
  background: transparent;
  padding: 6px;
  color: var(--ink-dark, #1e2420);
  font: inherit;
  font-weight: 600;
  cursor: pointer;
  text-align: left;
}

.manage-link:hover {
  border-color: rgba(229, 185, 107, 0.9);
  background: rgba(229, 185, 107, 0.28);
  box-shadow: inset 3px 0 0 var(--sunlight-gold, #e5b96b);
}

.facet-list {
  display: grid;
  gap: 2px;
  padding: 0 8px 8px;
}

.library-facet .facet-list {
  padding: 0;
}

.facet-option {
  display: flex;
  align-items: center;
  justify-content: flex-start;
  gap: 8px;
  width: 100%;
  border: 1px solid transparent;
  border-radius: 8px;
  background: transparent;
  padding: 6px;
  color: var(--ink-dark, #1e2420);
  font: inherit;
  font-weight: 600;
  cursor: pointer;
  text-align: left;
  transition: background 160ms ease, border-color 160ms ease, box-shadow 160ms ease;
}

.facet-option:hover {
  border-color: rgba(229, 185, 107, 0.9);
  background: rgba(229, 185, 107, 0.28);
  box-shadow: inset 3px 0 0 var(--sunlight-gold, #e5b96b);
}

.facet-option.on {
  border-color: var(--sunlight-gold, #e5b96b);
  background: var(--sunlight-gold, #e5b96b);
  box-shadow: none;
}

.facet-option.on:hover {
  border-color: #c9963d;
  background: #efc98a;
}

.tools button,
.actions button,
.dialog button,
.folder-pop button,
.folder-pop form button,
.category-modal header button,
.category-modal .add,
.category-modal li > button {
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

.tools button.on {
  background: #e8b84a;
  border-color: #c4921f;
}

.facet-option span {
  flex: 1;
  min-width: 0;
}

.facet-option em {
  margin-left: auto;
  color: #1f2937;
  font-style: normal;
  font-weight: 700;
}

.hidden-note {
  margin: 0;
  padding: 0 10px 8px;
  color: #1f2937;
}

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

.active-filters {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 12px;
  margin: 0 0 4px;
  padding: 4px 0;
  color: var(--ink-dark);
  font-family: 'Cormorant Garamond', 'Noto Serif TC', serif;
  font-size: 18px;
  font-weight: 600;
}

.page-tools {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--ink-dark);
  font-size: 16px;
  font-weight: 560;
}

.page-tools button {
  min-height: 36px;
  border: 0;
  border-radius: 999px;
  background: var(--paper-aged);
  padding: 0 12px;
  color: var(--ink-dark);
  cursor: pointer;
}

.page-tools button.on {
  background: var(--sunlight-gold);
  color: var(--ink-dark);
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
  justify-content: center;
  gap: 12px;
  margin-bottom: 12px;
}

.masonry {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(186px, 1fr));
  gap: 22px 16px;
}

.card {
  position: relative;
  display: flex;
  flex-direction: column;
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
  border: 0;
  border-radius: 16px;
  background: #eae6df;
  box-shadow: 0 0 0 1px rgba(17, 17, 17, 0.08), 0 1px 2px rgba(17, 17, 17, 0.04), 0 10px 24px rgba(17, 17, 17, 0.06);
}

.card:hover .frame {
  box-shadow: 0 0 0 1px rgba(17, 17, 17, 0.16), 0 1px 2px rgba(17, 17, 17, 0.04), 0 14px 32px rgba(17, 17, 17, 0.1);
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

.card.no-thumb .artist-actions,
.frame:has(.thumb-fallback) .artist-actions {
  opacity: 1;
}

.ov-full.edge {
  top: 40px;
  opacity: 0;
}

.ov-full.edge.lower {
  top: 72px;
}

.card:hover .ov-full.edge,
.card:focus-within .ov-full.edge {
  opacity: 1;
}

.artist-actions {
  position: absolute;
  right: 8px;
  bottom: 8px;
  left: 8px;
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 4px;
  opacity: 0;
}

.card:hover .artist-actions,
.card:focus-within .artist-actions {
  opacity: 1;
}

.artist-actions button {
  border: 1px solid #fff;
  border-radius: 999px;
  background: rgba(17, 17, 17, 0.55);
  padding: 0 8px;
  color: #fff;
  font: inherit;
  font-size: 14px;
  font-weight: 600;
  line-height: 28px;
  white-space: nowrap;
  cursor: pointer;
}

.artist-actions button:hover {
  background: #fff;
  color: #111;
}

.ov-full {
  position: absolute;
  top: 8px;
  right: 8px;
  display: grid;
  width: 26px;
  height: 26px;
  place-items: center;
  overflow: hidden;
  border: 1px solid #fff;
  border-radius: 8px;
  background: rgba(17, 17, 17, 0.35);
  padding: 0;
  cursor: pointer;
}

.ov-full svg {
  width: 14px;
  height: 14px;
  fill: none;
  stroke: #fff;
  stroke-width: 1.8;
  stroke-linecap: round;
}

.ov-full:hover {
  background: #fff;
}

.ov-full:hover svg {
  stroke: #111;
}

.love.in-frame,
.ov-full.edge {
  z-index: 2;
}

.love.in-frame {
  position: absolute;
  top: 8px;
  right: 8px;
  display: grid;
  width: 26px;
  height: 26px;
  place-items: center;
  border: 1px solid #fff;
  border-radius: 8px;
  background: rgba(17, 17, 17, 0.35);
  color: #fff;
  font-size: 14px;
  line-height: 1;
  cursor: pointer;
}

.love.in-frame[aria-pressed='true'] {
  color: #ff5a74;
}

.folder {
  position: absolute;
  top: 40px;
  right: 8px;
  z-index: 2;
  display: grid;
  width: 26px;
  height: 26px;
  place-items: center;
  border: 1px solid #fff;
  border-radius: 8px;
  background: rgba(17, 17, 17, 0.35);
  padding: 0;
  cursor: pointer;
}

.folder svg {
  width: 16px;
  height: 16px;
  transform: translateX(1px);
}

.actions {
  position: absolute;
  right: 8px;
  bottom: 8px;
  left: 8px;
  display: none;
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
  flex: 1;
  min-width: 0;
}

.restricted-toggle {
  flex-shrink: 0;
  margin-top: 2px;
  padding: 2px 7px;
  border: 1px solid #c4b39a;
  border-radius: 999px;
  background: rgba(255, 253, 248, 0.85);
  color: #6b7280;
  font-family: inherit;
  font-size: 11px;
  font-weight: 700;
  line-height: 1.4;
  letter-spacing: 0.02em;
  cursor: pointer;
  transition: background 140ms ease, border-color 140ms ease, color 140ms ease, opacity 140ms ease;
}

.restricted-toggle:hover:not(:disabled) {
  border-color: #b91c1c;
  background: #fef2f2;
  color: #b91c1c;
}

.restricted-toggle.on {
  border-color: #991b1b;
  background: #b91c1c;
  color: #fff;
}

.restricted-toggle.on:hover:not(:disabled) {
  border-color: #7f1d1d;
  background: #991b1b;
  color: #fff;
}

.restricted-toggle:disabled {
  opacity: 0.55;
  cursor: wait;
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

.preview.compare {
  width: min(860px, calc(100vw - 32px));
}

.preview-compare {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.compare-pane {
  position: relative;
  border-radius: 10px;
  overflow: hidden;
  background: #efe6d6;
}

.compare-badge {
  position: absolute;
  top: 10px;
  left: 10px;
  z-index: 1;
  padding: 3px 10px;
  border-radius: 999px;
  background: rgba(17, 24, 39, 0.72);
  color: #fff8ee;
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.04em;
  pointer-events: none;
}

.compare-badge.is-after {
  background: rgba(124, 108, 246, 0.88);
}

.preview img {
  display: block;
  width: 100%;
  max-height: 70vh;
  object-fit: contain;
  object-position: top center;
  background: #efe6d6;
}

.preview figcaption {
  display: grid;
  gap: 4px;
  margin-top: 12px;
}

.preview figcaption span {
  color: #5b5347;
  font-size: 14px;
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
  width: 240px;
  box-sizing: border-box;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 6px;
  border: 1px solid #d6c4a8;
  border-radius: 12px;
  background: #fff8ee;
  padding: 10px;
  box-shadow: 0 10px 24px rgba(30, 36, 32, 0.12);
}

.folder-pop button {
  box-sizing: border-box;
  min-width: 0;
}

.folder-pop button span {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.folder-pop i {
  display: inline-block;
  flex-shrink: 0;
  width: 10px;
  height: 10px;
  border-radius: 99px;
}

.folder-pop em {
  flex-shrink: 0;
  font-style: normal;
}

.folder-pop form {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 6px;
  min-width: 0;
}

.folder-pop form button {
  width: auto;
  justify-content: center;
  padding: 6px 10px;
  white-space: nowrap;
}

.folder-pop input {
  box-sizing: border-box;
  width: 100%;
  min-width: 0;
  border: 1px solid #c4b39a;
  border-radius: 8px;
  background: #fffdf8;
  padding: 6px 8px;
  color: #111827;
  font: inherit;
}

.folder-pop .manage {
  justify-content: flex-start;
}

.pop-empty {
  margin: 0;
  color: #1f2937;
  font-size: 14px;
}

.category-modal {
  width: min(440px, calc(100vw - 32px));
  border: 1px solid #d6c4a8;
  border-radius: 16px;
  background: #fff8ee;
  padding: 16px;
  color: #111827;
}

.category-modal header,
.category-modal li {
  display: flex;
  align-items: center;
  gap: 8px;
}

.category-modal header {
  justify-content: space-between;
  margin-bottom: 12px;
}

.category-modal h2 {
  margin: 0;
  font-size: 16px;
  font-weight: 700;
}

.category-modal form {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 8px;
  margin-bottom: 12px;
}

.category-modal form input {
  grid-column: 1 / -1;
}

.category-modal header button,
.category-modal .add,
.category-modal li > button {
  width: auto;
  justify-content: center;
  border-radius: 999px;
  padding: 6px 12px;
}

.category-modal input {
  min-width: 0;
  flex: 1;
  border: 1px solid #c4b39a;
  border-radius: 8px;
  background: #fffdf8;
  padding: 6px 8px;
  color: #111827;
  font: inherit;
}

.category-modal ul {
  margin: 0;
  padding: 0;
  list-style: none;
}

.category-modal li {
  margin-top: 8px;
}

.swatches {
  display: flex;
  gap: 6px;
}

.swatches button {
  width: 16px;
  height: 16px;
  border: 0;
  border-radius: 999px;
  padding: 0;
}

.swatches button.on {
  outline: 2px solid #c4921f;
  outline-offset: 2px;
}

@media (max-width: 840px) {
  .library-facet .facet-body {
    max-height: 220px;
    overflow: auto;
  }
}

@media (max-width: 767px) {
  .catalog,
  .catalog.rail-closed {
    grid-template-columns: minmax(0, 1fr);
    gap: 0;
  }

  .rail,
  .catalog.rail-closed .rail {
    position: fixed;
    top: 0;
    left: 0;
    z-index: 12;
    width: min(320px, 86vw);
    height: 100svh;
    padding: 16px 12px 24px;
    overflow: auto;
    background: var(--paper-cream, #f6efe3);
    box-shadow: 8px 0 24px rgba(17, 17, 17, 0.14);
    opacity: 1;
    pointer-events: auto;
    transform: translateX(-105%);
    transition: transform 220ms ease;
  }

  .catalog:not(.rail-closed) .rail {
    transform: translateX(0);
  }

  .facet-head.toggle,
  .facet-option,
  .tools button,
  .page-tools button,
  .manage-link {
    min-height: 44px;
  }

  .facet-option {
    align-items: center;
  }

  .pager-row {
    justify-content: center;
  }
}

@media (hover: none), (max-width: 760px) {
  .artist-actions,
  .ov-full.edge {
    opacity: 1;
  }
}
</style>
