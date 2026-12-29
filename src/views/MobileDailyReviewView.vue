<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import type { GalleryItem } from '@/api/galleryApi'
import {
  fetchDailyReview,
  resolveMobileAssetUrl,
  submitDailyReviewAction,
  type DailyReviewAction,
  type DailyReviewFilterStatus,
} from '@/api/mobileApi'
import { useAuth } from '@/composables/useAuth'

const { token, isAdmin } = useAuth()

const filter = ref<DailyReviewFilterStatus>('PENDING')
const items = ref<GalleryItem[]>([])
const pendingCount = ref(0)
const rerunCount = ref(0)
const loading = ref(false)
const acting = ref(false)
const showPrompt = ref(false)
const errorMessage = ref('')
const toastMessage = ref('')
let toastTimer: number | null = null

const currentItem = computed(() => items.value[0] ?? null)
const previewUrl = computed(() => {
  const item = currentItem.value
  if (!item) {
    return ''
  }
  return resolveMobileAssetUrl(item.thumbnailUrl || item.originalFileUrl)
})
const fullImageUrl = computed(() => {
  const item = currentItem.value
  if (!item) {
    return ''
  }
  return resolveMobileAssetUrl(item.originalFileUrl || item.thumbnailUrl)
})

function showToast(message: string) {
  toastMessage.value = message
  if (toastTimer !== null) {
    window.clearTimeout(toastTimer)
  }
  toastTimer = window.setTimeout(() => {
    toastMessage.value = ''
    toastTimer = null
  }, 2200)
}

async function loadQueue() {
  if (!token.value || !isAdmin.value) {
    return
  }
  loading.value = true
  errorMessage.value = ''
  try {
    const data = await fetchDailyReview(token.value, filter.value)
    items.value = data.items
    pendingCount.value = data.pendingCount
    rerunCount.value = data.rerunCount
    showPrompt.value = false
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '載入審圖佇列失敗'
  } finally {
    loading.value = false
  }
}

async function handleAction(action: DailyReviewAction) {
  const target = currentItem.value
  if (!target || !token.value || acting.value) {
    return
  }
  acting.value = true
  errorMessage.value = ''
  try {
    const result = await submitDailyReviewAction(token.value, target.id, action)
    pendingCount.value = result.remainingPending
    rerunCount.value = result.remainingRerun
    items.value = items.value.filter((item) => item.id !== target.id)
    showPrompt.value = false
    const label =
      action === 'APPROVE'
        ? '已通過'
        : action === 'RERUN'
          ? '已排入重跑佇列'
          : '已退回'
    showToast(`#${target.id} ${label}`)
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '送出審圖動作失敗'
  } finally {
    acting.value = false
  }
}

async function copyPrompt(text: string | null) {
  if (!text) {
    return
  }
  try {
    await navigator.clipboard.writeText(text)
    showToast('已複製 Prompt')
  } catch {
    showToast('無法存取剪貼簿')
  }
}

function skipCurrent() {
  if (items.value.length <= 1) {
    return
  }
  const [first, ...rest] = items.value
  if (first) {
    items.value = [...rest, first]
    showPrompt.value = false
  }
}

watch(filter, () => {
  void loadQueue()
})

onMounted(() => {
  void loadQueue()
})
</script>

<template>
  <section class="mobile-review-page">
    <header class="review-header">
      <div>
        <p class="eyebrow">ADMIN MOBILE</p>
        <h1 class="page-title font-display">每日審圖台</h1>
      </div>
      <button type="button" class="refresh-btn" :disabled="loading" @click="loadQueue">
        {{ loading ? '載入中…' : '重新整理' }}
      </button>
    </header>

    <div class="filter-bar" role="tablist" aria-label="審圖佇列篩選">
      <button
        type="button"
        class="filter-pill"
        :class="{ active: filter === 'PENDING' }"
        @click="filter = 'PENDING'"
      >
        待審 <span class="pill-count">{{ pendingCount }}</span>
      </button>
      <button
        type="button"
        class="filter-pill"
        :class="{ active: filter === 'RERUN' }"
        @click="filter = 'RERUN'"
      >
        重跑 <span class="pill-count">{{ rerunCount }}</span>
      </button>
      <button
        type="button"
        class="filter-pill"
        :class="{ active: filter === 'ALL' }"
        @click="filter = 'ALL'"
      >
        全部 <span class="pill-count">{{ pendingCount + rerunCount }}</span>
      </button>
    </div>

    <p v-if="errorMessage" class="error-banner" role="alert">{{ errorMessage }}</p>
    <p v-if="toastMessage" class="toast-pill" role="status">{{ toastMessage }}</p>

    <div v-if="loading && !currentItem" class="state-card">
      <p>正在讀取待審作品…</p>
    </div>

    <div v-else-if="!currentItem" class="state-card">
      <p class="state-title">目前沒有待處理的圖片</p>
      <p class="state-sub">這個佇列已經清空了，可以切換上方分頁或稍後再整理。</p>
      <button type="button" class="primary-btn" @click="loadQueue">再次檢查</button>
    </div>

    <article v-else class="review-card">
      <div class="image-stage">
        <img
          :src="previewUrl"
          :alt="currentItem.title || currentItem.fileName || `作品 #${currentItem.id}`"
          class="preview-image"
        />
        <span class="queue-badge">剩餘 {{ items.length }} 張</span>
        <span class="status-badge">{{ currentItem.reviewStatus }}</span>
        <a
          v-if="fullImageUrl"
          :href="fullImageUrl"
          target="_blank"
          rel="noopener noreferrer"
          class="open-original"
        >
          原圖
        </a>
      </div>

      <div class="card-meta">
        <div class="meta-top">
          <h2 class="work-title">
            {{ currentItem.title || currentItem.fileName || `作品 #${currentItem.id}` }}
          </h2>
          <button
            v-if="items.length > 1"
            type="button"
            class="skip-btn"
            :disabled="acting"
            @click="skipCurrent"
          >
            先跳過 →
          </button>
        </div>

        <p class="meta-line">
          <span>#{{ currentItem.id }}</span>
          <span v-if="currentItem.authorName">· {{ currentItem.authorName }}</span>
          <span v-if="currentItem.width && currentItem.height">
            · {{ currentItem.width }}×{{ currentItem.height }}
          </span>
          <span v-if="currentItem.sourceTool">· {{ currentItem.sourceTool }}</span>
        </p>

        <div v-if="currentItem.tags?.length" class="tag-row">
          <span v-for="tag in currentItem.tags.slice(0, 8)" :key="tag" class="tag-chip">
            {{ tag }}
          </span>
        </div>

        <div v-if="currentItem.positivePrompt || currentItem.negativePrompt" class="prompt-section">
          <div class="prompt-actions">
            <button type="button" class="text-btn" @click="showPrompt = !showPrompt">
              {{ showPrompt ? '收起 Prompt' : '展開 Prompt' }}
            </button>
            <button
              v-if="currentItem.positivePrompt"
              type="button"
              class="text-btn"
              @click="copyPrompt(currentItem.positivePrompt)"
            >
              複製正向詞
            </button>
          </div>
          <div v-if="showPrompt" class="prompt-box">
            <p v-if="currentItem.positivePrompt" class="prompt-text">
              <strong>Positive:</strong> {{ currentItem.positivePrompt }}
            </p>
            <p v-if="currentItem.negativePrompt" class="prompt-text muted">
              <strong>Negative:</strong> {{ currentItem.negativePrompt }}
            </p>
          </div>
        </div>
      </div>

      <div class="action-bar">
        <button
          type="button"
          class="action-btn reject"
          :disabled="acting"
          @click="handleAction('REJECT')"
        >
          退回
        </button>
        <button
          type="button"
          class="action-btn rerun"
          :disabled="acting"
          @click="handleAction('RERUN')"
        >
          重跑
        </button>
        <button
          type="button"
          class="action-btn approve"
          :disabled="acting"
          @click="handleAction('APPROVE')"
        >
          通過
        </button>
      </div>
    </article>
  </section>
</template>

<style scoped>
.mobile-review-page {
  max-width: 560px;
  margin: 0 auto;
  padding: 1rem 1rem calc(5.5rem + env(safe-area-inset-bottom, 0px));
  color: var(--ink-dark, #1e2420);
}

.review-header {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 0.75rem;
  margin-bottom: 0.9rem;
}

.eyebrow {
  margin: 0;
  font-size: 0.7rem;
  letter-spacing: 0.14em;
  color: var(--ink-muted, #5c665e);
}

.page-title {
  margin: 0.15rem 0 0;
  font-size: 1.65rem;
  line-height: 1.15;
}

.refresh-btn {
  min-height: 40px;
  padding: 0 0.9rem;
  border-radius: 999px;
  border: 1px solid rgba(30, 36, 32, 0.16);
  background: rgba(255, 255, 255, 0.75);
  color: var(--ink-dark, #1e2420);
  font-size: 0.85rem;
  cursor: pointer;
}

.refresh-btn:disabled {
  opacity: 0.55;
}

.filter-bar {
  display: flex;
  gap: 0.5rem;
  margin-bottom: 0.9rem;
}

.filter-pill {
  flex: 1;
  min-height: 40px;
  border-radius: 999px;
  border: 1px solid rgba(30, 36, 32, 0.12);
  background: var(--paper-aged, #e6dfd1);
  color: var(--ink-dark, #1e2420);
  font-size: 0.88rem;
  font-weight: 500;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.35rem;
  cursor: pointer;
}

.filter-pill.active {
  background: var(--ink-dark, #1e2420);
  color: var(--paper-cream, #f3efe6);
  border-color: var(--ink-dark, #1e2420);
}

.pill-count {
  font-size: 0.76rem;
  opacity: 0.85;
}

.error-banner {
  margin: 0 0 0.85rem;
  padding: 0.7rem 0.9rem;
  border-radius: 12px;
  background: rgba(180, 48, 48, 0.1);
  color: #8c2323;
  font-size: 0.88rem;
}

.toast-pill {
  position: fixed;
  left: 50%;
  bottom: calc(5.2rem + env(safe-area-inset-bottom, 0px));
  transform: translateX(-50%);
  z-index: 70;
  margin: 0;
  padding: 0.55rem 1.05rem;
  border-radius: 999px;
  background: rgba(30, 36, 32, 0.92);
  color: #f3efe6;
  font-size: 0.85rem;
  box-shadow: 0 8px 20px rgba(0, 0, 0, 0.18);
}

.state-card {
  padding: 2.5rem 1.25rem;
  border-radius: 20px;
  background: rgba(255, 255, 255, 0.72);
  border: 1px solid rgba(30, 36, 32, 0.1);
  text-align: center;
}

.state-title {
  margin: 0;
  font-size: 1.05rem;
  font-weight: 600;
}

.state-sub {
  margin: 0.45rem 0 1.1rem;
  font-size: 0.88rem;
  color: var(--ink-muted, #5c665e);
}

.primary-btn {
  min-height: 44px;
  padding: 0 1.25rem;
  border-radius: 999px;
  border: none;
  background: var(--botanical-emerald, #2d5a43);
  color: #f3efe6;
  font-weight: 600;
  cursor: pointer;
}

.review-card {
  border-radius: 22px;
  overflow: hidden;
  background: rgba(255, 255, 255, 0.84);
  border: 1px solid rgba(30, 36, 32, 0.1);
  box-shadow: 0 10px 28px rgba(30, 36, 32, 0.08);
}

.image-stage {
  position: relative;
  background: #171c19;
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 320px;
  max-height: 58vh;
}

.preview-image {
  width: 100%;
  max-height: 58vh;
  object-fit: contain;
  display: block;
}

.queue-badge,
.status-badge,
.open-original {
  position: absolute;
  padding: 0.3rem 0.65rem;
  border-radius: 999px;
  font-size: 0.75rem;
  background: rgba(15, 23, 19, 0.72);
  color: #f3efe6;
  backdrop-filter: blur(6px);
}

.queue-badge {
  top: 0.75rem;
  left: 0.75rem;
}

.status-badge {
  top: 0.75rem;
  right: 0.75rem;
}

.open-original {
  right: 0.75rem;
  bottom: 0.75rem;
  text-decoration: none;
}

.card-meta {
  padding: 0.95rem 1rem 0.75rem;
}

.meta-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.work-title {
  margin: 0;
  font-size: 1.02rem;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.skip-btn {
  flex-shrink: 0;
  border: none;
  background: transparent;
  color: var(--ink-muted, #5c665e);
  font-size: 0.84rem;
  padding: 0.35rem 0.4rem;
  cursor: pointer;
}

.meta-line {
  margin: 0.3rem 0 0;
  font-size: 0.8rem;
  color: var(--ink-muted, #5c665e);
  display: flex;
  flex-wrap: wrap;
  gap: 0.3rem;
}

.tag-row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
  margin-top: 0.65rem;
}

.tag-chip {
  padding: 0.2rem 0.55rem;
  border-radius: 999px;
  background: var(--paper-aged, #e6dfd1);
  font-size: 0.75rem;
  color: var(--ink-dark, #1e2420);
}

.prompt-section {
  margin-top: 0.7rem;
}

.prompt-actions {
  display: flex;
  gap: 0.9rem;
}

.text-btn {
  border: none;
  background: transparent;
  padding: 0.25rem 0;
  color: var(--botanical-emerald, #2d5a43);
  font-size: 0.84rem;
  font-weight: 600;
  cursor: pointer;
}

.prompt-box {
  margin-top: 0.5rem;
  padding: 0.7rem 0.8rem;
  border-radius: 12px;
  background: var(--paper-cream, #f3efe6);
  max-height: 180px;
  overflow-y: auto;
}

.prompt-text {
  margin: 0;
  font-size: 0.8rem;
  line-height: 1.45;
  word-break: break-word;
}

.prompt-text.muted {
  margin-top: 0.45rem;
  color: var(--ink-muted, #5c665e);
}

.action-bar {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 0.6rem;
  padding: 0.85rem 1rem 1rem;
  border-top: 1px solid rgba(30, 36, 32, 0.08);
}

.action-btn {
  min-height: 48px;
  border-radius: 14px;
  border: none;
  font-size: 0.96rem;
  font-weight: 700;
  cursor: pointer;
  transition: transform 120ms ease, opacity 120ms ease;
}

.action-btn:active:not(:disabled) {
  transform: scale(0.97);
}

.action-btn:disabled {
  opacity: 0.5;
}

.action-btn.reject {
  background: #f5e2e0;
  color: #8f2a24;
}

.action-btn.rerun {
  background: var(--sunlight-gold, #e5b96b);
  color: #1e2420;
}

.action-btn.approve {
  background: var(--botanical-emerald, #2d5a43);
  color: #f3efe6;
}
</style>
