<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  deleteArtwork,
  downloadArtwork,
  fetchArtworkOriginalBlobUrl,
  getArtwork,
  listGallery,
  reviewArtwork,
  toggleArtworkVisibility,
  toggleGalleryFavorite,
  updateArtworkMetadata,
  type GalleryItem,
} from '@/api/galleryApi'
import ModelParamValue from '@/components/shared/ModelParamValue.vue'
import { useAuth } from '@/composables/useAuth'
import { isModelParameterKey } from '@/lib/civitaiResolver'
import { resolveThumbnailUrl } from '@/lib/resolveThumbnailUrl'

const WALL_ORDER_KEY = 'genart.profile.wallOrder'

const route = useRoute()
const router = useRouter()
const { user, isLoggedIn, isAdmin, token, openLogin } = useAuth()

const item = ref<GalleryItem | null>(null)
const moreWorks = ref<GalleryItem[]>([])
const wallOrder = ref<number[]>([])
const isLoading = ref(false)
const errorMessage = ref('')
const toastMessage = ref('')

const originalBlobUrl = ref('')
const isLoadingOriginal = ref(false)
const zoomOpen = ref(false)

const promptTab = ref<'positive' | 'negative'>('positive')
const paramsOpen = ref(false)
const menuOpen = ref(false)
const confirmDelete = ref(false)
const isDeleting = ref(false)

const editOpen = ref(false)
const titleDraft = ref('')
const tagsDraft = ref('')
const isSavingMeta = ref(false)
const copiedKey = ref('')

let originalAbort: AbortController | null = null
let toastTimer = 0
let copyTimer = 0

const artworkId = computed(() => {
  const raw = Number(route.params.id)
  return Number.isFinite(raw) && raw > 0 ? raw : null
})

const displaySrc = computed(() => {
  if (originalBlobUrl.value) {
    return originalBlobUrl.value
  }
  return resolveThumbnailUrl(item.value?.thumbnailUrl)
})

const currentOrderIndex = computed(() => {
  if (!artworkId.value) {
    return -1
  }
  return wallOrder.value.indexOf(artworkId.value)
})

const prevId = computed(() =>
  currentOrderIndex.value > 0 ? wallOrder.value[currentOrderIndex.value - 1] ?? null : null,
)
const nextId = computed(() =>
  currentOrderIndex.value >= 0 && currentOrderIndex.value < wallOrder.value.length - 1
    ? wallOrder.value[currentOrderIndex.value + 1] ?? null
    : null,
)

const activePromptText = computed(() => {
  if (!item.value) {
    return ''
  }
  return promptTab.value === 'positive'
    ? item.value.positivePrompt || ''
    : item.value.negativePrompt || ''
})

const parameters = computed(() => {
  const list: { key: string; value: string }[] = []
  if (item.value?.sourceTool) {
    list.push({ key: '來源工具', value: item.value.sourceTool })
  }
  if (item.value?.width && item.value?.height) {
    list.push({ key: '解析度', value: `${item.value.width} × ${item.value.height}` })
  }
  if (item.value?.parametersJson) {
    try {
      const parsed = JSON.parse(item.value.parametersJson) as Record<string, unknown>
      for (const [key, value] of Object.entries(parsed)) {
        list.push({
          key,
          value: typeof value === 'string' ? value : JSON.stringify(value),
        })
      }
    } catch {
      list.push({ key: '參數', value: item.value.parametersJson })
    }
  }
  return list
})

const parametersMap = computed<Record<string, string>>(() => {
  const map: Record<string, string> = {}
  for (const entry of parameters.value) {
    map[entry.key] = entry.value
  }
  return map
})

const canManage = computed(() => Boolean(item.value && (item.value.isOwner || isAdmin.value)))

function displayTitle(target: GalleryItem | null): string {
  if (!target) {
    return ''
  }
  if (target.title && target.title.trim()) {
    return target.title.trim()
  }
  if (target.fileName) {
    return target.fileName.replace(/\.png$/i, '')
  }
  return `作品 #${target.id}`
}

function formatDate(value: string | null | undefined): string {
  if (!value) {
    return ''
  }
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) {
    return value
  }
  return d.toLocaleString('zh-TW', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
}

function showToast(message: string) {
  toastMessage.value = message
  window.clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => {
    toastMessage.value = ''
  }, 2000)
}

function clearOriginalPreview() {
  if (originalAbort) {
    originalAbort.abort()
    originalAbort = null
  }
  if (originalBlobUrl.value) {
    URL.revokeObjectURL(originalBlobUrl.value)
    originalBlobUrl.value = ''
  }
  isLoadingOriginal.value = false
}

async function loadOriginalPreview(target: GalleryItem) {
  clearOriginalPreview()
  if (!token.value) {
    return
  }
  const controller = new AbortController()
  originalAbort = controller
  isLoadingOriginal.value = true
  try {
    const url = await fetchArtworkOriginalBlobUrl(token.value, target.id, controller.signal)
    if (controller.signal.aborted) {
      URL.revokeObjectURL(url)
      return
    }
    originalBlobUrl.value = url
  } catch {
    // 維持縮圖顯示
  } finally {
    if (originalAbort === controller) {
      originalAbort = null
      isLoadingOriginal.value = false
    }
  }
}

function readStoredOrder(): number[] {
  try {
    const raw = sessionStorage.getItem(WALL_ORDER_KEY)
    if (!raw) {
      return []
    }
    const parsed = JSON.parse(raw) as unknown
    return Array.isArray(parsed) ? parsed.filter((v): v is number => typeof v === 'number') : []
  } catch {
    return []
  }
}

async function loadDetail() {
  clearOriginalPreview()
  menuOpen.value = false
  confirmDelete.value = false
  editOpen.value = false
  paramsOpen.value = false
  promptTab.value = 'positive'
  zoomOpen.value = false

  if (!token.value || !artworkId.value) {
    item.value = null
    return
  }

  isLoading.value = true
  errorMessage.value = ''
  try {
    const [loaded, list] = await Promise.all([
      getArtwork(token.value, artworkId.value),
      listGallery(token.value, {
        page: 1,
        size: 25,
        keyword: '',
        favoriteOnly: false,
        sort: 'createdAt,desc',
        sourceFilter: 'MY_AIGC',
      }).catch(() => null),
    ])
    item.value = loaded
    void loadOriginalPreview(loaded)

    const stored = readStoredOrder()
    if (stored.includes(loaded.id)) {
      wallOrder.value = stored
    } else if (list) {
      wallOrder.value = list.content.map((entry) => entry.id)
    }

    if (list) {
      moreWorks.value = list.content.filter((entry) => entry.id !== loaded.id).slice(0, 6)
    }
  } catch (error) {
    item.value = null
    errorMessage.value = error instanceof Error ? error.message : '無法載入這件作品'
  } finally {
    isLoading.value = false
  }
}

function goToArtwork(id: number | null) {
  if (!id) {
    return
  }
  void router.push(`/artwork/${id}`)
}

async function copyText(text: string, hint: string, key = '') {
  if (!text) {
    return
  }
  await navigator.clipboard.writeText(text)
  copiedKey.value = key
  showToast(hint)
  window.clearTimeout(copyTimer)
  copyTimer = window.setTimeout(() => {
    copiedKey.value = ''
  }, 1600)
}

async function onDownload() {
  if (!token.value || !item.value) {
    return
  }
  try {
    await downloadArtwork(token.value, item.value)
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '下載失敗'
  }
}

async function onToggleFavorite() {
  if (!token.value || !item.value) {
    return
  }
  try {
    const updated = await toggleGalleryFavorite(token.value, item.value)
    item.value = updated
    showToast(updated.isFavorite ? '已加入收藏' : '已取消收藏')
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '收藏更新失敗'
  }
}

async function onToggleVisibility() {
  if (!token.value || !item.value) {
    return
  }
  menuOpen.value = false
  try {
    const updated = await toggleArtworkVisibility(token.value, item.value.id)
    item.value = updated
    showToast(updated.isPublic ? '已設為公開作品' : '已設為私密作品')
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '公開狀態更新失敗'
  }
}

function openMetadataEditor() {
  if (!item.value) {
    return
  }
  menuOpen.value = false
  titleDraft.value = item.value.title || ''
  tagsDraft.value = (item.value.tags || []).join(', ')
  editOpen.value = true
}

async function onSaveMetadata() {
  if (!token.value || !item.value || isSavingMeta.value) {
    return
  }
  isSavingMeta.value = true
  errorMessage.value = ''
  try {
    const tags = tagsDraft.value
      .split(/[,，\n]+/)
      .map((t) => t.trim().replace(/^#+/, ''))
      .filter(Boolean)
    const updated = await updateArtworkMetadata(token.value, item.value.id, {
      title: titleDraft.value.trim(),
      tags,
    })
    item.value = updated
    editOpen.value = false
    showToast('標題與標籤已更新')
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '更新失敗'
  } finally {
    isSavingMeta.value = false
  }
}

async function onReview(status: 'APPROVED' | 'REJECTED') {
  if (!token.value || !item.value) {
    return
  }
  menuOpen.value = false
  try {
    item.value = await reviewArtwork(token.value, item.value.id, status)
    showToast(status === 'APPROVED' ? '已核准通過' : '已退回作品')
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '審核失敗'
  }
}

async function onDelete() {
  if (!token.value || !item.value || isDeleting.value) {
    return
  }
  isDeleting.value = true
  try {
    await deleteArtwork(token.value, item.value.id)
    void router.replace('/profile')
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '刪除作品失敗'
  } finally {
    isDeleting.value = false
  }
}

function onKeydown(event: KeyboardEvent) {
  const tag = (event.target as HTMLElement | null)?.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA') {
    return
  }
  if (event.key === 'Escape') {
    if (zoomOpen.value) {
      zoomOpen.value = false
    } else if (menuOpen.value) {
      menuOpen.value = false
    }
  } else if (event.key === 'ArrowLeft' && prevId.value) {
    goToArtwork(prevId.value)
  } else if (event.key === 'ArrowRight' && nextId.value) {
    goToArtwork(nextId.value)
  }
}

document.addEventListener('keydown', onKeydown)

watch(
  () => [artworkId.value, token.value] as const,
  () => {
    void loadDetail()
  },
  { immediate: true },
)

onUnmounted(() => {
  clearOriginalPreview()
  document.removeEventListener('keydown', onKeydown)
  window.clearTimeout(toastTimer)
  window.clearTimeout(copyTimer)
})
</script>

<template>
  <div class="detail-surface">
    <div class="detail-container">
      <div class="top-crumb">
        <RouterLink class="back-link" to="/profile">← 返回個人主頁</RouterLink>
      </div>

      <div v-if="!isLoggedIn" class="state-card">
        <p>請先登入以檢視作品詳情。</p>
        <button class="ink-btn" type="button" @click="openLogin">登入</button>
      </div>

      <div v-else-if="isLoading" class="state-card">正在載入作品…</div>

      <div v-else-if="errorMessage && !item" class="state-card">
        <p class="error-text">{{ errorMessage }}</p>
        <RouterLink class="outline-btn" to="/profile">回到個人主頁</RouterLink>
      </div>

      <div v-else-if="item" class="detail-grid">
        <!-- Left Column: Crisp Artwork + Title + More Works -->
        <div class="left-column">
          <div class="stage-frame">
            <button
              v-if="prevId"
              class="nav-arrow prev"
              type="button"
              aria-label="上一張作品"
              @click="goToArtwork(prevId)"
            >
              ‹
            </button>

            <button
              class="artwork-canvas"
              type="button"
              aria-label="點擊放大檢視原圖"
              @click="zoomOpen = true"
            >
              <img :src="displaySrc" :alt="displayTitle(item)">
            </button>

            <button
              v-if="nextId"
              class="nav-arrow next"
              type="button"
              aria-label="下一張作品"
              @click="goToArtwork(nextId)"
            >
              ›
            </button>

            <span v-if="isLoadingOriginal || originalBlobUrl" class="quality-pill">
              {{ isLoadingOriginal ? '載入原圖中…' : '原圖 PNG · 點擊放大' }}
            </span>
          </div>

          <p v-if="errorMessage" class="error-inline" role="alert">{{ errorMessage }}</p>

          <section class="title-block">
            <div class="title-head">
              <div>
                <div class="title-row">
                  <h1 class="work-heading font-display">{{ displayTitle(item) }}</h1>
                  <span v-if="item.reviewStatus === 'PENDING'" class="badge pending">審核中</span>
                  <span v-else-if="item.reviewStatus === 'REJECTED'" class="badge rejected">未通過</span>
                  <span v-else class="badge" :class="item.isPublic ? 'public' : 'private'">
                    {{ item.isPublic ? '公開' : '私密' }}
                  </span>
                </div>
                <p class="publish-time">發布於 {{ formatDate(item.createdAt) }}</p>
              </div>

              <div class="minimal-actions">
                <button
                  class="icon-action"
                  type="button"
                  title="下載原始 PNG"
                  aria-label="下載原始 PNG"
                  @click="onDownload"
                >
                  ↓
                </button>
                <button
                  class="icon-action"
                  :class="{ fav: item.isFavorite }"
                  type="button"
                  :title="item.isFavorite ? '取消收藏' : '加入收藏'"
                  :aria-label="item.isFavorite ? '取消收藏' : '加入收藏'"
                  @click="onToggleFavorite"
                >
                  {{ item.isFavorite ? '♥' : '♡' }}
                </button>
                <div v-if="canManage" class="overflow-wrap">
                  <button
                    class="icon-action"
                    type="button"
                    aria-label="更多操作"
                    :aria-expanded="menuOpen"
                    @click="menuOpen = !menuOpen; confirmDelete = false"
                  >
                    ⋮
                  </button>
                  <div v-if="menuOpen" class="overflow-menu" role="menu">
                    <button type="button" role="menuitem" @click="openMetadataEditor">
                      編輯標題與標籤
                    </button>
                    <button
                      v-if="item.isOwner"
                      type="button"
                      role="menuitem"
                      @click="onToggleVisibility"
                    >
                      {{ item.isPublic ? '設為私密作品' : '設為公開作品' }}
                    </button>
                    <template v-if="isAdmin && item.reviewStatus === 'PENDING'">
                      <button type="button" role="menuitem" @click="onReview('APPROVED')">
                        核准通過審核
                      </button>
                      <button type="button" role="menuitem" @click="onReview('REJECTED')">
                        退回此作品
                      </button>
                    </template>
                    <div class="menu-divider"></div>
                    <button
                      v-if="!confirmDelete"
                      class="danger"
                      type="button"
                      role="menuitem"
                      @click="confirmDelete = true"
                    >
                      刪除作品
                    </button>
                    <button
                      v-else
                      class="danger-confirm"
                      type="button"
                      role="menuitem"
                      :disabled="isDeleting"
                      @click="onDelete"
                    >
                      {{ isDeleting ? '刪除中…' : '確認永久刪除' }}
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <div v-if="item.tags && item.tags.length > 0" class="tag-row">
              <span v-for="tag in item.tags" :key="tag" class="tag-pill">#{{ tag }}</span>
            </div>
          </section>

          <section v-if="moreWorks.length > 0" class="more-works-card">
            <div class="more-head">
              <div class="author-mini">
                <span class="mini-avatar">
                  <img
                    v-if="item.authorAvatarUrl || user?.avatarUrl"
                    :src="resolveThumbnailUrl(item.authorAvatarUrl || user?.avatarUrl)"
                    alt=""
                  >
                  <template v-else>{{ (item.authorName || user?.name || '?').slice(0, 1).toUpperCase() }}</template>
                </span>
                <span>{{ item.authorName || user?.name }}</span>
              </div>
              <RouterLink class="more-link" to="/profile">更多作品 ›</RouterLink>
            </div>
            <div class="more-strip">
              <button
                v-for="work in moreWorks"
                :key="work.id"
                class="more-thumb"
                type="button"
                @click="goToArtwork(work.id)"
              >
                <img
                  :src="resolveThumbnailUrl(work.thumbnailUrl || work.originalFileUrl)"
                  :alt="displayTitle(work)"
                  loading="lazy"
                >
              </button>
            </div>
          </section>
        </div>

        <!-- Right Column: Spacious Prompt + Collapsible Parameters -->
        <aside class="right-column">
          <form v-if="editOpen" class="side-card edit-card" @submit.prevent="onSaveMetadata">
            <h2 class="side-title">編輯標題與標籤</h2>
            <label class="field-box">
              <span>作品標題</span>
              <input v-model="titleDraft" type="text" maxlength="160" placeholder="為這幅作品取個名字">
            </label>
            <label class="field-box">
              <span>標籤（以逗號分隔）</span>
              <input v-model="tagsDraft" type="text" placeholder="例如：原創, 角色設計, 厚塗">
            </label>
            <div class="edit-actions">
              <button class="outline-btn small" type="button" @click="editOpen = false">取消</button>
              <button class="ink-btn small" type="submit" :disabled="isSavingMeta">
                {{ isSavingMeta ? '儲存中…' : '儲存' }}
              </button>
            </div>
          </form>

          <div class="side-card">
            <div class="prompt-header">
              <div class="prompt-tabs">
                <button
                  type="button"
                  :class="{ on: promptTab === 'positive' }"
                  @click="promptTab = 'positive'"
                >
                  提示詞
                </button>
                <button
                  v-if="item.negativePrompt"
                  type="button"
                  :class="{ on: promptTab === 'negative' }"
                  @click="promptTab = 'negative'"
                >
                  負向提示詞
                </button>
              </div>
              <button
                class="copy-btn"
                type="button"
                :disabled="!activePromptText"
                @click="copyText(activePromptText, '已複製提示詞', 'prompt')"
              >
                {{ copiedKey === 'prompt' ? '已複製' : '複製' }}
              </button>
            </div>

            <div class="prompt-box">
              <p v-if="activePromptText" class="prompt-text">{{ activePromptText }}</p>
              <p v-else class="prompt-empty">未解析到數據</p>
            </div>

            <button
              class="params-toggle"
              type="button"
              :aria-expanded="paramsOpen"
              @click="paramsOpen = !paramsOpen"
            >
              <span>{{ paramsOpen ? '▾ 隱藏參數' : '▸ 顯示參數' }}</span>
              <span class="params-count">{{ parameters.length }}</span>
            </button>

            <div v-if="paramsOpen" class="params-list">
              <p v-if="parameters.length === 0" class="prompt-empty">未解析到數據</p>
              <div v-for="entry in parameters" :key="entry.key" class="param-row">
                <span class="param-key">{{ entry.key }}</span>
                <ModelParamValue
                  v-if="isModelParameterKey(entry.key)"
                  :param-key="entry.key"
                  :raw-value="entry.value"
                  :all-params="parametersMap"
                  align="right"
                  @copy="(text, label) => copyText(text, label, entry.key)"
                />
                <button
                  v-else
                  class="param-val"
                  :class="{ copied: copiedKey === entry.key }"
                  type="button"
                  title="點擊複製"
                  @click="copyText(entry.value, `已複製 ${entry.key}`, entry.key)"
                >
                  {{ entry.value }}
                </button>
              </div>
            </div>
          </div>
        </aside>
      </div>
    </div>

    <!-- Click-to-Zoom Fullscreen Overlay -->
    <Teleport to="body">
      <div v-if="zoomOpen && item" class="zoom-overlay" @click="zoomOpen = false">
        <button class="zoom-close" type="button" aria-label="關閉放大檢視" @click.stop="zoomOpen = false">
          ✕
        </button>
        <img :src="displaySrc" :alt="displayTitle(item)" @click.stop>
      </div>
    </Teleport>

    <Transition name="toast-fade">
      <p v-if="toastMessage" class="toast-pill" role="status">{{ toastMessage }}</p>
    </Transition>
  </div>
</template>

<style scoped>
.detail-surface {
  --color-heading: #1e2420;
  --color-text: #262e29;
  --color-text-muted: #6b746e;
  min-height: calc(100vh - 64px);
  background: #f6f2ea;
  color: #1e2420;
}

.detail-container {
  width: min(1220px, calc(100% - 2.4rem));
  margin: 0 auto;
  padding: 1.6rem 0 4.5rem;
  display: grid;
  gap: 1.25rem;
}

.top-crumb {
  display: flex;
  align-items: center;
}

.back-link {
  color: #5c665e;
  font-size: 0.9rem;
  font-weight: 600;
  text-decoration: none;
}

.back-link:hover {
  color: #1e2420;
}

.state-card {
  display: grid;
  justify-items: center;
  gap: 1rem;
  padding: 4rem 1.5rem;
  border: 1px solid rgba(30, 36, 32, 0.1);
  border-radius: 18px;
  background: #fffdf8;
}

.error-text,
.error-inline {
  margin: 0;
  color: #a93838;
  font-size: 0.9rem;
}

.detail-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.45fr) minmax(320px, 410px);
  gap: 2.2rem;
  align-items: start;
}

/* Left Column */
.left-column {
  display: grid;
  gap: 1.5rem;
}

.stage-frame {
  position: relative;
  display: grid;
  place-items: center;
  min-height: 22rem;
  padding: 1.25rem;
  border: 1px solid rgba(30, 36, 32, 0.09);
  border-radius: 20px;
  background: #fffdf8;
  box-shadow: 0 8px 28px rgba(30, 36, 32, 0.04);
}

.artwork-canvas {
  display: block;
  max-width: 100%;
  padding: 0;
  border: 0;
  background: transparent;
  cursor: zoom-in;
}

.artwork-canvas img {
  display: block;
  max-width: 100%;
  max-height: 76vh;
  width: auto;
  height: auto;
  border-radius: 12px;
  object-fit: contain;
}

.nav-arrow {
  position: absolute;
  top: 50%;
  z-index: 2;
  display: grid;
  width: 42px;
  height: 42px;
  place-items: center;
  border: 1px solid rgba(30, 36, 32, 0.14);
  border-radius: 999px;
  background: rgba(255, 253, 248, 0.92);
  color: #1e2420;
  font-size: 1.5rem;
  line-height: 1;
  transform: translateY(-50%);
  cursor: pointer;
  box-shadow: 0 4px 14px rgba(30, 36, 32, 0.1);
  transition: background-color 160ms ease, transform 160ms ease;
}

.nav-arrow:hover {
  background: #1e2420;
  color: #fffdf8;
}

.nav-arrow.prev {
  left: 1rem;
}

.nav-arrow.next {
  right: 1rem;
}

.quality-pill {
  position: absolute;
  bottom: 0.9rem;
  left: 1rem;
  padding: 0.22rem 0.65rem;
  border-radius: 999px;
  background: rgba(30, 36, 32, 0.7);
  color: #fffdf8;
  font-size: 0.72rem;
  backdrop-filter: blur(4px);
  pointer-events: none;
}

/* Title & Minimal Actions */
.title-block {
  display: grid;
  gap: 0.8rem;
  padding: 0 0.25rem;
}

.title-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1rem;
}

.title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.65rem;
}

.work-heading {
  margin: 0;
  font-size: 1.75rem;
  font-weight: 700;
  color: #1e2420;
  line-height: 1.25;
}

.publish-time {
  margin: 0.3rem 0 0;
  font-size: 0.84rem;
  color: #778079;
}

.badge {
  padding: 0.16rem 0.6rem;
  border-radius: 999px;
  font-size: 0.74rem;
  font-weight: 700;
}

.badge.public {
  background: rgba(45, 90, 67, 0.14);
  color: #24533b;
}

.badge.private {
  background: rgba(30, 36, 32, 0.1);
  color: #4f5852;
}

.badge.pending {
  background: rgba(217, 130, 43, 0.18);
  color: #9c5812;
}

.badge.rejected {
  background: rgba(185, 72, 72, 0.16);
  color: #9e2f2f;
}

.minimal-actions {
  display: flex;
  align-items: center;
  gap: 0.45rem;
}

.icon-action {
  display: grid;
  width: 38px;
  height: 38px;
  place-items: center;
  border: 1px solid rgba(30, 36, 32, 0.14);
  border-radius: 10px;
  background: #fffdf8;
  color: #363e39;
  font-size: 1.05rem;
  cursor: pointer;
  transition: background-color 150ms ease, border-color 150ms ease, color 150ms ease;
}

.icon-action:hover {
  border-color: #1e2420;
  background: rgba(30, 36, 32, 0.05);
  color: #1e2420;
}

.icon-action.fav {
  color: #c94e5a;
}

.overflow-wrap {
  position: relative;
}

.overflow-menu {
  position: absolute;
  top: calc(100% + 6px);
  right: 0;
  z-index: 20;
  display: grid;
  min-width: 11rem;
  padding: 6px;
  border: 1px solid rgba(30, 36, 32, 0.14);
  border-radius: 14px;
  background: #fffdf8;
  box-shadow: 0 12px 30px rgba(30, 36, 32, 0.14);
}

.overflow-menu button {
  padding: 0.52rem 0.75rem;
  border: 0;
  border-radius: 9px;
  background: transparent;
  color: #1e2420;
  font: inherit;
  font-size: 0.86rem;
  font-weight: 600;
  text-align: left;
  cursor: pointer;
}

.overflow-menu button:hover {
  background: rgba(229, 185, 107, 0.25);
}

.overflow-menu button.danger {
  color: #a93838;
}

.overflow-menu button.danger-confirm {
  background: #b94848;
  color: #fff;
}

.menu-divider {
  height: 1px;
  margin: 4px 6px;
  background: rgba(30, 36, 32, 0.1);
}

.tag-row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
}

.tag-pill {
  padding: 0.24rem 0.7rem;
  border-radius: 999px;
  background: rgba(30, 36, 32, 0.07);
  color: #363e39;
  font-size: 0.84rem;
  font-weight: 500;
}

/* More Works Strip */
.more-works-card {
  display: grid;
  gap: 0.9rem;
  padding: 1.25rem 1.35rem;
  border: 1px solid rgba(30, 36, 32, 0.09);
  border-radius: 18px;
  background: #fffdf8;
}

.more-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.author-mini {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  font-weight: 700;
  font-size: 0.94rem;
}

.mini-avatar {
  display: grid;
  width: 34px;
  height: 34px;
  place-items: center;
  overflow: hidden;
  border-radius: 999px;
  background: #e5b96b;
  color: #1e2420;
  font-size: 0.82rem;
}

.mini-avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.more-link {
  color: #5c665e;
  font-size: 0.84rem;
  font-weight: 600;
  text-decoration: none;
}

.more-link:hover {
  color: #1e2420;
}

.more-strip {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(105px, 1fr));
  gap: 0.65rem;
}

.more-thumb {
  display: block;
  aspect-ratio: 1;
  overflow: hidden;
  padding: 0;
  border: 1px solid rgba(30, 36, 32, 0.08);
  border-radius: 12px;
  background: #ebe5d9;
  cursor: pointer;
}

.more-thumb img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition: transform 240ms ease;
}

.more-thumb:hover img {
  transform: scale(1.05);
}

/* Right Column */
.right-column {
  position: sticky;
  top: 5.5rem;
  display: grid;
  gap: 1.15rem;
}

.side-card {
  display: grid;
  gap: 1rem;
  padding: 1.4rem 1.5rem;
  border: 1px solid rgba(30, 36, 32, 0.1);
  border-radius: 18px;
  background: #fffdf8;
  box-shadow: 0 6px 22px rgba(30, 36, 32, 0.04);
}

.side-title {
  margin: 0;
  font-size: 1rem;
}

.prompt-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  border-bottom: 1px solid rgba(30, 36, 32, 0.08);
  padding-bottom: 0.6rem;
}

.prompt-tabs {
  display: flex;
  gap: 0.85rem;
}

.prompt-tabs button {
  padding: 0.15rem 0;
  border: 0;
  border-bottom: 2px solid transparent;
  background: transparent;
  color: #778079;
  font: inherit;
  font-size: 0.92rem;
  font-weight: 700;
  cursor: pointer;
}

.prompt-tabs button.on {
  border-bottom-color: #1e2420;
  color: #1e2420;
}

.copy-btn {
  padding: 0.28rem 0.72rem;
  border: 1px solid rgba(30, 36, 32, 0.18);
  border-radius: 8px;
  background: #fffdf8;
  color: #1e2420;
  font: inherit;
  font-size: 0.8rem;
  font-weight: 600;
  cursor: pointer;
}

.copy-btn:hover:not(:disabled) {
  background: #1e2420;
  color: #fffdf8;
}

.copy-btn:disabled {
  opacity: 0.45;
  cursor: default;
}

.prompt-box {
  max-height: 15rem;
  overflow: auto;
  padding: 0.95rem 1.05rem;
  border-radius: 12px;
  background: #f6f2ea;
  font-size: 0.9rem;
  line-height: 1.65;
  color: #262e29;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.prompt-box p {
  margin: 0;
}

.prompt-text {
  color: #1e2420;
}

.prompt-empty {
  color: #6b746e;
}

.params-toggle {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0.45rem 0.2rem;
  border: 0;
  background: transparent;
  color: #363e39;
  font: inherit;
  font-size: 0.88rem;
  font-weight: 700;
  cursor: pointer;
}

.params-toggle:hover {
  color: #1e2420;
}

.params-count {
  font-size: 0.78rem;
  color: #778079;
}

.params-list {
  display: grid;
  gap: 0.55rem;
  padding-top: 0.4rem;
  border-top: 1px solid rgba(30, 36, 32, 0.08);
}

.param-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.85rem;
  font-size: 0.84rem;
}

.param-key {
  color: #778079;
  flex: none;
}

.param-val {
  padding: 0;
  border: 0;
  background: transparent;
  color: #1e2420;
  font: inherit;
  font-weight: 600;
  text-align: right;
  overflow-wrap: anywhere;
  cursor: pointer;
  transition: color 180ms ease;
}

.param-val:hover {
  color: #9c722d;
}

.param-val.copied {
  color: #2d5a43;
}

/* Metadata Edit Card */
.field-box {
  display: grid;
  gap: 0.35rem;
  font-size: 0.82rem;
  font-weight: 600;
}

.field-box input {
  padding: 0.5rem 0.7rem;
  border: 1px solid rgba(30, 36, 32, 0.2);
  border-radius: 10px;
  background: #f6f2ea;
  color: #1e2420;
  font: inherit;
  font-weight: 400;
}

.edit-actions {
  display: flex;
  justify-content: flex-end;
  gap: 0.5rem;
}

.ink-btn,
.outline-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 36px;
  padding: 0.4rem 0.95rem;
  border-radius: 10px;
  font: inherit;
  font-size: 0.86rem;
  font-weight: 600;
  text-decoration: none;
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

.small {
  min-height: 32px;
  padding: 0.3rem 0.8rem;
  font-size: 0.82rem;
}

/* Zoom Overlay */
.zoom-overlay {
  position: fixed;
  inset: 0;
  z-index: 100;
  display: grid;
  place-items: center;
  padding: 1.5rem;
  background: rgba(12, 15, 13, 0.9);
  cursor: zoom-out;
}

.zoom-overlay img {
  max-width: 96vw;
  max-height: 94vh;
  width: auto;
  height: auto;
  object-fit: contain;
  cursor: default;
}

.zoom-close {
  position: fixed;
  top: 1.25rem;
  right: 1.25rem;
  width: 40px;
  height: 40px;
  border: 1px solid rgba(255, 255, 255, 0.25);
  border-radius: 999px;
  background: rgba(12, 15, 13, 0.72);
  color: #fff;
  font-size: 1rem;
  cursor: pointer;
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
}

.toast-fade-enter-active,
.toast-fade-leave-active {
  transition: opacity 180ms ease, transform 180ms ease;
}

.toast-fade-enter-from,
.toast-fade-leave-to {
  opacity: 0;
  transform: translateY(8px);
}

@media (max-width: 960px) {
  .detail-grid {
    grid-template-columns: 1fr;
    gap: 1.5rem;
  }

  .right-column {
    position: static;
  }
}
</style>
