<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import type { ExternalLink } from '@/auth/types'
import {
  createCollection,
  deleteCollection,
  listCollections,
  updateCollection,
  type ArtworkCollection,
  type SaveCollectionInput,
} from '@/api/collectionApi'
import {
  batchArtworks,
  deleteArtwork,
  galleryKey,
  listGallery,
  listPendingReviewArtworks,
  listRejectedReviewArtworks,
  reviewArtwork,
  toggleGalleryFavorite,
  updateArtworkMetadata,
  uploadArtwork,
  type GalleryItem,
} from '@/api/galleryApi'
import AvatarCropModal from '@/components/auth/AvatarCropModal.vue'
import CollectionEditorModal from '@/components/profile/CollectionEditorModal.vue'
import ArtworkUploadModal, { type UploadArtworkEntry } from '@/components/safebooru/ArtworkUploadModal.vue'
import ManualPromptModal, {
  type ManualPromptUpdate,
  type MissingPromptEntry,
} from '@/components/safebooru/ManualPromptModal.vue'
import { useAuth } from '@/composables/useAuth'
import { resolveThumbnailUrl } from '@/lib/resolveThumbnailUrl'

type MainTab = 'WORKS' | 'COLLECTIONS' | 'FAVORITES' | 'PENDING' | 'REJECTED'
type VisibilityFilter = 'ALL' | 'PUBLIC' | 'PRIVATE' | 'REJECTED'
type SortOrder = 'NEWEST' | 'OLDEST'

const VISIBILITY_OPTIONS: { value: VisibilityFilter; label: string }[] = [
  { value: 'ALL', label: '全部' },
  { value: 'PUBLIC', label: '已公開' },
  { value: 'PRIVATE', label: '私密保存' },
  { value: 'REJECTED', label: '未通過' },
]

const SORT_OPTIONS: { value: SortOrder; label: string }[] = [
  { value: 'NEWEST', label: '最新的' },
  { value: 'OLDEST', label: '最早的' },
]

const PAGE_SIZE = 50
const WALL_ORDER_KEY = 'genart.profile.wallOrder'

const router = useRouter()
const { user, isLoggedIn, isAdmin, token, openLogin, updateProfile, uploadAvatar } = useAuth()

const artworks = ref<GalleryItem[]>([])
const collections = ref<ArtworkCollection[]>([])
const pendingItems = ref<GalleryItem[]>([])
const rejectedItems = ref<GalleryItem[]>([])
const activeTab = ref<MainTab>('WORKS')
const isLoadingCollections = ref(false)
const collectionEditorOpen = ref(false)
const editingCollection = ref<ArtworkCollection | null>(null)
const isSavingCollection = ref(false)
const confirmDeleteCollectionId = ref<number | null>(null)
const visibilityFilter = ref<VisibilityFilter>('ALL')
const sortOrder = ref<SortOrder>('NEWEST')
const openMenu = ref<'visibility' | 'sort' | null>(null)
const filterBarRef = ref<HTMLElement | null>(null)
const keyword = ref('')

const visibilityLabel = computed(
  () => VISIBILITY_OPTIONS.find((opt) => opt.value === visibilityFilter.value)?.label ?? '全部',
)
const sortLabel = computed(
  () => SORT_OPTIONS.find((opt) => opt.value === sortOrder.value)?.label ?? '最新的',
)

function toggleFilterMenu(which: 'visibility' | 'sort') {
  openMenu.value = openMenu.value === which ? null : which
}

function chooseVisibility(value: VisibilityFilter) {
  visibilityFilter.value = value
  openMenu.value = null
}

function chooseSort(value: SortOrder) {
  sortOrder.value = value
  openMenu.value = null
}

function onDocumentClick(event: MouseEvent) {
  if (openMenu.value && !filterBarRef.value?.contains(event.target as Node)) {
    openMenu.value = null
  }
}

function onDocumentKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && openMenu.value) {
    openMenu.value = null
  }
}

document.addEventListener('click', onDocumentClick)
document.addEventListener('keydown', onDocumentKeydown)

const uploadOpen = ref(false)
const manualPromptOpen = ref(false)
const missingPromptItems = ref<MissingPromptEntry[]>([])
const isSavingManualPrompts = ref(false)
const avatarCropOpen = ref(false)
const avatarFailed = ref(false)
const isUploadingAvatar = ref(false)
const viewportWidth = ref(typeof window !== 'undefined' ? window.innerWidth : 1280)

function onWindowResize() {
  viewportWidth.value = window.innerWidth
}
window.addEventListener('resize', onWindowResize)

const columnCount = computed(() => {
  if (viewportWidth.value <= 480) return 1
  if (viewportWidth.value <= 780) return 2
  if (viewportWidth.value <= 1120) return 3
  return 4
})

const editProfileOpen = ref(false)
const nameDraft = ref('')
const bioDraft = ref('')
const linksDraft = ref<ExternalLink[]>([])
const isSavingProfile = ref(false)
const bioExpanded = ref(false)

const manageMode = ref(false)
const selectedIds = ref<number[]>([])
const isBatchWorking = ref(false)
const confirmBatchDeleteWorks = ref(false)

const isLoadingRejected = ref(false)
const selectedRejectedIds = ref<number[]>([])
const confirmDeleteRejectedId = ref<number | null>(null)
const deletingRejectedId = ref<number | null>(null)
const confirmBatchDeleteRejected = ref(false)
const isDeletingRejectedBatch = ref(false)

const page = ref(1)
const totalPages = ref(1)
const totalElements = ref(0)
const isLoading = ref(false)
let keywordTimer: number | undefined
const isLoadingPending = ref(false)
const reviewingId = ref<number | null>(null)
const uploadStatus = ref('')
const errorMessage = ref('')
const toastMessage = ref('')
let toastTimer = 0
let requestSerial = 0

const avatarSrc = computed(() => (avatarFailed.value ? '' : resolveThumbnailUrl(user.value?.avatarUrl)))
const publicCount = computed(() => artworks.value.filter((item) => item.isPublic).length)
const favoriteCount = computed(() => artworks.value.filter((item) => item.isFavorite).length)
const paginationPages = computed<Array<number | 'ellipsis'>>(() => {
  const total = totalPages.value
  const current = page.value
  if (total <= 7) {
    return Array.from({ length: total }, (_, idx) => idx + 1)
  }
  const items: Array<number | 'ellipsis'> = [1]
  const start = Math.max(2, current - 1)
  const end = Math.min(total - 1, current + 1)
  if (start > 2) {
    items.push('ellipsis')
  }
  for (let p = start; p <= end; p += 1) {
    items.push(p)
  }
  if (end < total - 1) {
    items.push('ellipsis')
  }
  items.push(total)
  return items
})
const bioIsLong = computed(() => {
  const text = user.value?.bio || ''
  return text.length > 150 || text.split('\n').length > 3
})

const filteredArtworks = computed(() => {
  const needle = keyword.value.trim().toLowerCase()
  return artworks.value.filter((item) => {
    if (activeTab.value === 'FAVORITES' && !item.isFavorite) {
      return false
    }
    if (visibilityFilter.value === 'PUBLIC' && !item.isPublic) {
      return false
    }
    if (visibilityFilter.value === 'PRIVATE' && item.isPublic) {
      return false
    }
    if (visibilityFilter.value === 'REJECTED' && item.reviewStatus !== 'REJECTED') {
      return false
    }
    if (!needle) {
      return true
    }
    const haystack = [
      item.title,
      ...(item.tags ?? []),
      item.positivePrompt,
      item.sourceTool,
      item.fileName,
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase()
    return haystack.includes(needle)
  })
})

const masonryColumns = computed(() => {
  const cols: GalleryItem[][] = Array.from({ length: columnCount.value }, () => [])
  filteredArtworks.value.forEach((item, index) => {
    const bucket = cols[index % columnCount.value]
    if (bucket) {
      bucket.push(item)
    }
  })
  return cols
})

function showToast(message: string) {
  toastMessage.value = message
  window.clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => {
    toastMessage.value = ''
  }, 2200)
}

function displayTitle(item: GalleryItem): string {
  if (item.title && item.title.trim()) {
    return item.title.trim()
  }
  if (item.fileName) {
    return item.fileName.replace(/\.png$/i, '')
  }
  return `作品 #${item.id}`
}

function formatDate(value: string): string {
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) {
    return ''
  }
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  return `${y}年${m}月${day}日 ${hh}:${mm}`
}

function normalizeUrl(raw: string): string {
  const trimmed = raw.trim()
  if (!trimmed) {
    return ''
  }
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`
}

function linkHost(raw: string): string {
  try {
    return new URL(normalizeUrl(raw)).hostname.replace(/^www\./, '')
  } catch {
    return raw
  }
}

async function fetchArtworks(targetPage = 1) {
  if (!token.value) {
    artworks.value = []
    totalElements.value = 0
    totalPages.value = 1
    page.value = 1
    return
  }
  const serial = ++requestSerial
  isLoading.value = true
  errorMessage.value = ''
  try {
    const result = await listGallery(token.value, {
      page: targetPage,
      size: PAGE_SIZE,
      keyword: keyword.value.trim(),
      favoriteOnly: activeTab.value === 'FAVORITES',
      sort: sortOrder.value === 'OLDEST' ? 'createdAt,asc' : 'createdAt,desc',
      sourceFilter: 'MY_AIGC',
    })
    if (serial !== requestSerial) {
      return
    }
    page.value = result.currentPage
    totalPages.value = Math.max(1, result.totalPages)
    totalElements.value = result.totalElements
    artworks.value = result.content
  } catch (error) {
    if (serial === requestSerial) {
      errorMessage.value = error instanceof Error ? error.message : '無法載入個人作品'
    }
  } finally {
    if (serial === requestSerial) {
      isLoading.value = false
    }
  }
}

async function fetchCollections() {
  if (!token.value) {
    collections.value = []
    return
  }
  isLoadingCollections.value = true
  try {
    collections.value = await listCollections(token.value)
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '無法載入作品集'
  } finally {
    isLoadingCollections.value = false
  }
}

function openCreateCollection() {
  editingCollection.value = null
  collectionEditorOpen.value = true
}

function openEditCollection(col: ArtworkCollection) {
  editingCollection.value = col
  collectionEditorOpen.value = true
}

async function onSaveCollection(payload: SaveCollectionInput, editingId: number | null) {
  if (!token.value || isSavingCollection.value) {
    return
  }
  isSavingCollection.value = true
  errorMessage.value = ''
  try {
    if (editingId) {
      const updated = await updateCollection(token.value, editingId, payload)
      collections.value = collections.value.map((c) => (c.id === updated.id ? updated : c))
      showToast('作品集已更新')
    } else {
      const created = await createCollection(token.value, payload)
      collections.value = [created, ...collections.value]
      showToast('已建立新作品集')
    }
    collectionEditorOpen.value = false
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '儲存作品集失敗'
  } finally {
    isSavingCollection.value = false
  }
}

async function onDeleteCollection(id: number) {
  if (!token.value) {
    return
  }
  try {
    await deleteCollection(token.value, id)
    collections.value = collections.value.filter((c) => c.id !== id)
    confirmDeleteCollectionId.value = null
    showToast('已刪除作品集')
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '刪除作品集失敗'
  }
}

async function fetchPending() {
  if (!token.value || !isAdmin.value) {
    pendingItems.value = []
    return
  }
  isLoadingPending.value = true
  try {
    pendingItems.value = await listPendingReviewArtworks(token.value)
  } catch {
    // non-fatal
  } finally {
    isLoadingPending.value = false
  }
}

async function fetchRejected() {
  if (!token.value || !isAdmin.value) {
    rejectedItems.value = []
    return
  }
  isLoadingRejected.value = true
  try {
    rejectedItems.value = await listRejectedReviewArtworks(token.value)
    const validIds = new Set(rejectedItems.value.map((item) => item.id))
    selectedRejectedIds.value = selectedRejectedIds.value.filter((id) => validIds.has(id))
  } catch {
    // non-fatal
  } finally {
    isLoadingRejected.value = false
  }
}

const allRejectedSelected = computed(
  () => rejectedItems.value.length > 0 && selectedRejectedIds.value.length === rejectedItems.value.length,
)

function toggleSelectRejected(id: number) {
  confirmBatchDeleteRejected.value = false
  if (selectedRejectedIds.value.includes(id)) {
    selectedRejectedIds.value = selectedRejectedIds.value.filter((entry) => entry !== id)
  } else {
    selectedRejectedIds.value = [...selectedRejectedIds.value, id]
  }
}

function toggleSelectAllRejected() {
  confirmBatchDeleteRejected.value = false
  if (allRejectedSelected.value) {
    selectedRejectedIds.value = []
  } else {
    selectedRejectedIds.value = rejectedItems.value.map((item) => item.id)
  }
}

async function onDeleteSingleRejected(item: GalleryItem) {
  if (!token.value || deletingRejectedId.value !== null) {
    return
  }
  deletingRejectedId.value = item.id
  errorMessage.value = ''
  try {
    await deleteArtwork(token.value, item.id)
    rejectedItems.value = rejectedItems.value.filter((entry) => entry.id !== item.id)
    selectedRejectedIds.value = selectedRejectedIds.value.filter((id) => id !== item.id)
    const existedInWall = artworks.value.some((entry) => entry.id === item.id)
    if (existedInWall) {
      artworks.value = artworks.value.filter((entry) => entry.id !== item.id)
      totalElements.value = Math.max(0, totalElements.value - 1)
    }
    confirmDeleteRejectedId.value = null
    showToast(`已徹底刪除「${displayTitle(item)}」`)
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '刪除作品失敗'
  } finally {
    deletingRejectedId.value = null
  }
}

async function onBatchDeleteRejected() {
  if (!token.value || selectedRejectedIds.value.length === 0 || isDeletingRejectedBatch.value) {
    return
  }
  isDeletingRejectedBatch.value = true
  errorMessage.value = ''
  const idsToDelete = [...selectedRejectedIds.value]
  try {
    const count = await batchArtworks(token.value, idsToDelete, 'DELETE')
    const deletedSet = new Set(idsToDelete)
    rejectedItems.value = rejectedItems.value.filter((entry) => !deletedSet.has(entry.id))
    selectedRejectedIds.value = []
    confirmBatchDeleteRejected.value = false
    confirmDeleteRejectedId.value = null
    showToast(`已徹底刪除 ${count} 件未通過作品`)
    await fetchArtworks(1)
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '批次刪除失敗'
  } finally {
    isDeletingRejectedBatch.value = false
  }
}

async function goToPage(target: number) {
  const clamped = Math.max(1, Math.min(totalPages.value, target))
  if (clamped === page.value || isLoading.value) {
    return
  }
  selectedIds.value = []
  confirmBatchDeleteWorks.value = false
  await fetchArtworks(clamped)
  filterBarRef.value?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

watch([sortOrder, activeTab], ([nextSort, nextTab], [prevSort, prevTab]) => {
  if (!token.value) {
    return
  }
  if (nextSort !== prevSort || ((nextTab === 'WORKS' || nextTab === 'FAVORITES') && nextTab !== prevTab)) {
    selectedIds.value = []
    void fetchArtworks(1)
  }
})

watch(keyword, () => {
  if (!token.value) {
    return
  }
  if (activeTab.value !== 'WORKS' && activeTab.value !== 'FAVORITES') {
    return
  }
  window.clearTimeout(keywordTimer)
  keywordTimer = window.setTimeout(() => {
    selectedIds.value = []
    void fetchArtworks(1)
  }, 260)
})

function openArtwork(item: GalleryItem) {
  if (manageMode.value && activeTab.value !== 'PENDING' && activeTab.value !== 'REJECTED') {
    toggleSelect(item.id)
    return
  }
  const sourceList =
    activeTab.value === 'PENDING'
      ? pendingItems.value
      : activeTab.value === 'REJECTED'
        ? rejectedItems.value
        : filteredArtworks.value
  const order = sourceList.map((entry) => entry.id)
  sessionStorage.setItem(WALL_ORDER_KEY, JSON.stringify(order))
  void router.push(`/artwork/${item.id}`)
}

function toggleSelect(id: number) {
  confirmBatchDeleteWorks.value = false
  if (selectedIds.value.includes(id)) {
    selectedIds.value = selectedIds.value.filter((entry) => entry !== id)
  } else {
    selectedIds.value = [...selectedIds.value, id]
  }
}

function selectAllVisibleWorks() {
  confirmBatchDeleteWorks.value = false
  selectedIds.value = filteredArtworks.value.map((item) => item.id)
}

function toggleManageMode() {
  manageMode.value = !manageMode.value
  selectedIds.value = []
  confirmBatchDeleteWorks.value = false
}

async function runBatch(action: 'DELETE' | 'SET_PUBLIC' | 'SET_PRIVATE') {
  if (!token.value || selectedIds.value.length === 0 || isBatchWorking.value) {
    return
  }
  isBatchWorking.value = true
  errorMessage.value = ''
  const idsSnapshot = [...selectedIds.value]
  try {
    const count = await batchArtworks(token.value, idsSnapshot, action)
    const label =
      action === 'DELETE'
        ? `已徹底刪除 ${count} 件作品`
        : action === 'SET_PUBLIC'
          ? `已將 ${count} 件作品設為公開`
          : `已將 ${count} 件作品設為私密`
    showToast(label)
    if (action === 'DELETE') {
      const deletedSet = new Set(idsSnapshot)
      rejectedItems.value = rejectedItems.value.filter((entry) => !deletedSet.has(entry.id))
      selectedRejectedIds.value = selectedRejectedIds.value.filter((id) => !deletedSet.has(id))
    }
    selectedIds.value = []
    confirmBatchDeleteWorks.value = false
    manageMode.value = false
    await fetchArtworks(1)
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '批次操作失敗'
  } finally {
    isBatchWorking.value = false
  }
}

async function onReview(item: GalleryItem, status: 'APPROVED' | 'REJECTED') {
  if (!token.value || reviewingId.value !== null) {
    return
  }
  reviewingId.value = item.id
  errorMessage.value = ''
  try {
    const updated = await reviewArtwork(token.value, item.id, status)
    pendingItems.value = pendingItems.value.filter((entry) => entry.id !== item.id)
    if (status === 'REJECTED') {
      rejectedItems.value = [updated, ...rejectedItems.value.filter((entry) => entry.id !== updated.id)]
    }
    showToast(status === 'APPROVED' ? '已核准該作品' : '已退回該作品')
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '審核更新失敗'
  } finally {
    reviewingId.value = null
  }
}

async function onUpload(items: UploadArtworkEntry[]) {
  if (!token.value || items.length === 0) {
    return
  }
  uploadOpen.value = false
  errorMessage.value = ''
  let uploaded = 0
  const missingPrompts: MissingPromptEntry[] = []
  for (let index = 0; index < items.length; index += 1) {
    const entry = items[index]
    if (!entry) {
      continue
    }
    uploadStatus.value = entry.isPng
      ? `正在上傳並解析第 ${index + 1} / ${items.length} 張：${entry.title || entry.file.name}`
      : `正在上傳第 ${index + 1} / ${items.length} 張：${entry.title || entry.file.name}`
    try {
      const savedList = await uploadArtwork(token.value, entry.file, {
        title: entry.title,
        sourceTool: entry.isPng ? undefined : entry.sourceTool,
        positivePrompt: entry.isPng ? undefined : entry.positivePrompt,
        negativePrompt: entry.isPng ? undefined : entry.negativePrompt,
      })
      const saved = savedList[0]
      if (entry.isPng && saved && !saved.positivePrompt?.trim() && !saved.negativePrompt?.trim()) {
        missingPrompts.push({
          id: saved.id,
          title: entry.title || saved.title || saved.fileName || '未命名作品',
          thumbnailUrl: saved.thumbnailUrl || saved.originalFileUrl,
        })
      }
      uploaded += 1
    } catch (error) {
      errorMessage.value = error instanceof Error ? error.message : `上傳 ${entry.file.name} 失敗`
    }
  }
  uploadStatus.value = ''
  if (uploaded > 0) {
    showToast(
      isAdmin.value
        ? `已新增 ${uploaded} 件作品`
        : `已上傳 ${uploaded} 件作品，待管理員審核確認`,
    )
    await fetchArtworks(1)
  }
  if (missingPrompts.length > 0) {
    missingPromptItems.value = missingPrompts
    manualPromptOpen.value = true
  }
}

async function onSaveManualPrompts(updates: ManualPromptUpdate[]) {
  if (!token.value || updates.length === 0) {
    manualPromptOpen.value = false
    missingPromptItems.value = []
    return
  }
  isSavingManualPrompts.value = true
  errorMessage.value = ''
  let savedCount = 0
  try {
    for (const entry of updates) {
      const updated = await updateArtworkMetadata(token.value, entry.id, {
        positivePrompt: entry.positivePrompt,
        negativePrompt: entry.negativePrompt,
      })
      const key = galleryKey(updated)
      artworks.value = artworks.value.map((item) => (galleryKey(item) === key ? updated : item))
      savedCount += 1
    }
    manualPromptOpen.value = false
    missingPromptItems.value = []
    if (savedCount > 0) {
      showToast(`已補填 ${savedCount} 件作品的提示詞`)
    }
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '儲存提示詞失敗'
  } finally {
    isSavingManualPrompts.value = false
  }
}

function onSkipManualPrompts() {
  manualPromptOpen.value = false
  missingPromptItems.value = []
}

async function onToggleFavorite(item: GalleryItem) {
  if (!token.value) {
    return
  }
  try {
    const updated = await toggleGalleryFavorite(token.value, item)
    const key = galleryKey(updated)
    artworks.value = artworks.value.map((entry) => (galleryKey(entry) === key ? updated : entry))
    showToast(updated.isFavorite ? '已加入收藏' : '已取消收藏')
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '收藏更新失敗'
  }
}

async function onAvatarCropped(file: File) {
  isUploadingAvatar.value = true
  errorMessage.value = ''
  try {
    await uploadAvatar(file)
    avatarFailed.value = false
    avatarCropOpen.value = false
    showToast('頭貼已更新')
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '頭貼上傳失敗'
  } finally {
    isUploadingAvatar.value = false
  }
}

function openEditProfile() {
  if (!user.value) {
    return
  }
  nameDraft.value = user.value.name
  bioDraft.value = user.value.bio || ''
  linksDraft.value = user.value.externalLinks.map((link) => ({ ...link }))
  editProfileOpen.value = true
  errorMessage.value = ''
}

function addLinkRow() {
  linksDraft.value = [...linksDraft.value, { label: '', url: '' }]
}

function removeLinkRow(index: number) {
  linksDraft.value = linksDraft.value.filter((_, idx) => idx !== index)
}

async function onSaveProfile() {
  if (isSavingProfile.value) {
    return
  }
  const nextName = nameDraft.value.trim()
  if (nextName.length < 2 || nextName.length > 30) {
    errorMessage.value = '用戶名長度需介於 2 到 30 字'
    return
  }
  isSavingProfile.value = true
  errorMessage.value = ''
  try {
    if (isAdmin.value) {
      await updateProfile({
        username: nextName,
        bio: bioDraft.value,
        externalLinks: linksDraft.value,
      })
    } else {
      await updateProfile({ username: nextName })
    }
    editProfileOpen.value = false
    showToast('個人資料已更新')
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '更新個人資料失敗'
  } finally {
    isSavingProfile.value = false
  }
}

watch(
  () => user.value?.avatarUrl,
  () => {
    avatarFailed.value = false
  },
)

watch(
  () => [token.value, isAdmin.value] as const,
  () => {
    void fetchArtworks(1)
    void fetchCollections()
    if (isAdmin.value) {
      void fetchPending()
      void fetchRejected()
    } else {
      pendingItems.value = []
      rejectedItems.value = []
      selectedRejectedIds.value = []
      if (activeTab.value === 'PENDING' || activeTab.value === 'REJECTED') {
        activeTab.value = 'WORKS'
      }
    }
  },
  { immediate: true },
)

onUnmounted(() => {
  window.removeEventListener('resize', onWindowResize)
  document.removeEventListener('click', onDocumentClick)
  document.removeEventListener('keydown', onDocumentKeydown)
  window.clearTimeout(toastTimer)
})
</script>

<template>
  <div class="gallery-surface">
    <section class="profile-container">
      <div v-if="!isLoggedIn" class="guest-card">
        <p class="kicker">Personal Gallery</p>
        <h1 class="font-display">個人主頁</h1>
        <p>登入後即可建立你的個人作品牆、管理收藏並上傳創作。</p>
        <button class="ink-btn" type="button" @click="openLogin">登入開啟個人主頁</button>
      </div>

      <template v-else-if="user">
        <header class="creator-header">
          <div class="creator-top">
            <button
              class="avatar-button"
              :class="{ admin: isAdmin }"
              type="button"
              :disabled="isUploadingAvatar"
              aria-label="上傳或更換頭貼"
              @click="avatarCropOpen = true"
            >
              <img
                v-if="avatarSrc"
                :src="avatarSrc"
                :alt="`${user.name} 的頭貼`"
                @error="avatarFailed = true"
              >
              <span v-else class="avatar-fallback font-display">{{ user.initials }}</span>
              <span class="avatar-hover-hint">{{ isUploadingAvatar ? '上傳中…' : '更換頭貼' }}</span>
            </button>

            <div class="creator-identity">
              <div class="name-line">
                <h1 class="creator-name font-display">{{ user.name }}</h1>
                <span v-if="isAdmin" class="creator-badge" title="站長／管理員">★ 創作者</span>
              </div>
              <div class="identity-actions">
                <button class="outline-btn" type="button" @click="openEditProfile">
                  編輯個人資料
                </button>
                <button class="ink-btn" type="button" @click="uploadOpen = true">
                  + 上傳作品
                </button>
                <RouterLink v-if="isAdmin" class="gold-btn" to="/admin/pixai">
                  + PixAI 生圖
                </RouterLink>
              </div>
            </div>
          </div>

          <div v-if="isAdmin" class="creator-bio-section">
            <div class="bio-row">
              <p
                v-if="user.bio"
                class="bio-text"
                :class="{ collapsed: bioIsLong && !bioExpanded }"
              >
                {{ user.bio }}
              </p>
              <p v-else class="bio-placeholder">尚未填寫創作者簡介，點右側「編輯個人資料」補充你的創作歷程。</p>
              <button
                class="icon-edit-btn"
                type="button"
                aria-label="編輯簡介"
                title="編輯簡介與外部連結"
                @click="openEditProfile"
              >
                ✎
              </button>
            </div>
            <button
              v-if="bioIsLong"
              class="text-toggle"
              type="button"
              @click="bioExpanded = !bioExpanded"
            >
              {{ bioExpanded ? '▴ 收合簡介' : '▾ 展示更多' }}
            </button>

            <div v-if="user.externalLinks.length > 0" class="links-strip">
              <a
                v-for="(link, idx) in user.externalLinks"
                :key="`${link.url}-${idx}`"
                class="ext-link"
                :href="normalizeUrl(link.url)"
                target="_blank"
                rel="noopener noreferrer"
              >
                <span class="link-dot" aria-hidden="true">↗</span>
                <span>{{ link.label || linkHost(link.url) }}</span>
              </a>
            </div>
          </div>

          <p v-else class="user-sub-note">
            {{ user.email || '個人作品空間' }} · 上傳的新作品經管理員審核通過後即可公開展示
          </p>

          <dl class="stats-line">
            <div>
              <dd>{{ totalElements }}</dd>
              <dt>作品</dt>
            </div>
            <div>
              <dd>{{ publicCount }}</dd>
              <dt>公開</dt>
            </div>
            <div>
              <dd>{{ favoriteCount }}</dd>
              <dt>已收藏</dt>
            </div>
            <div v-if="isAdmin && pendingItems.length > 0" class="stat-pending">
              <dd>{{ pendingItems.length }}</dd>
              <dt>待審核</dt>
            </div>
            <div v-if="isAdmin && rejectedItems.length > 0" class="stat-rejected">
              <dd>{{ rejectedItems.length }}</dd>
              <dt>未通過</dt>
            </div>
          </dl>
        </header>

        <nav class="profile-tabs" role="tablist" aria-label="個人主頁分頁">
          <button
            class="tab-item"
            :class="{ active: activeTab === 'WORKS' }"
            type="button"
            role="tab"
            :aria-selected="activeTab === 'WORKS'"
            @click="activeTab = 'WORKS'"
          >
            作品
          </button>
          <button
            class="tab-item"
            :class="{ active: activeTab === 'COLLECTIONS' }"
            type="button"
            role="tab"
            :aria-selected="activeTab === 'COLLECTIONS'"
            @click="activeTab = 'COLLECTIONS'; fetchCollections()"
          >
            作品集
            <span v-if="collections.length > 0" class="tab-badge">{{ collections.length }}</span>
          </button>
          <button
            class="tab-item"
            :class="{ active: activeTab === 'FAVORITES' }"
            type="button"
            role="tab"
            :aria-selected="activeTab === 'FAVORITES'"
            @click="activeTab = 'FAVORITES'"
          >
            收藏夾
          </button>
          <button
            v-if="isAdmin"
            class="tab-item"
            :class="{ active: activeTab === 'PENDING' }"
            type="button"
            role="tab"
            :aria-selected="activeTab === 'PENDING'"
            @click="activeTab = 'PENDING'; fetchPending()"
          >
            待審核
            <span v-if="pendingItems.length > 0" class="pending-pill">{{ pendingItems.length }}</span>
          </button>
          <button
            v-if="isAdmin"
            class="tab-item"
            :class="{ active: activeTab === 'REJECTED' }"
            type="button"
            role="tab"
            :aria-selected="activeTab === 'REJECTED'"
            @click="activeTab = 'REJECTED'; fetchRejected()"
          >
            未通過
            <span v-if="rejectedItems.length > 0" class="rejected-pill">{{ rejectedItems.length }}</span>
          </button>
        </nav>

        <div v-if="activeTab === 'WORKS' || activeTab === 'FAVORITES'" ref="filterBarRef" class="filter-bar">
          <div class="filter-controls">
            <label class="search-pill">
              <span aria-hidden="true">⌕</span>
              <input
                v-model="keyword"
                type="search"
                placeholder="搜尋標題、#標籤或提示詞…"
                aria-label="搜尋作品"
              >
            </label>

            <div class="custom-select" :class="{ open: openMenu === 'visibility' }">
              <button
                class="select-trigger"
                type="button"
                aria-haspopup="listbox"
                :aria-expanded="openMenu === 'visibility'"
                @click="toggleFilterMenu('visibility')"
              >
                <span class="select-label">公開範圍</span>
                <span class="select-value">{{ visibilityLabel }}</span>
                <svg class="select-chevron" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
                  <path d="M4 6.2 8 10.2 12 6.2" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
                </svg>
              </button>
              <Transition name="dropdown-pop">
                <div v-if="openMenu === 'visibility'" class="select-popover" role="listbox" aria-label="公開範圍">
                  <button
                    v-for="opt in VISIBILITY_OPTIONS"
                    :key="opt.value"
                    class="select-option"
                    :class="{ active: visibilityFilter === opt.value }"
                    type="button"
                    role="option"
                    :aria-selected="visibilityFilter === opt.value"
                    @click="chooseVisibility(opt.value)"
                  >
                    <span>{{ opt.label }}</span>
                    <span v-if="visibilityFilter === opt.value" class="option-check" aria-hidden="true">✓</span>
                  </button>
                </div>
              </Transition>
            </div>

            <div class="custom-select" :class="{ open: openMenu === 'sort' }">
              <button
                class="select-trigger"
                type="button"
                aria-haspopup="listbox"
                :aria-expanded="openMenu === 'sort'"
                @click="toggleFilterMenu('sort')"
              >
                <span class="select-label">排序</span>
                <span class="select-value">{{ sortLabel }}</span>
                <svg class="select-chevron" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
                  <path d="M4 6.2 8 10.2 12 6.2" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
                </svg>
              </button>
              <Transition name="dropdown-pop">
                <div v-if="openMenu === 'sort'" class="select-popover" role="listbox" aria-label="排序方式">
                  <button
                    v-for="opt in SORT_OPTIONS"
                    :key="opt.value"
                    class="select-option"
                    :class="{ active: sortOrder === opt.value }"
                    type="button"
                    role="option"
                    :aria-selected="sortOrder === opt.value"
                    @click="chooseSort(opt.value)"
                  >
                    <span>{{ opt.label }}</span>
                    <span v-if="sortOrder === opt.value" class="option-check" aria-hidden="true">✓</span>
                  </button>
                </div>
              </Transition>
            </div>
          </div>

          <button
            v-if="isAdmin"
            class="outline-btn manage-btn"
            :class="{ active: manageMode }"
            type="button"
            @click="toggleManageMode"
          >
            {{ manageMode ? '完成管理' : '✎ 管理' }}
          </button>
        </div>

        <p v-if="uploadStatus" class="notice-bar" role="status">{{ uploadStatus }}</p>
        <p v-if="errorMessage" class="error-bar" role="alert">{{ errorMessage }}</p>

        <!-- Collections (Magazine / Book Drafts) Tab -->
        <template v-if="activeTab === 'COLLECTIONS'">
          <div class="collections-bar">
            <p class="collections-hint">
              集合多張作品製作成雜誌／畫冊，未來可對應上架至外部圖書館書架。
            </p>
            <button class="ink-btn" type="button" @click="openCreateCollection">
              + 建立作品集
            </button>
          </div>

          <div v-if="isLoadingCollections" class="empty-box">正在載入作品集…</div>
          <div v-else-if="collections.length === 0" class="empty-box">
            <p>還沒有建立任何作品集。把相關作品集結成第一本專屬雜誌吧。</p>
            <button class="ink-btn" type="button" @click="openCreateCollection">
              + 建立第一本作品集
            </button>
          </div>
          <div v-else class="magazine-grid">
            <article v-for="col in collections" :key="col.id" class="magazine-card">
              <div class="magazine-cover" @click="openEditCollection(col)">
                <span class="book-spine" :style="{ background: col.spineColor || '#2d5a43' }" aria-hidden="true"></span>
                <img
                  v-if="col.coverThumbnailUrl"
                  :src="resolveThumbnailUrl(col.coverThumbnailUrl)"
                  :alt="col.title"
                  loading="lazy"
                >
                <div v-else class="cover-placeholder" :style="{ background: col.spineColor || '#2d5a43' }">
                  <span class="font-display">{{ col.title }}</span>
                </div>
                <span v-if="col.volumeLabel" class="vol-pill">{{ col.volumeLabel }}</span>
                <span class="page-pill">共 {{ col.artworkCount }} 頁</span>
              </div>

              <div class="magazine-body">
                <div class="magazine-head">
                  <h3 class="magazine-title font-display" :title="col.title">{{ col.title }}</h3>
                  <span class="vis-tag" :class="col.isPublic ? 'pub' : 'priv'">
                    {{ col.isPublic ? '公開' : '私密' }}
                  </span>
                </div>
                <p v-if="col.description" class="magazine-desc">{{ col.description }}</p>
                <div class="magazine-actions">
                  <button class="outline-btn small" type="button" @click="openEditCollection(col)">
                    編輯內容
                  </button>
                  <button
                    v-if="confirmDeleteCollectionId !== col.id"
                    class="danger-outline-btn small"
                    type="button"
                    @click="confirmDeleteCollectionId = col.id"
                  >
                    刪除
                  </button>
                  <button
                    v-else
                    class="danger-outline-btn small"
                    type="button"
                    @click="onDeleteCollection(col.id)"
                  >
                    確認刪除？
                  </button>
                </div>
              </div>
            </article>
          </div>
        </template>

        <!-- Admin Pending Review Tab -->
        <template v-else-if="activeTab === 'PENDING' && isAdmin">
          <div v-if="isLoadingPending" class="empty-box">正在載入待審核作品…</div>
          <div v-else-if="pendingItems.length === 0" class="empty-box">
            目前沒有等待審核的用戶作品。
          </div>
          <div v-else class="pending-grid">
            <article v-for="item in pendingItems" :key="galleryKey(item)" class="pending-card">
              <button class="pending-thumb" type="button" @click="openArtwork(item)">
                <img
                  :src="resolveThumbnailUrl(item.thumbnailUrl || item.originalFileUrl)"
                  :alt="displayTitle(item)"
                  loading="lazy"
                >
              </button>
              <div class="pending-body">
                <h3>{{ displayTitle(item) }}</h3>
                <p class="pending-meta">
                  上傳者：{{ item.authorName || '未命名用戶' }} · {{ formatDate(item.createdAt) }}
                </p>
                <div class="pending-actions">
                  <button
                    class="ink-btn small"
                    type="button"
                    :disabled="reviewingId === item.id"
                    @click="onReview(item, 'APPROVED')"
                  >
                    核准通過
                  </button>
                  <button
                    class="danger-outline-btn small"
                    type="button"
                    :disabled="reviewingId === item.id"
                    @click="onReview(item, 'REJECTED')"
                  >
                    退回
                  </button>
                </div>
              </div>
            </article>
          </div>
        </template>

        <!-- Admin Rejected Artworks Cleanup Tab -->
        <template v-else-if="activeTab === 'REJECTED' && isAdmin">
          <div class="rejected-bar">
            <p class="collections-hint">
              審核未通過的作品會列於此處；刪除後會同步從資料庫與雲端圖檔徹底移除，無法復原。
            </p>
            <div v-if="rejectedItems.length > 0" class="rejected-bar-actions">
              <button
                class="outline-btn small"
                type="button"
                :disabled="isDeletingRejectedBatch"
                @click="toggleSelectAllRejected"
              >
                {{ allRejectedSelected ? '取消全選' : `全選（${rejectedItems.length}）` }}
              </button>
              <button
                v-if="selectedRejectedIds.length > 0 && !confirmBatchDeleteRejected"
                class="danger-outline-btn small"
                type="button"
                :disabled="isDeletingRejectedBatch"
                @click="confirmBatchDeleteRejected = true"
              >
                批次刪除（{{ selectedRejectedIds.length }}）
              </button>
              <template v-else-if="selectedRejectedIds.length > 0 && confirmBatchDeleteRejected">
                <button
                  class="danger-solid-btn small"
                  type="button"
                  :disabled="isDeletingRejectedBatch"
                  @click="onBatchDeleteRejected"
                >
                  {{ isDeletingRejectedBatch ? '刪除中…' : `確認徹底刪除 ${selectedRejectedIds.length} 件？` }}
                </button>
                <button
                  class="text-toggle"
                  type="button"
                  :disabled="isDeletingRejectedBatch"
                  @click="confirmBatchDeleteRejected = false"
                >
                  取消
                </button>
              </template>
            </div>
          </div>

          <div v-if="isLoadingRejected" class="empty-box">正在載入未通過作品…</div>
          <div v-else-if="rejectedItems.length === 0" class="empty-box">
            目前沒有審核未通過的作品。
          </div>
          <div v-else class="pending-grid">
            <article
              v-for="item in rejectedItems"
              :key="galleryKey(item)"
              class="pending-card rejected-card"
              :class="{ selected: selectedRejectedIds.includes(item.id) }"
            >
              <div class="rejected-media-wrap">
                <button class="pending-thumb" type="button" @click="openArtwork(item)">
                  <img
                    :src="resolveThumbnailUrl(item.thumbnailUrl || item.originalFileUrl)"
                    :alt="displayTitle(item)"
                    loading="lazy"
                  >
                </button>
                <button
                  class="select-check interactive"
                  :class="{ checked: selectedRejectedIds.includes(item.id) }"
                  type="button"
                  :aria-pressed="selectedRejectedIds.includes(item.id)"
                  :aria-label="selectedRejectedIds.includes(item.id) ? '取消選取' : '選取此作品'"
                  @click.stop="toggleSelectRejected(item.id)"
                >
                  {{ selectedRejectedIds.includes(item.id) ? '✓' : '' }}
                </button>
                <span class="status-tag rejected rejected-card-badge">未通過</span>
              </div>
              <div class="pending-body">
                <h3>{{ displayTitle(item) }}</h3>
                <p class="pending-meta">
                  上傳者：{{ item.authorName || '未命名用戶' }} · {{ formatDate(item.createdAt) }}
                </p>
                <div class="pending-actions">
                  <button
                    class="outline-btn small"
                    type="button"
                    @click="toggleSelectRejected(item.id)"
                  >
                    {{ selectedRejectedIds.includes(item.id) ? '✓ 已選取' : '選取' }}
                  </button>
                  <button
                    v-if="confirmDeleteRejectedId !== item.id"
                    class="danger-outline-btn small"
                    type="button"
                    :disabled="deletingRejectedId === item.id || isDeletingRejectedBatch"
                    @click="confirmDeleteRejectedId = item.id"
                  >
                    徹底刪除
                  </button>
                  <template v-else>
                    <button
                      class="danger-solid-btn small"
                      type="button"
                      :disabled="deletingRejectedId === item.id"
                      @click="onDeleteSingleRejected(item)"
                    >
                      {{ deletingRejectedId === item.id ? '刪除中…' : '確認刪除？' }}
                    </button>
                    <button
                      class="text-toggle"
                      type="button"
                      :disabled="deletingRejectedId === item.id"
                      @click="confirmDeleteRejectedId = null"
                    >
                      取消
                    </button>
                  </template>
                </div>
              </div>
            </article>
          </div>
        </template>

        <!-- Main Masonry Wall -->
        <template v-else>
          <div v-if="isLoading" class="empty-box">正在整理你的作品牆…</div>
          <div v-else-if="filteredArtworks.length === 0" class="empty-box">
            <p v-if="artworks.length === 0">這裡還沒有作品，上傳第一張 PNG 來佈置個人照片牆吧。</p>
            <p v-else>目前的篩選條件下沒有符合的作品。</p>
            <button v-if="artworks.length === 0" class="ink-btn" type="button" @click="uploadOpen = true">
              + 上傳第一件作品
            </button>
            <button
              v-else
              class="outline-btn"
              type="button"
              @click="visibilityFilter = 'ALL'; keyword = ''; activeTab = 'WORKS'"
            >
              顯示全部作品
            </button>
          </div>

          <div
            v-else
            class="masonry-wall"
            :style="{ '--masonry-cols': columnCount }"
            role="list"
          >
            <div v-for="(col, colIdx) in masonryColumns" :key="colIdx" class="masonry-col">
              <article
                v-for="item in col"
                :key="galleryKey(item)"
                class="work-card"
                :class="{ selected: manageMode && selectedIds.includes(item.id) }"
                role="listitem"
              >
                <div class="work-media" @click="openArtwork(item)">
                  <img
                    :src="resolveThumbnailUrl(item.thumbnailUrl || item.originalFileUrl)"
                    :alt="displayTitle(item)"
                    loading="lazy"
                  >

                  <span
                    v-if="manageMode"
                    class="select-check"
                    :class="{ checked: selectedIds.includes(item.id) }"
                    aria-hidden="true"
                  >
                    {{ selectedIds.includes(item.id) ? '✓' : '' }}
                  </span>

                  <div class="media-badges">
                    <span v-if="item.reviewStatus === 'PENDING'" class="status-tag pending">
                      審核中
                    </span>
                    <span v-else-if="item.reviewStatus === 'REJECTED'" class="status-tag rejected">
                      未通過
                    </span>
                    <span v-else-if="!item.isPublic" class="status-tag private">私密</span>
                  </div>

                  <div v-if="item.tags && item.tags.length > 0" class="media-tags">
                    <span v-for="tag in item.tags.slice(0, 3)" :key="tag" class="tag-chip">
                      #{{ tag }}
                    </span>
                  </div>
                </div>

                <div class="work-foot">
                  <div class="work-meta" @click="openArtwork(item)">
                    <p class="work-title" :title="displayTitle(item)">{{ displayTitle(item) }}</p>
                    <p class="work-date">{{ formatDate(item.createdAt) }}</p>
                  </div>
                  <button
                    class="fav-btn"
                    :class="{ on: item.isFavorite }"
                    type="button"
                    :aria-label="item.isFavorite ? '取消收藏' : '加入收藏'"
                    @click.stop="onToggleFavorite(item)"
                  >
                    <svg class="heart-icon" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
                      <path
                        d="M12 20.4s-7.2-4.6-9.2-8.7C1.2 8.4 3.1 4.8 6.8 4.5c2.1-.2 3.9.9 5.2 2.6 1.3-1.7 3.1-2.8 5.2-2.6 3.7.3 5.6 3.9 4 7.2-2 4.1-9.2 8.7-9.2 8.7Z"
                        :fill="item.isFavorite ? 'currentColor' : 'none'"
                        stroke="currentColor"
                        stroke-width="1.85"
                        stroke-linejoin="round"
                      />
                    </svg>
                  </button>
                </div>
              </article>
            </div>
          </div>

          <nav v-if="totalPages > 1 && !isLoading" class="pagination-bar" aria-label="作品分頁">
            <button
              class="page-btn"
              type="button"
              :disabled="page <= 1"
              @click="goToPage(page - 1)"
            >
              ← 上一頁
            </button>
            <div class="page-numbers">
              <template v-for="(entry, idx) in paginationPages" :key="`${entry}-${idx}`">
                <span v-if="entry === 'ellipsis'" class="page-ellipsis" aria-hidden="true">…</span>
                <button
                  v-else
                  class="page-num-btn"
                  :class="{ active: entry === page }"
                  type="button"
                  :aria-current="entry === page ? 'page' : undefined"
                  @click="goToPage(entry)"
                >
                  {{ entry }}
                </button>
              </template>
            </div>
            <button
              class="page-btn"
              type="button"
              :disabled="page >= totalPages"
              @click="goToPage(page + 1)"
            >
              下一頁 →
            </button>
            <span class="page-summary">第 {{ page }} / {{ totalPages }} 頁 · 共 {{ totalElements }} 件</span>
          </nav>
        </template>
      </template>
    </section>

    <!-- Admin Batch Action Bar -->
    <Transition name="bar-slide">
      <div v-if="manageMode && selectedIds.length > 0" class="batch-dock">
        <span class="batch-count">已選取 {{ selectedIds.length }} 件作品</span>
        <div class="batch-buttons">
          <button
            class="outline-btn small"
            type="button"
            :disabled="isBatchWorking"
            @click="selectAllVisibleWorks"
          >
            全選目前顯示
          </button>
          <button
            class="outline-btn small"
            type="button"
            :disabled="isBatchWorking"
            @click="runBatch('SET_PUBLIC')"
          >
            設為公開
          </button>
          <button
            class="outline-btn small"
            type="button"
            :disabled="isBatchWorking"
            @click="runBatch('SET_PRIVATE')"
          >
            設為私密
          </button>
          <button
            v-if="!confirmBatchDeleteWorks"
            class="danger-outline-btn small"
            type="button"
            :disabled="isBatchWorking"
            @click="confirmBatchDeleteWorks = true"
          >
            批次刪除
          </button>
          <button
            v-else
            class="danger-solid-btn small"
            type="button"
            :disabled="isBatchWorking"
            @click="runBatch('DELETE')"
          >
            {{ isBatchWorking ? '刪除中…' : `確認徹底刪除 ${selectedIds.length} 件？` }}
          </button>
          <button
            class="text-toggle"
            type="button"
            @click="selectedIds = []; confirmBatchDeleteWorks = false"
          >
            清除選取
          </button>
        </div>
      </div>
    </Transition>

    <!-- Edit Profile Modal -->
    <Teleport to="body">
      <div v-if="editProfileOpen" class="modal-backdrop" @click.self="editProfileOpen = false">
        <form class="profile-modal" @submit.prevent="onSaveProfile">
          <div class="modal-head">
            <h2 class="font-display">編輯個人資料</h2>
            <button type="button" class="close-x" aria-label="關閉" @click="editProfileOpen = false">✕</button>
          </div>

          <label class="field-group">
            <span>用戶名稱</span>
            <input
              v-model="nameDraft"
              type="text"
              minlength="2"
              maxlength="30"
              required
              placeholder="2–30 字"
            >
          </label>

          <template v-if="isAdmin">
            <label class="field-group">
              <span>創作者簡介（Bio）</span>
              <textarea
                v-model="bioDraft"
                rows="4"
                maxlength="1000"
                placeholder="介紹你的創作工具、風格與想分享給訪客的話…"
              ></textarea>
            </label>

            <div class="field-group">
              <div class="links-head">
                <span>外部連結（Pixiv、X、個人網站等）</span>
                <button class="text-toggle" type="button" @click="addLinkRow">+ 新增連結</button>
              </div>
              <div v-for="(link, idx) in linksDraft" :key="idx" class="link-editor-row">
                <input v-model="link.label" type="text" placeholder="名稱（如 Pixiv）">
                <input v-model="link.url" type="text" placeholder="https://...">
                <button type="button" class="remove-row" aria-label="移除連結" @click="removeLinkRow(idx)">✕</button>
              </div>
            </div>
          </template>

          <div class="modal-foot">
            <button class="outline-btn" type="button" :disabled="isSavingProfile" @click="editProfileOpen = false">
              取消
            </button>
            <button class="ink-btn" type="submit" :disabled="isSavingProfile">
              {{ isSavingProfile ? '儲存中…' : '儲存變更' }}
            </button>
          </div>
        </form>
      </div>
    </Teleport>

    <Transition name="toast-fade">
      <p v-if="toastMessage" class="toast-pill" role="status">{{ toastMessage }}</p>
    </Transition>

    <AvatarCropModal
      :open="avatarCropOpen"
      :saving="isUploadingAvatar"
      @close="avatarCropOpen = false"
      @save="onAvatarCropped"
    />

    <CollectionEditorModal
      :open="collectionEditorOpen"
      :editing="editingCollection"
      :artworks="artworks"
      :saving="isSavingCollection"
      @close="collectionEditorOpen = false"
      @save="onSaveCollection"
    />

    <ArtworkUploadModal
      :open="uploadOpen"
      @close="uploadOpen = false"
      @upload="onUpload"
    />

    <ManualPromptModal
      :open="manualPromptOpen"
      :items="missingPromptItems"
      :saving="isSavingManualPrompts"
      @skip="onSkipManualPrompts"
      @save="onSaveManualPrompts"
    />
  </div>
</template>

<style scoped>
.gallery-surface {
  --color-heading: #1e2420;
  --color-text: #262e29;
  --color-text-muted: #6b746e;
  min-height: calc(100vh - 64px);
  background: #f6f2ea;
  color: #1e2420;
}

.profile-container {
  width: min(1180px, calc(100% - 2.4rem));
  margin: 0 auto;
  padding: 2.2rem 0 5rem;
  display: grid;
  gap: 1.5rem;
}

.guest-card {
  max-width: 34rem;
  margin: 3rem auto;
  padding: 2.4rem;
  border: 1px solid rgba(30, 36, 32, 0.12);
  border-radius: 18px;
  background: #fffdf8;
  display: grid;
  justify-items: start;
  gap: 0.9rem;
}

.guest-card h1,
.guest-card p {
  margin: 0;
}

.kicker {
  font-size: 0.78rem;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: #9c722d;
  font-weight: 600;
}

/* Creator Header */
.creator-header {
  display: grid;
  gap: 1.15rem;
  padding: 1.9rem 2.1rem;
  border: 1px solid rgba(30, 36, 32, 0.1);
  border-radius: 20px;
  background: #fffdf8;
  box-shadow: 0 8px 28px rgba(30, 36, 32, 0.04);
}

.creator-top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 1.5rem;
}

.avatar-button {
  position: relative;
  display: grid;
  width: 96px;
  height: 96px;
  flex: none;
  place-items: center;
  overflow: hidden;
  padding: 3px;
  border: 2px solid rgba(30, 36, 32, 0.18);
  border-radius: 999px;
  background: #f3efe6;
  cursor: pointer;
  transition: transform 180ms ease, border-color 180ms ease;
}

.avatar-button.admin {
  border-color: #d6a44e;
  box-shadow: 0 0 0 4px rgba(229, 185, 107, 0.28);
}

.avatar-button:hover {
  transform: translateY(-1px);
  border-color: #1e2420;
}

.avatar-button img {
  display: block;
  width: 100%;
  height: 100%;
  border-radius: 999px;
  object-fit: cover;
}

.avatar-fallback {
  display: grid;
  width: 100%;
  height: 100%;
  place-items: center;
  border-radius: 999px;
  background: linear-gradient(145deg, #e8c27a, #c7933e);
  color: #1e2420;
  font-size: 2rem;
  font-weight: 600;
}

.avatar-hover-hint {
  position: absolute;
  inset: 3px;
  display: grid;
  place-items: center;
  border-radius: 999px;
  background: rgba(20, 24, 21, 0.62);
  color: #fffdf8;
  font-size: 0.74rem;
  letter-spacing: 0.06em;
  opacity: 0;
  transition: opacity 160ms ease;
}

.avatar-button:hover .avatar-hover-hint,
.avatar-button:focus-visible .avatar-hover-hint {
  opacity: 1;
}

.creator-identity {
  display: grid;
  gap: 0.75rem;
  flex: 1;
  min-width: 14rem;
}

.name-line {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.65rem;
}

.creator-name {
  margin: 0;
  font-size: 1.95rem;
  font-weight: 700;
  color: #1e2420;
  line-height: 1.2;
}

.creator-badge {
  display: inline-flex;
  align-items: center;
  padding: 0.22rem 0.65rem;
  border-radius: 999px;
  background: rgba(229, 185, 107, 0.28);
  color: #7a5417;
  font-size: 0.76rem;
  font-weight: 700;
  letter-spacing: 0.04em;
}

.identity-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.6rem;
}

.ink-btn,
.outline-btn,
.gold-btn,
.danger-outline-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.35rem;
  min-height: 38px;
  padding: 0.45rem 1.05rem;
  border-radius: 10px;
  font: inherit;
  font-size: 0.88rem;
  font-weight: 600;
  text-decoration: none;
  cursor: pointer;
  transition: background-color 160ms ease, border-color 160ms ease, color 160ms ease;
}

.ink-btn {
  border: 1px solid #1e2420;
  background: #1e2420;
  color: #fffdf8;
}

.ink-btn:hover {
  background: #313b35;
}

.outline-btn {
  border: 1px solid rgba(30, 36, 32, 0.2);
  background: #fffdf8;
  color: #1e2420;
}

.outline-btn:hover,
.outline-btn.active {
  border-color: #1e2420;
  background: rgba(30, 36, 32, 0.06);
}

.gold-btn {
  border: 1px solid rgba(196, 146, 74, 0.55);
  background: rgba(229, 185, 107, 0.24);
  color: #694711;
}

.gold-btn:hover {
  background: rgba(229, 185, 107, 0.42);
}

.danger-outline-btn {
  border: 1px solid rgba(185, 72, 72, 0.45);
  background: #fffdf8;
  color: #a93838;
}

.danger-outline-btn:hover {
  background: rgba(185, 72, 72, 0.09);
}

.small {
  min-height: 32px;
  padding: 0.3rem 0.8rem;
  font-size: 0.82rem;
}

/* Bio & Links */
.creator-bio-section {
  display: grid;
  gap: 0.55rem;
  padding-top: 0.2rem;
}

.bio-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1rem;
}

.bio-text,
.bio-placeholder,
.user-sub-note {
  margin: 0;
  font-size: 0.94rem;
  line-height: 1.65;
  color: #363e39;
  white-space: pre-line;
}

.bio-text.collapsed {
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.bio-placeholder,
.user-sub-note {
  color: #6b746e;
}

.icon-edit-btn {
  flex: none;
  width: 32px;
  height: 32px;
  border: 1px solid transparent;
  border-radius: 8px;
  background: transparent;
  color: #6b746e;
  cursor: pointer;
}

.icon-edit-btn:hover {
  border-color: rgba(30, 36, 32, 0.14);
  background: rgba(30, 36, 32, 0.04);
  color: #1e2420;
}

.text-toggle {
  justify-self: start;
  padding: 0;
  border: 0;
  background: transparent;
  color: #7a5417;
  font: inherit;
  font-size: 0.84rem;
  font-weight: 600;
  cursor: pointer;
}

.text-toggle:hover {
  text-decoration: underline;
}

.links-strip {
  display: flex;
  flex-wrap: wrap;
  gap: 0.55rem;
  margin-top: 0.2rem;
}

.ext-link {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.3rem 0.72rem;
  border: 1px solid rgba(30, 36, 32, 0.14);
  border-radius: 999px;
  background: #f6f2ea;
  color: #2b342f;
  font-size: 0.84rem;
  text-decoration: none;
  transition: border-color 150ms ease, background-color 150ms ease;
}

.ext-link:hover {
  border-color: #c4924a;
  background: rgba(229, 185, 107, 0.2);
}

.link-dot {
  color: #9c722d;
  font-size: 0.78rem;
}

.stats-line {
  display: flex;
  flex-wrap: wrap;
  gap: 1.5rem;
  margin: 0.2rem 0 0;
  padding-top: 0.85rem;
  border-top: 1px solid rgba(30, 36, 32, 0.08);
}

.stats-line > div {
  display: flex;
  align-items: baseline;
  gap: 0.35rem;
}

.stats-line dd {
  margin: 0;
  font-size: 1.05rem;
  font-weight: 700;
  color: #1e2420;
  font-variant-numeric: tabular-nums;
}

.stats-line dt {
  font-size: 0.86rem;
  color: #6b746e;
}

.stat-pending dd {
  color: #b46915;
}

/* Tabs */
.profile-tabs {
  display: flex;
  gap: 1.6rem;
  border-bottom: 1px solid rgba(30, 36, 32, 0.12);
}

.tab-item {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  padding: 0.65rem 0.15rem 0.8rem;
  border: 0;
  background: transparent;
  color: #6b746e;
  font: inherit;
  font-size: 0.96rem;
  font-weight: 600;
  cursor: pointer;
}

.tab-item:hover {
  color: #1e2420;
}

.tab-item.active {
  color: #1e2420;
}

.tab-item.active::after {
  content: '';
  position: absolute;
  right: 0;
  bottom: -1px;
  left: 0;
  height: 2.5px;
  border-radius: 2px;
  background: #1e2420;
}

.pending-pill {
  padding: 0.08rem 0.45rem;
  border-radius: 999px;
  background: #d9822b;
  color: #fff;
  font-size: 0.72rem;
  font-weight: 700;
}

.tab-badge {
  padding: 0.06rem 0.45rem;
  border-radius: 999px;
  background: rgba(30, 36, 32, 0.1);
  color: #363e39;
  font-size: 0.72rem;
  font-weight: 700;
}

/* Collections / Magazine Shelf */
.collections-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.9rem;
}

.collections-hint {
  margin: 0;
  color: #5c665e;
  font-size: 0.9rem;
}

.magazine-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(235px, 1fr));
  gap: 1.3rem;
}

.magazine-card {
  display: grid;
  grid-template-rows: auto 1fr;
  overflow: hidden;
  border: 1px solid rgba(30, 36, 32, 0.12);
  border-radius: 16px;
  background: #fffdf8;
  box-shadow: 0 6px 20px rgba(30, 36, 32, 0.05);
  transition: transform 200ms ease, box-shadow 200ms ease;
}

.magazine-card:hover {
  transform: translateY(-3px);
  box-shadow: 0 14px 30px rgba(30, 36, 32, 0.1);
}

.magazine-cover {
  position: relative;
  aspect-ratio: 3 / 4;
  overflow: hidden;
  background: #e6dfd1;
  cursor: pointer;
}

.book-spine {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
  z-index: 2;
  width: 12px;
  box-shadow: inset -2px 0 4px rgba(0, 0, 0, 0.22);
}

.magazine-cover img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition: transform 320ms cubic-bezier(0.22, 1, 0.36, 1);
}

.magazine-card:hover .magazine-cover img {
  transform: scale(1.03);
}

.cover-placeholder {
  display: grid;
  width: 100%;
  height: 100%;
  place-items: center;
  padding: 1.5rem 1.5rem 1.5rem 2rem;
  color: #f6f2ea;
  font-size: 1.3rem;
  text-align: center;
}

.vol-pill,
.page-pill {
  position: absolute;
  z-index: 2;
  padding: 0.2rem 0.58rem;
  border-radius: 999px;
  font-size: 0.72rem;
  font-weight: 700;
  backdrop-filter: blur(5px);
}

.vol-pill {
  top: 10px;
  left: 22px;
  background: rgba(255, 253, 248, 0.9);
  color: #1e2420;
  letter-spacing: 0.06em;
}

.page-pill {
  right: 10px;
  bottom: 10px;
  background: rgba(20, 24, 21, 0.74);
  color: #fffdf8;
}

.magazine-body {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  padding: 0.95rem 1rem 1rem;
}

.magazine-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.5rem;
}

.magazine-title {
  margin: 0;
  font-size: 1.08rem;
  font-weight: 700;
  color: #1e2420;
  line-height: 1.3;
}

.vis-tag {
  flex: none;
  padding: 0.14rem 0.48rem;
  border-radius: 999px;
  font-size: 0.7rem;
  font-weight: 700;
}

.vis-tag.pub {
  background: rgba(45, 90, 67, 0.14);
  color: #24533b;
}

.vis-tag.priv {
  background: rgba(30, 36, 32, 0.1);
  color: #5c665e;
}

.magazine-desc {
  margin: 0;
  color: #5c665e;
  font-size: 0.82rem;
  line-height: 1.5;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.magazine-actions {
  display: flex;
  gap: 0.45rem;
  margin-top: auto;
  padding-top: 0.35rem;
}

/* Filter Bar */
.filter-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.85rem;
}

.filter-controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.75rem;
  flex: 1;
}

.search-pill {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  min-width: 14rem;
  flex: 0 1 20rem;
  height: 40px;
  padding: 0 0.9rem;
  border: 1px solid rgba(30, 36, 32, 0.16);
  border-radius: 12px;
  background: #fffdf8;
  color: #6b746e;
}

.search-pill input {
  width: 100%;
  border: 0;
  background: transparent;
  color: #1e2420;
  font: inherit;
  font-size: 0.88rem;
  outline: none;
}

.custom-select {
  position: relative;
}

.select-trigger {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  height: 40px;
  padding: 0 0.85rem 0 0.95rem;
  border: 1px solid rgba(30, 36, 32, 0.14);
  border-radius: 999px;
  background: #fffdf8;
  color: #1e2420;
  font: inherit;
  font-size: 0.86rem;
  cursor: pointer;
  transition: border-color 160ms ease, box-shadow 160ms ease, background-color 160ms ease;
}

.select-trigger:hover {
  border-color: rgba(30, 36, 32, 0.34);
}

.custom-select.open .select-trigger,
.select-trigger:focus-visible {
  border-color: #1e2420;
  box-shadow: 0 0 0 3px rgba(229, 185, 107, 0.28);
  outline: none;
}

.select-label {
  color: #778079;
  font-size: 0.78rem;
  font-weight: 500;
}

.select-value {
  color: #1e2420;
  font-weight: 600;
}

.select-chevron {
  color: #6b746e;
  transition: transform 180ms cubic-bezier(0.22, 1, 0.36, 1), color 160ms ease;
}

.custom-select.open .select-chevron {
  color: #1e2420;
  transform: rotate(180deg);
}

.select-popover {
  position: absolute;
  top: calc(100% + 6px);
  left: 0;
  z-index: 30;
  display: grid;
  gap: 2px;
  min-width: 9.5rem;
  padding: 6px;
  border: 1px solid rgba(30, 36, 32, 0.12);
  border-radius: 14px;
  background: #fffdf8;
  box-shadow: 0 12px 30px rgba(30, 36, 32, 0.12);
  transform-origin: top left;
}

.select-option {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  width: 100%;
  padding: 0.48rem 0.72rem;
  border: 0;
  border-radius: 9px;
  background: transparent;
  color: #2f3833;
  font: inherit;
  font-size: 0.86rem;
  font-weight: 500;
  text-align: left;
  cursor: pointer;
  transition: background-color 140ms ease, color 140ms ease;
}

.select-option:hover {
  background: rgba(229, 185, 107, 0.22);
  color: #1e2420;
}

.select-option.active {
  background: rgba(30, 36, 32, 0.06);
  color: #1e2420;
  font-weight: 700;
}

.option-check {
  color: #9c722d;
  font-size: 0.82rem;
  font-weight: 700;
}

.dropdown-pop-enter-active,
.dropdown-pop-leave-active {
  transition: opacity 150ms ease, transform 150ms cubic-bezier(0.22, 1, 0.36, 1);
}

.dropdown-pop-enter-from,
.dropdown-pop-leave-to {
  opacity: 0;
  transform: translateY(-4px) scale(0.97);
}

.notice-bar,
.error-bar {
  margin: 0;
  padding: 0.75rem 1rem;
  border-radius: 12px;
  font-size: 0.88rem;
}

.notice-bar {
  border: 1px solid rgba(196, 146, 74, 0.45);
  background: rgba(229, 185, 107, 0.2);
  color: #6d4910;
}

.error-bar {
  border: 1px solid rgba(185, 72, 72, 0.35);
  background: rgba(185, 72, 72, 0.09);
  color: #9e2f2f;
}

.empty-box {
  display: grid;
  justify-items: center;
  gap: 1rem;
  padding: 4.2rem 1.5rem;
  border: 1px dashed rgba(30, 36, 32, 0.2);
  border-radius: 18px;
  background: rgba(255, 253, 248, 0.72);
  color: #5c665e;
  text-align: center;
}

.empty-box p {
  margin: 0;
}

/* Masonry Wall */
.masonry-wall {
  display: grid;
  grid-template-columns: repeat(var(--masonry-cols, 4), minmax(0, 1fr));
  gap: 1.1rem;
  align-items: start;
}

.masonry-col {
  display: flex;
  flex-direction: column;
  gap: 1.1rem;
  min-width: 0;
}

.work-card {
  width: 100%;
  margin: 0;
  overflow: hidden;
  border: 1px solid rgba(30, 36, 32, 0.1);
  border-radius: 16px;
  background: #fffdf8;
  box-shadow: 0 4px 16px rgba(30, 36, 32, 0.04);
  transition: transform 200ms ease, box-shadow 200ms ease, border-color 200ms ease;
}

.work-card:hover {
  transform: translateY(-2px);
  border-color: rgba(196, 146, 74, 0.55);
  box-shadow: 0 10px 26px rgba(30, 36, 32, 0.08);
}

.work-card.selected {
  border-color: #1e2420;
  box-shadow: 0 0 0 2px #1e2420;
}

.work-media {
  position: relative;
  overflow: hidden;
  background: #ebe5d9;
  cursor: pointer;
}

.work-media img {
  display: block;
  width: 100%;
  height: auto;
  transition: transform 320ms cubic-bezier(0.22, 1, 0.36, 1);
}

.work-card:hover .work-media img {
  transform: scale(1.02);
}

.select-check {
  position: absolute;
  top: 10px;
  left: 10px;
  display: grid;
  width: 24px;
  height: 24px;
  place-items: center;
  border: 2px solid #fffdf8;
  border-radius: 999px;
  background: rgba(20, 24, 21, 0.45);
  color: #fffdf8;
  font-size: 0.78rem;
  font-weight: 700;
}

.select-check.checked {
  border-color: #1e2420;
  background: #1e2420;
}

.media-badges {
  position: absolute;
  top: 10px;
  right: 10px;
  display: flex;
  gap: 0.35rem;
}

.status-tag {
  padding: 0.18rem 0.55rem;
  border-radius: 999px;
  font-size: 0.72rem;
  font-weight: 700;
  backdrop-filter: blur(6px);
}

.status-tag.pending {
  background: rgba(217, 130, 43, 0.9);
  color: #fff;
}

.status-tag.rejected {
  background: rgba(185, 72, 72, 0.9);
  color: #fff;
}

.status-tag.private {
  background: rgba(30, 36, 32, 0.72);
  color: #f6f2ea;
}

.media-tags {
  position: absolute;
  right: 8px;
  bottom: 8px;
  left: 8px;
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
  pointer-events: none;
}

.tag-chip {
  padding: 0.16rem 0.5rem;
  border-radius: 999px;
  background: rgba(24, 28, 25, 0.72);
  color: #fffdf8;
  font-size: 0.72rem;
  backdrop-filter: blur(4px);
}

.work-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  padding: 0.7rem 0.85rem;
}

.work-meta {
  min-width: 0;
  flex: 1;
  cursor: pointer;
}

.work-title,
.work-date {
  margin: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.work-title {
  font-size: 0.9rem;
  font-weight: 700;
  color: #1e2420;
}

.work-date {
  margin-top: 0.12rem;
  font-size: 0.75rem;
  color: #778079;
}

.fav-btn {
  display: grid;
  width: 38px;
  height: 38px;
  flex: none;
  place-items: center;
  padding: 0;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: #7c857f;
  cursor: pointer;
  transition: background-color 150ms ease, color 150ms ease, transform 150ms ease;
}

.fav-btn:hover {
  background: rgba(30, 36, 32, 0.07);
  color: #1e2420;
  transform: scale(1.08);
}

.fav-btn.on {
  color: #d64556;
}

.heart-icon {
  display: block;
}

/* Pending Review Grid */
.pending-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: 1.1rem;
}

.pending-card {
  overflow: hidden;
  border: 1px solid rgba(30, 36, 32, 0.12);
  border-radius: 16px;
  background: #fffdf8;
}

.pending-thumb {
  display: block;
  width: 100%;
  aspect-ratio: 4 / 3;
  padding: 0;
  border: 0;
  background: #ebe5d9;
  cursor: pointer;
}

.pending-thumb img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.pending-body {
  display: grid;
  gap: 0.45rem;
  padding: 0.9rem 1rem;
}

.pending-body h3,
.pending-meta {
  margin: 0;
}

.pending-body h3 {
  font-size: 0.95rem;
  color: #1e2420;
}

.pending-meta {
  font-size: 0.78rem;
  color: #6b746e;
}

.pending-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
  margin-top: 0.35rem;
}

.stat-rejected dd {
  color: #b43c3c;
}

.rejected-pill {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 1.25rem;
  height: 1.25rem;
  padding: 0 0.38rem;
  border-radius: 999px;
  background: #b43c3c;
  color: #fffdf8;
  font-size: 0.72rem;
  font-weight: 700;
}

.rejected-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem 1rem;
  margin-bottom: 1rem;
}

.rejected-bar-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}

.rejected-card.selected {
  border-color: #b43c3c;
  box-shadow: 0 0 0 2px #b43c3c;
}

.rejected-media-wrap {
  position: relative;
}

.rejected-card-badge {
  position: absolute;
  top: 0.65rem;
  right: 0.65rem;
  pointer-events: none;
}

.select-check.interactive {
  padding: 0;
  cursor: pointer;
}

.danger-solid-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.35rem;
  padding: 0.55rem 1rem;
  border: 1px solid #b43c3c;
  border-radius: 999px;
  background: #b43c3c;
  color: #fffdf8;
  font: inherit;
  font-size: 0.86rem;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 140ms ease, border-color 140ms ease;
}

.danger-solid-btn:hover:not(:disabled) {
  background: #962f2f;
  border-color: #962f2f;
}

.danger-solid-btn:disabled {
  opacity: 0.6;
  cursor: wait;
}

.danger-solid-btn.small {
  padding: 0.38rem 0.82rem;
  font-size: 0.8rem;
}

.pagination-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 0.55rem;
  padding: 1.25rem 0 0.5rem;
}

.page-numbers {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.35rem;
}

.page-btn,
.page-num-btn {
  min-height: 36px;
  padding: 0.35rem 0.78rem;
  border: 1px solid rgba(30, 36, 32, 0.16);
  border-radius: 999px;
  background: #fffdf8;
  color: #1e2420;
  font: inherit;
  font-size: 0.84rem;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 140ms ease, border-color 140ms ease, color 140ms ease;
}

.page-num-btn {
  min-width: 36px;
  padding: 0.35rem 0.55rem;
}

.page-btn:hover:not(:disabled),
.page-num-btn:hover:not(.active) {
  border-color: #1e2420;
  background: #f6f2ea;
}

.page-num-btn.active {
  border-color: #1e2420;
  background: #1e2420;
  color: #fffdf8;
}

.page-btn:disabled {
  opacity: 0.42;
  cursor: not-allowed;
}

.page-ellipsis {
  padding: 0 0.25rem;
  color: #6b746e;
  font-size: 0.85rem;
}

.page-summary {
  margin-left: 0.35rem;
  color: #6b746e;
  font-size: 0.8rem;
}

/* Batch Floating Bar */
.batch-dock {
  position: fixed;
  bottom: 1.4rem;
  left: 50%;
  z-index: 60;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 1rem;
  padding: 0.75rem 1.2rem;
  border: 1px solid rgba(30, 36, 32, 0.18);
  border-radius: 16px;
  background: #fffdf8;
  box-shadow: 0 14px 36px rgba(30, 36, 32, 0.18);
  transform: translateX(-50%);
}

.batch-count {
  font-size: 0.88rem;
  font-weight: 700;
  color: #1e2420;
}

.batch-buttons {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}

/* Edit Profile Modal */
.modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 95;
  display: grid;
  place-items: center;
  padding: 1rem;
  background: rgba(15, 20, 17, 0.55);
  backdrop-filter: blur(4px);
}

.profile-modal {
  display: grid;
  gap: 1rem;
  width: min(32rem, 100%);
  max-height: 88vh;
  overflow: auto;
  padding: 1.5rem 1.6rem;
  border: 1px solid rgba(30, 36, 32, 0.14);
  border-radius: 18px;
  background: #fffdf8;
  color: #1e2420;
}

.modal-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.modal-head h2 {
  margin: 0;
  font-size: 1.35rem;
}

.close-x {
  border: 0;
  background: transparent;
  color: #6b746e;
  font-size: 1rem;
  cursor: pointer;
}

.field-group {
  display: grid;
  gap: 0.4rem;
  font-size: 0.86rem;
  font-weight: 600;
  color: #2f3833;
}

.field-group input,
.field-group textarea {
  width: 100%;
  padding: 0.55rem 0.75rem;
  border: 1px solid rgba(30, 36, 32, 0.2);
  border-radius: 10px;
  background: #f6f2ea;
  color: #1e2420;
  font: inherit;
  font-weight: 400;
}

.field-group input:focus,
.field-group textarea:focus {
  outline: none;
  border-color: #1e2420;
  background: #fffdf8;
}

.links-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.link-editor-row {
  display: grid;
  grid-template-columns: 7.5rem 1fr auto;
  gap: 0.45rem;
  align-items: center;
}

.remove-row {
  width: 30px;
  height: 30px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: #8b948e;
  cursor: pointer;
}

.remove-row:hover {
  background: rgba(185, 72, 72, 0.1);
  color: #a93838;
}

.modal-foot {
  display: flex;
  justify-content: flex-end;
  gap: 0.6rem;
  padding-top: 0.4rem;
  border-top: 1px solid rgba(30, 36, 32, 0.08);
}

.toast-pill {
  position: fixed;
  right: 1.4rem;
  bottom: 1.4rem;
  z-index: 98;
  margin: 0;
  padding: 0.7rem 1.1rem;
  border-radius: 12px;
  background: #1e2420;
  color: #fffdf8;
  font-size: 0.88rem;
  box-shadow: 0 10px 28px rgba(30, 36, 32, 0.24);
}

.toast-fade-enter-active,
.toast-fade-leave-active,
.bar-slide-enter-active,
.bar-slide-leave-active {
  transition: opacity 180ms ease, transform 180ms ease;
}

.toast-fade-enter-from,
.toast-fade-leave-to {
  opacity: 0;
  transform: translateY(8px);
}

.bar-slide-enter-from,
.bar-slide-leave-to {
  opacity: 0;
  transform: translate(-50%, 14px);
}

@media (max-width: 780px) {
  .profile-container {
    width: calc(100% - 1.5rem);
    padding-top: 1.4rem;
  }

  .creator-header {
    padding: 1.35rem 1.25rem;
  }

  .masonry-wall,
  .masonry-col {
    gap: 0.85rem;
  }
}

@media (max-width: 480px) {
  .link-editor-row {
    grid-template-columns: 1fr auto;
  }
}
</style>
