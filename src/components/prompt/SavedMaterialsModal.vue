<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import LibraryThumb from '@/components/prompt/LibraryThumb.vue'
import { resolveThumbnailUrl } from '@/lib/resolveThumbnailUrl'

export type SavedMaterialItem = {
  id: string
  categoryId: string
  categoryLabel: string
  name: string
  subtitle: string
  thumb: string | null
  joined: boolean
  folderIds: number[]
}

export type SavedCategoryTab = {
  id: string
  label: string
  count: number
}

export type SavedFolderChip = {
  id: number
  categoryId: string
  name: string
  color: string
  count: number
}

export type PickedSummaryItem = {
  key: string
  label: string
  kindLabel: string
  thumb: string | null
  muted?: boolean
}

const props = defineProps<{
  items: SavedMaterialItem[]
  tabs: SavedCategoryTab[]
  folders: SavedFolderChip[]
  picked: PickedSummaryItem[]
  loading?: boolean
}>()

const emit = defineEmits<{
  close: []
  select: [item: SavedMaterialItem, event?: Event]
  removeFavorite: [item: SavedMaterialItem]
  removePicked: [key: string]
}>()

const activeCategory = ref<string>('all')
const activeFolderId = ref<number>(0)
const query = ref('')

watch(activeCategory, () => {
  activeFolderId.value = 0
})

const currentFolders = computed(() => {
  if (activeCategory.value === 'all') {
    return []
  }
  return props.folders.filter((f) => f.categoryId === activeCategory.value)
})

const filteredItems = computed(() => {
  const needle = query.value.trim().toLowerCase()
  return props.items.filter((item) => {
    if (activeCategory.value !== 'all' && item.categoryId !== activeCategory.value) {
      return false
    }
    if (activeFolderId.value && !item.folderIds.includes(activeFolderId.value)) {
      return false
    }
    if (!needle) {
      return true
    }
    return `${item.name} ${item.subtitle} ${item.categoryLabel}`.toLowerCase().includes(needle)
  })
})

function thumbFor(url: string | null) {
  return url ? resolveThumbnailUrl(url) : ''
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    emit('close')
  }
}

onMounted(() => {
  window.addEventListener('keydown', onKeydown)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
})
</script>

<template>
  <div class="fav-backdrop" role="dialog" aria-modal="true" aria-label="收藏素材庫" @click.self="emit('close')">
    <section class="fav-modal">
      <header class="fav-head">
        <div class="fav-head-left">
          <h2>收藏素材庫</h2>
          <div class="fav-search">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="11" cy="11" r="7" />
              <path d="M20 20l-3.5-3.5" />
            </svg>
            <input
              v-model="query"
              type="search"
              placeholder="搜尋收藏的畫師、角色或提示詞…"
            >
          </div>
        </div>
        <button type="button" class="fav-close" aria-label="關閉" @click="emit('close')">×</button>
      </header>

      <div class="fav-layout">
        <div class="fav-main">
          <div class="fav-tabs" role="tablist" aria-label="收藏種類">
            <button
              type="button"
              role="tab"
              :class="{ on: activeCategory === 'all' }"
              :aria-selected="activeCategory === 'all'"
              @click="activeCategory = 'all'"
            >
              全部 <em>{{ items.length }}</em>
            </button>
            <button
              v-for="tab in tabs"
              :key="tab.id"
              type="button"
              role="tab"
              :class="{ on: activeCategory === tab.id }"
              :aria-selected="activeCategory === tab.id"
              @click="activeCategory = tab.id"
            >
              {{ tab.label }} <em>{{ tab.count }}</em>
            </button>
          </div>

          <div v-if="currentFolders.length" class="fav-folders" role="group" aria-label="自訂分類">
            <button
              type="button"
              :class="{ on: activeFolderId === 0 }"
              @click="activeFolderId = 0"
            >
              全部收藏
            </button>
            <button
              v-for="folder in currentFolders"
              :key="folder.id"
              type="button"
              :class="{ on: activeFolderId === folder.id }"
              @click="activeFolderId = folder.id"
            >
              <i class="folder-dot" :style="{ background: folder.color }"></i>
              <span>{{ folder.name }}</span>
              <em>{{ folder.count }}</em>
            </button>
          </div>

          <div class="fav-grid-wrap">
            <p v-if="loading && !items.length" class="fav-empty">正在載入收藏…</p>
            <p v-else-if="!filteredItems.length" class="fav-empty">
              {{ query.trim() ? '找不到符合的收藏項目。' : '這個分類還沒有收藏任何素材。' }}
            </p>
            <div v-else class="fav-grid">
              <article
                v-for="item in filteredItems"
                :key="item.id"
                class="fav-card"
                :class="{ joined: item.joined }"
                @click="emit('select', item, $event)"
              >
                <div class="fav-thumb">
                  <LibraryThumb
                    :src="thumbFor(item.thumb)"
                    :alt="item.name"
                    :subtitle="item.name"
                  />
                  <span v-if="activeCategory === 'all'" class="fav-kind">{{ item.categoryLabel }}</span>
                  <span v-if="item.joined" class="fav-check">✓ 已加入</span>
                  <button
                    type="button"
                    class="fav-unfav"
                    title="移除收藏"
                    aria-label="移除收藏"
                    @click.stop="emit('removeFavorite', item)"
                  >
                    ×
                  </button>
                </div>
                <div class="fav-meta">
                  <strong :title="item.name">{{ item.name }}</strong>
                  <span v-if="item.subtitle" :title="item.subtitle">{{ item.subtitle }}</span>
                </div>
              </article>
            </div>
          </div>
        </div>

        <aside class="fav-side" aria-label="已加入 Prompt">
          <div class="side-head">
            <strong>已加入 Prompt</strong>
            <span>{{ picked.length }} 項</span>
          </div>

          <div class="side-list">
            <p v-if="!picked.length" class="side-empty">點選左側卡片即可加入 Prompt</p>
            <div
              v-for="entry in picked"
              :key="entry.key"
              class="side-item"
              :class="{ muted: entry.muted }"
            >
              <img v-if="thumbFor(entry.thumb)" :src="thumbFor(entry.thumb)" alt="" />
              <span v-else class="side-fallback"></span>
              <div class="side-info">
                <strong :title="entry.label">{{ entry.label }}</strong>
                <small>{{ entry.kindLabel }}</small>
              </div>
              <button
                type="button"
                class="side-rm"
                aria-label="移除"
                @click="emit('removePicked', entry.key)"
              >
                ×
              </button>
            </div>
          </div>

          <footer class="side-foot">
            <button type="button" class="fav-confirm" @click="emit('close')">
              確認選擇
            </button>
          </footer>
        </aside>
      </div>
    </section>
  </div>
</template>

<style scoped>
.fav-backdrop {
  position: fixed;
  inset: 0;
  z-index: 48;
  display: grid;
  place-items: center;
  padding: 16px;
  background: rgba(18, 20, 18, 0.56);
  backdrop-filter: blur(4px);
}

.fav-modal {
  width: min(1160px, 100%);
  height: min(82vh, 760px);
  display: flex;
  flex-direction: column;
  border: 1px solid #d6c4a8;
  border-radius: 18px;
  background: #fff8ee;
  color: #1e2420;
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.28);
  overflow: hidden;
}

.fav-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 18px;
  border-bottom: 1px solid #e7dac5;
}

.fav-head-left {
  display: flex;
  flex: 1;
  align-items: center;
  gap: 14px;
  min-width: 0;
}

.fav-head h2 {
  margin: 0;
  flex: none;
  font-size: 18px;
  font-weight: 700;
}

.fav-search {
  position: relative;
  display: flex;
  align-items: center;
  width: min(360px, 100%);
}

.fav-search svg {
  position: absolute;
  left: 11px;
  width: 15px;
  height: 15px;
  fill: none;
  stroke: #7c7161;
  stroke-width: 2;
  stroke-linecap: round;
  pointer-events: none;
}

.fav-search input {
  width: 100%;
  height: 34px;
  padding: 0 12px 0 34px;
  border: 1px solid #d6c4a8;
  border-radius: 999px;
  background: #fffdf8;
  color: #1e2420;
  font: inherit;
  font-size: 13px;
}

.fav-close {
  width: 32px;
  height: 32px;
  border: 1px solid #d6c4a8;
  border-radius: 999px;
  background: #fffdf8;
  color: #4b4339;
  font-size: 18px;
  line-height: 1;
  cursor: pointer;
}

.fav-close:hover {
  background: #f4ead9;
}

.fav-layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 268px;
  min-height: 0;
  flex: 1;
}

.fav-main {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  padding: 12px 16px 16px;
  border-right: 1px solid #e7dac5;
}

.fav-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding-bottom: 10px;
  border-bottom: 1px solid #efe5d5;
}

.fav-tabs button {
  height: 32px;
  padding: 0 12px;
  border: 1px solid transparent;
  border-radius: 999px;
  background: transparent;
  color: #5b5347;
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}

.fav-tabs button:hover {
  background: #f4ead9;
}

.fav-tabs button.on {
  border-color: #d29f46;
  background: #fbf0d8;
  color: #1e2420;
}

.fav-tabs em {
  font-style: normal;
  font-size: 12px;
  color: #7c7161;
  margin-left: 2px;
}

.fav-folders {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding: 10px 0 4px;
}

.fav-folders button {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 28px;
  padding: 0 11px;
  border: 1px solid #dfd1bc;
  border-radius: 999px;
  background: #fffdf8;
  color: #4b4339;
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}

.fav-folders button.on {
  border-color: #c9963d;
  background: #e5b96b;
  color: #1e2420;
  font-weight: 700;
}

.fav-folders em {
  font-style: normal;
  opacity: 0.75;
}

.folder-dot {
  width: 8px;
  height: 8px;
  border-radius: 999px;
}

.fav-grid-wrap {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding-top: 12px;
}

.fav-empty {
  margin: 48px 0;
  text-align: center;
  color: #7c7161;
  font-size: 14px;
}

.fav-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(146px, 1fr));
  gap: 12px;
  padding-right: 4px;
}

.fav-card {
  display: flex;
  flex-direction: column;
  border: 1px solid #e3d5bf;
  border-radius: 12px;
  background: #fffdf8;
  overflow: hidden;
  cursor: pointer;
  transition: transform 120ms ease, border-color 120ms ease, box-shadow 120ms ease;
}

.fav-card:hover {
  transform: translateY(-2px);
  border-color: #c9963d;
}

.fav-card.joined {
  border-color: #c9963d;
  box-shadow: 0 0 0 2px rgba(229, 185, 107, 0.45);
}

.fav-thumb {
  position: relative;
  aspect-ratio: 3 / 4;
  background: #efe6d6;
  overflow: hidden;
}

.fav-kind {
  position: absolute;
  top: 6px;
  left: 6px;
  padding: 2px 7px;
  border-radius: 999px;
  background: rgba(30, 36, 32, 0.72);
  color: #fff8ee;
  font-size: 11px;
  font-weight: 600;
}

.fav-check {
  position: absolute;
  bottom: 6px;
  left: 6px;
  padding: 2px 8px;
  border-radius: 999px;
  background: #e5b96b;
  color: #1e2420;
  font-size: 11px;
  font-weight: 700;
}

.fav-unfav {
  position: absolute;
  top: 6px;
  right: 6px;
  width: 24px;
  height: 24px;
  display: grid;
  place-items: center;
  border: 0;
  border-radius: 999px;
  background: rgba(17, 17, 17, 0.52);
  color: #fff;
  font-size: 14px;
  opacity: 0;
  cursor: pointer;
  transition: opacity 120ms ease, background 120ms ease;
}

.fav-card:hover .fav-unfav {
  opacity: 1;
}

.fav-unfav:hover {
  background: #b42318;
}

.fav-meta {
  padding: 8px 10px;
  display: grid;
  gap: 2px;
}

.fav-meta strong {
  font-size: 13px;
  font-weight: 700;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.fav-meta span {
  font-size: 11px;
  color: #7c7161;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.fav-side {
  display: flex;
  flex-direction: column;
  min-height: 0;
  background: #faf2e4;
}

.side-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 14px;
  border-bottom: 1px solid #e7dac5;
  font-size: 13px;
}

.side-head span {
  color: #7c7161;
}

.side-list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.side-empty {
  margin: 28px 0;
  text-align: center;
  font-size: 13px;
  color: #7c7161;
}

.side-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 8px;
  border: 1px solid #e3d5bf;
  border-radius: 10px;
  background: #fffdf8;
}

.side-item.muted {
  opacity: 0.5;
}

.side-item img,
.side-fallback {
  width: 34px;
  height: 34px;
  flex: none;
  border-radius: 8px;
  object-fit: cover;
  background: #efe6d6;
}

.side-info {
  min-width: 0;
  flex: 1;
  display: grid;
}

.side-info strong {
  font-size: 13px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.side-info small {
  font-size: 11px;
  color: #7c7161;
}

.side-rm {
  width: 24px;
  height: 24px;
  flex: none;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: #7c7161;
  font-size: 15px;
  cursor: pointer;
}

.side-rm:hover {
  background: #efe5d5;
  color: #1e2420;
}

.side-foot {
  padding: 12px;
  border-top: 1px solid #e7dac5;
}

.fav-confirm {
  width: 100%;
  height: 38px;
  border: 1px solid #b9852b;
  border-radius: 10px;
  background: linear-gradient(180deg, #f0d188 0%, #dfa847 100%);
  color: #1e2420;
  font: inherit;
  font-size: 14px;
  font-weight: 700;
  cursor: pointer;
}

.fav-confirm:hover {
  background: linear-gradient(180deg, #f4d896 0%, #e4b155 100%);
}

@media (max-width: 820px) {
  .fav-layout {
    grid-template-columns: 1fr;
  }

  .fav-main {
    border-right: 0;
  }

  .fav-side {
    display: none;
  }
}
</style>
