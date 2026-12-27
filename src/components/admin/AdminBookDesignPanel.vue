<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import {
  listAdminCollections,
  updateBookAppearance,
  uploadBookTexture,
  type ArtworkCollection,
} from '@/api/collectionApi'
import { hardcoverAssets } from '@/data/hardcoverAssets'
import { useAuth } from '@/composables/useAuth'
import { resolveThumbnailUrl } from '@/lib/resolveThumbnailUrl'

const SPINE_COLORS = [
  { hex: '#2d5a43', name: '溫室松綠' },
  { hex: '#8d5a3c', name: '古書赭棕' },
  { hex: '#a33b4e', name: '絲絨酒紅' },
  { hex: '#2b3a4a', name: '夜讀靛藍' },
  { hex: '#9c722d', name: '燙金琥珀' },
]

const { token } = useAuth()
const collections = ref<ArtworkCollection[]>([])
const selectedId = ref<number | null>(null)
const isLoading = ref(false)
const busyPart = ref<string | null>(null)
const statusText = ref('')
const errorText = ref('')

const selected = computed(
  () => collections.value.find((item) => item.id === selectedId.value) ?? null,
)

function replaceCollection(updated: ArtworkCollection) {
  collections.value = collections.value.map((item) => (item.id === updated.id ? updated : item))
}

async function loadAll() {
  if (!token.value) {
    return
  }
  isLoading.value = true
  errorText.value = ''
  try {
    collections.value = await listAdminCollections(token.value)
    if (!selectedId.value && collections.value[0]) {
      selectedId.value = collections.value[0].id
    }
  } catch (error) {
    errorText.value = error instanceof Error ? error.message : '無法載入作品集清單'
  } finally {
    isLoading.value = false
  }
}

async function patchSelected(patch: Parameters<typeof updateBookAppearance>[2], message: string) {
  if (!token.value || !selected.value) {
    return
  }
  busyPart.value = 'meta'
  errorText.value = ''
  statusText.value = ''
  try {
    const updated = await updateBookAppearance(token.value, selected.value.id, patch)
    replaceCollection(updated)
    statusText.value = message
  } catch (error) {
    errorText.value = error instanceof Error ? error.message : '更新外觀失敗'
  } finally {
    busyPart.value = null
  }
}

async function onTextureFile(part: 'front' | 'spine' | 'back', event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.item(0)
  input.value = ''
  if (!file || !token.value || !selected.value) {
    return
  }
  busyPart.value = part
  errorText.value = ''
  statusText.value = ''
  try {
    const updated = await uploadBookTexture(token.value, selected.value.id, part, file)
    replaceCollection(updated)
    const label = part === 'front' ? '封面' : part === 'spine' ? '書脊' : '封底'
    statusText.value = `已更新${label}貼圖`
  } catch (error) {
    errorText.value = error instanceof Error ? error.message : '貼圖上傳失敗'
  } finally {
    busyPart.value = null
  }
}

onMounted(() => {
  void loadAll()
})
</script>

<template>
  <section id="book-design" class="book-design-panel">
    <div class="panel-head">
      <div>
        <p class="panel-kicker">3D Library Books</p>
        <h2>3D 書籍外觀設計</h2>
        <p class="panel-desc">
          每一本「公開」的作品集會對應到外部 3D 書櫃的一本書（無公開作品集時書架為空）。在此可自訂每本書的封面、書脊、封底貼圖與層架位置。
        </p>
      </div>
      <div class="head-actions">
        <RouterLink class="button button-secondary" to="/bookshelf-test">前往 3D 書櫃預覽 →</RouterLink>
      </div>
    </div>

    <p v-if="statusText" class="status-msg" role="status">{{ statusText }}</p>
    <p v-if="errorText" class="error-msg" role="alert">{{ errorText }}</p>

    <div v-if="isLoading" class="empty-note">正在載入作品集…</div>
    <div v-else-if="collections.length === 0" class="empty-note">
      目前還沒有任何作品集。請先到 <RouterLink to="/profile">個人主頁 → 作品集</RouterLink> 建立第一本作品集。
    </div>

    <div v-else class="designer-layout">
      <aside class="book-list">
        <button
          v-for="col in collections"
          :key="col.id"
          class="book-row"
          :class="{ active: selectedId === col.id }"
          type="button"
          @click="selectedId = col.id; statusText = ''; errorText = ''"
        >
          <span class="swatch-bar" :style="{ background: col.spineColor || '#2d5a43' }"></span>
          <div class="row-info">
            <strong>{{ col.title }}</strong>
            <span>{{ col.volumeLabel || '未設卷號' }} · {{ col.artworkCount }} 頁</span>
          </div>
          <span class="row-state" :class="col.isPublic ? 'pub' : 'priv'">
            {{ col.isPublic ? '書架公開' : '私密' }}
          </span>
        </button>
      </aside>

      <div v-if="selected" class="editor-stage">
        <div class="controls-grid">
          <div class="control-block">
            <span class="control-label">書架上架狀態</span>
            <button
              class="button button-secondary"
              type="button"
              :disabled="busyPart !== null"
              @click="patchSelected({ isPublic: !selected.isPublic }, selected.isPublic ? '已從公開書架下架' : '已上架至公開 3D 書架')"
            >
              {{ selected.isPublic ? '已公開上架（點此下架）' : '目前為私密（點此公開上架）' }}
            </button>
          </div>

          <div class="control-block">
            <span class="control-label">層架位置</span>
            <div class="seg-row">
              <button
                class="seg-btn"
                :class="{ on: selected.shelfRow === 1 }"
                type="button"
                @click="patchSelected({ shelfRow: 1 }, '已移至中層書架')"
              >
                中層
              </button>
              <button
                class="seg-btn"
                :class="{ on: selected.shelfRow === 0 }"
                type="button"
                @click="patchSelected({ shelfRow: 0 }, '已移至下層書架')"
              >
                下層
              </button>
            </div>
          </div>

          <div class="control-block">
            <span class="control-label">書脊底色（無自訂貼圖時套用）</span>
            <div class="swatches">
              <button
                v-for="c in SPINE_COLORS"
                :key="c.hex"
                class="color-dot"
                :class="{ on: selected.spineColor === c.hex }"
                type="button"
                :style="{ background: c.hex }"
                :title="c.name"
                @click="patchSelected({ spineColor: c.hex }, `已切換書脊底色：${c.name}`)"
              ></button>
            </div>
          </div>

          <div class="control-block">
            <span class="control-label">書本厚度（{{ (selected.spineWidth || 0.85).toFixed(2) }}×）</span>
            <input
              type="range"
              min="0.5"
              max="1.25"
              step="0.05"
              :value="selected.spineWidth || 0.85"
              @change="patchSelected({ spineWidth: Number(($event.target as HTMLInputElement).value) }, '已更新書本厚度')"
            >
          </div>
        </div>

        <div class="textures-grid">
          <!-- Front Cover -->
          <div class="tex-card">
            <div class="tex-head">
              <h3>封面（Front Cover）</h3>
              <button
                v-if="selected.frontCoverUrl"
                class="text-link"
                type="button"
                @click="patchSelected({ clearFrontCover: true }, '已恢復內建皮革封面')"
              >
                恢復內建預設
              </button>
              <span v-else class="preset-tag">內建預設</span>
            </div>
            <div class="tex-preview portrait">
              <img
                :src="selected.frontCoverUrl ? resolveThumbnailUrl(selected.frontCoverUrl) : encodeURI(hardcoverAssets.frontCover)"
                alt="封面預覽"
              >
            </div>
            <label class="upload-btn">
              <input type="file" accept="image/png,image/jpeg,.png,.jpg,.jpeg" @change="onTextureFile('front', $event)">
              <span>{{ busyPart === 'front' ? '上傳中…' : '更換自訂封面圖' }}</span>
            </label>
          </div>

          <!-- Spine -->
          <div class="tex-card">
            <div class="tex-head">
              <h3>書脊（Spine）</h3>
              <button
                v-if="selected.spineImageUrl"
                class="text-link"
                type="button"
                @click="patchSelected({ clearSpineImage: true }, '已恢復內建皮革書脊')"
              >
                恢復內建預設
              </button>
              <span v-else class="preset-tag">內建預設</span>
            </div>
            <div class="tex-preview spine">
              <img
                :src="selected.spineImageUrl ? resolveThumbnailUrl(selected.spineImageUrl) : encodeURI(hardcoverAssets.spine)"
                alt="書脊預覽"
              >
            </div>
            <label class="upload-btn">
              <input type="file" accept="image/png,image/jpeg,.png,.jpg,.jpeg" @change="onTextureFile('spine', $event)">
              <span>{{ busyPart === 'spine' ? '上傳中…' : '更換自訂書脊圖' }}</span>
            </label>
          </div>

          <!-- Back Cover -->
          <div class="tex-card">
            <div class="tex-head">
              <h3>封底（Back Cover）</h3>
              <button
                v-if="selected.backCoverUrl"
                class="text-link"
                type="button"
                @click="patchSelected({ clearBackCover: true }, '已恢復內建皮革封底')"
              >
                恢復內建預設
              </button>
              <span v-else class="preset-tag">內建預設</span>
            </div>
            <div class="tex-preview portrait">
              <img
                :src="selected.backCoverUrl ? resolveThumbnailUrl(selected.backCoverUrl) : encodeURI(hardcoverAssets.backCover)"
                alt="封底預覽"
              >
            </div>
            <label class="upload-btn">
              <input type="file" accept="image/png,image/jpeg,.png,.jpg,.jpeg" @change="onTextureFile('back', $event)">
              <span>{{ busyPart === 'back' ? '上傳中…' : '更換自訂封底圖' }}</span>
            </label>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.book-design-panel {
  display: grid;
  gap: 1.2rem;
  margin-top: 2rem;
  padding: 1.5rem;
  border: 1px solid var(--color-border);
  background: var(--color-background-soft);
}

.panel-head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1rem;
}

.panel-kicker {
  margin: 0 0 0.25rem;
  color: var(--color-accent);
  font-size: 0.78rem;
  letter-spacing: 0.12em;
  text-transform: uppercase;
}

.panel-head h2 {
  margin: 0 0 0.4rem;
  font-size: 1.45rem;
}

.panel-desc {
  margin: 0;
  max-width: 44rem;
  color: var(--color-text-muted);
  font-size: 0.9rem;
}

.status-msg {
  margin: 0;
  color: #e5b96b;
  font-size: 0.9rem;
}

.error-msg {
  margin: 0;
  color: #e8b4b4;
  font-size: 0.9rem;
}

.empty-note {
  padding: 2rem 1rem;
  border: 1px dashed var(--color-border);
  color: var(--color-text-muted);
  text-align: center;
}

.designer-layout {
  display: grid;
  grid-template-columns: minmax(14rem, 18rem) minmax(0, 1fr);
  gap: 1.25rem;
  align-items: start;
}

.book-list {
  display: grid;
  gap: 0.5rem;
}

.book-row {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  padding: 0.65rem 0.75rem;
  border: 1px solid var(--color-border);
  background: rgba(255, 255, 255, 0.02);
  color: var(--color-heading);
  text-align: left;
  cursor: pointer;
}

.book-row.active {
  border-color: #e5b96b;
  background: rgba(229, 185, 107, 0.1);
}

.swatch-bar {
  width: 6px;
  height: 32px;
  border-radius: 3px;
  flex: none;
}

.row-info {
  display: grid;
  min-width: 0;
  flex: 1;
}

.row-info strong,
.row-info span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.row-info strong {
  font-size: 0.92rem;
}

.row-info span {
  color: var(--color-text-muted);
  font-size: 0.76rem;
}

.row-state {
  flex: none;
  padding: 0.15rem 0.45rem;
  border-radius: 999px;
  font-size: 0.7rem;
}

.row-state.pub {
  background: rgba(45, 90, 67, 0.35);
  color: #9be0ba;
}

.row-state.priv {
  background: rgba(255, 255, 255, 0.08);
  color: var(--color-text-muted);
}

.editor-stage {
  display: grid;
  gap: 1.25rem;
}

.controls-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr));
  gap: 1rem;
  padding: 1rem;
  border: 1px solid var(--color-border);
  background: rgba(0, 0, 0, 0.22);
}

.control-block {
  display: grid;
  align-content: start;
  gap: 0.45rem;
}

.control-label {
  color: var(--color-text-muted);
  font-size: 0.78rem;
}

.seg-row {
  display: flex;
  gap: 0.4rem;
}

.seg-btn {
  padding: 0.4rem 0.85rem;
  border: 1px solid var(--color-border);
  background: transparent;
  color: var(--color-heading);
  cursor: pointer;
}

.seg-btn.on {
  border-color: #e5b96b;
  background: rgba(229, 185, 107, 0.18);
  color: #e5b96b;
}

.swatches {
  display: flex;
  gap: 0.45rem;
}

.color-dot {
  width: 24px;
  height: 24px;
  border: 2px solid transparent;
  border-radius: 999px;
  cursor: pointer;
}

.color-dot.on {
  border-color: #fff;
  box-shadow: 0 0 0 2px #e5b96b;
}

.textures-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 1rem;
}

.tex-card {
  display: grid;
  gap: 0.65rem;
  padding: 0.9rem;
  border: 1px solid var(--color-border);
  background: rgba(0, 0, 0, 0.22);
}

.tex-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.tex-head h3 {
  margin: 0;
  font-size: 0.95rem;
}

.text-link {
  padding: 0;
  border: 0;
  background: transparent;
  color: #e5b96b;
  font-size: 0.78rem;
  cursor: pointer;
}

.preset-tag {
  padding: 0.12rem 0.48rem;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.08);
  color: var(--color-text-muted);
  font-size: 0.72rem;
}

.tex-preview {
  display: grid;
  place-items: center;
  overflow: hidden;
  border: 1px solid var(--color-border);
  background: #101216;
  height: 210px;
}

.tex-preview.spine {
  width: 76px;
  margin: 0 auto;
}

.tex-preview img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.tex-fallback {
  padding: 0.5rem;
  color: var(--color-text-muted);
  font-size: 0.78rem;
  text-align: center;
}

.upload-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 36px;
  padding: 0.4rem 0.75rem;
  border: 1px solid rgba(229, 185, 107, 0.55);
  color: #e5b96b;
  font-size: 0.84rem;
  cursor: pointer;
}

.upload-btn:hover {
  background: rgba(229, 185, 107, 0.14);
}

.upload-btn input {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
}

@media (max-width: 860px) {
  .designer-layout,
  .textures-grid {
    grid-template-columns: 1fr;
  }
}
</style>
