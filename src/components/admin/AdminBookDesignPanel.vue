<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import {
  createBookCoverPreset,
  deleteBookCoverPreset,
  listAdminBookCoverPresets,
  listAdminCollections,
  updateBookAppearance,
  updateBookCoverPreset,
  uploadBookCoverPresetTexture,
  uploadBookTexture,
  type ArtworkCollection,
  type BookCoverPreset,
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

const PROMPT_STYLE_PRESETS = [
  {
    label: '歐式古董皮革',
    surface: 'aged dark chestnut leather surface, ornate gold foil corner filigree border, subtle blind-debossed frame',
    background: 'deep warm walnut brown background, subtle parchment wear',
  },
  {
    label: '溫室植物標本',
    surface: 'emerald linen bookcloth texture, delicate botanical gold leaf border, pressed fern motif',
    background: 'dark conservatory pine green background, matte woven fabric grain',
  },
  {
    label: '夜讀燙金星象',
    surface: 'midnight navy velvet hardcover texture, celestial astrolabe and brass constellation frame',
    background: 'deep indigo starry dusk background, fine antique paper texture',
  },
  {
    label: '絲絨酒紅典藏',
    surface: 'burgundy velvet hardcover board, baroque gold embossed corner ornaments, classic archival frame',
    background: 'rich crimson wine red background, soft fabric sheen',
  },
  {
    label: '和風布面手帖',
    surface: 'traditional Japanese indigo woven linen texture, minimalist gold cloud line border, subtle washi fiber',
    background: 'soft Prussian blue and silver-flecked handmade paper background',
  },
]

const PART_SPECS = {
  front: {
    label: '封面／封底（Front & Back Cover）',
    size: '1024 × 1536（2:3 直式）',
    ratio: '2:3',
    framing: 'flat orthographic front view of a single hardcover book front cover texture, full bleed edge-to-edge, clean blank center panel for title',
  },
  spine: {
    label: '書脊（Spine）',
    size: '512 × 2048（1:4 細長直式）',
    ratio: '1:4',
    framing: 'flat orthographic front view of a vertical hardcover book spine texture, five horizontal raised leather bands, symmetrical gold ornamental dividers, full bleed edge-to-edge',
  },
  page: {
    label: '內頁紙張（Inner Page）',
    size: '1024 × 1536（2:3 直式）',
    ratio: '2:3',
    framing: 'seamless flat top-down scan of a completely blank antique book paper texture, subtle natural paper fibers, uniform soft lighting, no text, no borders',
  },
} as const

const NEGATIVE_PROMPT_SAMPLE =
  'text, letters, typography, watermark, signature, 3d perspective, angled book, hands, table, shadows outside border, mockup, blurry, lowres'

const router = useRouter()
const { token } = useAuth()

const activeTab = ref<'presets' | 'books'>('presets')
const presets = ref<BookCoverPreset[]>([])
const collections = ref<ArtworkCollection[]>([])
const selectedPresetId = ref<number | null>(null)
const selectedBookId = ref<number | null>(null)

const isLoading = ref(false)
const busyPart = ref<string | null>(null)
const statusText = ref('')
const errorText = ref('')

// 新增書皮表單
const createOpen = ref(false)
const newName = ref('')
const newThemeTag = ref('')
const newDescription = ref('')
const newSpineColor = ref('#2d5a43')
const newEnabled = ref(true)

// 編輯選中書皮中繼欄位
const editName = ref('')
const editThemeTag = ref('')
const editDescription = ref('')
const editPromptTemplate = ref('')

// Prompt 生成範例格式器
const promptPart = ref<'front' | 'spine' | 'page'>('front')
const promptSurface = ref(PROMPT_STYLE_PRESETS[0]!.surface)
const promptBackground = ref(PROMPT_STYLE_PRESETS[0]!.background)
const promptExtra = ref('')
const copiedKey = ref('')

const selectedPreset = computed(
  () => presets.value.find((item) => item.id === selectedPresetId.value) ?? null,
)

const selectedBook = computed(
  () => collections.value.find((item) => item.id === selectedBookId.value) ?? null,
)

const generatedPrompt = computed(() => {
  const spec = PART_SPECS[promptPart.value]
  const segments = [
    spec.framing,
    promptSurface.value.trim(),
    promptBackground.value.trim(),
    promptExtra.value.trim(),
    `even flat studio lighting, seamless high-detail bookbinding texture map, no text, no watermark, aspect ratio ${spec.ratio}`,
  ].filter(Boolean)
  return segments.join(', ')
})

watch(selectedPreset, (preset) => {
  if (!preset) {
    editName.value = ''
    editThemeTag.value = ''
    editDescription.value = ''
    editPromptTemplate.value = ''
    return
  }
  editName.value = preset.name
  editThemeTag.value = preset.themeTag ?? ''
  editDescription.value = preset.description ?? ''
  editPromptTemplate.value = preset.promptTemplate ?? ''
})

function resolvePresetImage(url: string | null | undefined, fallback: string): string {
  if (!url) {
    return encodeURI(fallback)
  }
  if (url.startsWith('/conservatory/')) {
    return encodeURI(url)
  }
  return resolveThumbnailUrl(url)
}

function replacePreset(updated: BookCoverPreset) {
  presets.value = presets.value.map((item) => (item.id === updated.id ? updated : item))
}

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
    const [presetList, colList] = await Promise.all([
      listAdminBookCoverPresets(token.value),
      listAdminCollections(token.value),
    ])
    presets.value = presetList
    collections.value = colList
    if (!selectedPresetId.value && presetList[0]) {
      selectedPresetId.value = presetList[0].id
    }
    if (!selectedBookId.value && colList[0]) {
      selectedBookId.value = colList[0].id
    }
  } catch (error) {
    errorText.value = error instanceof Error ? error.message : '無法載入書籍外觀資料'
  } finally {
    isLoading.value = false
  }
}

async function onCreatePreset() {
  if (!token.value) return
  const trimmed = newName.value.trim()
  if (!trimmed) {
    errorText.value = '請輸入書皮主題名稱（例如：歐式古董精裝書）'
    return
  }
  busyPart.value = 'create-preset'
  errorText.value = ''
  statusText.value = ''
  try {
    const created = await createBookCoverPreset(token.value, {
      name: trimmed,
      themeTag: newThemeTag.value.trim() || undefined,
      description: newDescription.value.trim() || undefined,
      spineColor: newSpineColor.value,
      promptTemplate: generatedPrompt.value,
      enabled: newEnabled.value,
    })
    presets.value = [...presets.value, created]
    selectedPresetId.value = created.id
    createOpen.value = false
    newName.value = ''
    newThemeTag.value = ''
    newDescription.value = ''
    statusText.value = `已新增書皮外觀「${created.name}」，現在可以為它上傳封面／封底、書脊與內頁紙張貼圖`
  } catch (error) {
    errorText.value = error instanceof Error ? error.message : '新增書皮外觀失敗'
  } finally {
    busyPart.value = null
  }
}

async function savePresetMeta() {
  if (!token.value || !selectedPreset.value) return
  const trimmed = editName.value.trim()
  if (!trimmed) {
    errorText.value = '書皮主題名稱不可為空'
    return
  }
  busyPart.value = 'preset-meta'
  errorText.value = ''
  statusText.value = ''
  try {
    const updated = await updateBookCoverPreset(token.value, selectedPreset.value.id, {
      name: trimmed,
      themeTag: editThemeTag.value.trim(),
      description: editDescription.value.trim(),
      promptTemplate: editPromptTemplate.value.trim(),
    })
    replacePreset(updated)
    statusText.value = `已儲存書皮「${updated.name}」的設定`
  } catch (error) {
    errorText.value = error instanceof Error ? error.message : '更新書皮設定失敗'
  } finally {
    busyPart.value = null
  }
}

async function patchPreset(patch: Parameters<typeof updateBookCoverPreset>[2], message: string) {
  if (!token.value || !selectedPreset.value) return
  busyPart.value = 'preset-meta'
  errorText.value = ''
  statusText.value = ''
  try {
    const updated = await updateBookCoverPreset(token.value, selectedPreset.value.id, patch)
    replacePreset(updated)
    statusText.value = message
  } catch (error) {
    errorText.value = error instanceof Error ? error.message : '更新書皮失敗'
  } finally {
    busyPart.value = null
  }
}

async function onPresetTextureFile(part: 'front' | 'spine' | 'page', event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.item(0)
  input.value = ''
  if (!file || !token.value || !selectedPreset.value) return
  busyPart.value = `preset-${part}`
  errorText.value = ''
  statusText.value = ''
  try {
    const updated = await uploadBookCoverPresetTexture(token.value, selectedPreset.value.id, part, file)
    replacePreset(updated)
    const label = part === 'front' ? '封面／封底' : part === 'spine' ? '書脊' : '內頁紙張'
    statusText.value = `已更新「${updated.name}」的${label}貼圖`
  } catch (error) {
    errorText.value = error instanceof Error ? error.message : '貼圖上傳失敗'
  } finally {
    busyPart.value = null
  }
}

async function onDeletePreset() {
  if (!token.value || !selectedPreset.value || selectedPreset.value.builtIn) return
  const target = selectedPreset.value
  if (!window.confirm(`確定要刪除書皮「${target.name}」嗎？`)) {
    return
  }
  busyPart.value = 'delete-preset'
  errorText.value = ''
  statusText.value = ''
  try {
    await deleteBookCoverPreset(token.value, target.id)
    presets.value = presets.value.filter((item) => item.id !== target.id)
    selectedPresetId.value = presets.value[0]?.id ?? null
    statusText.value = `已刪除書皮「${target.name}」`
  } catch (error) {
    errorText.value = error instanceof Error ? error.message : '刪除書皮失敗'
  } finally {
    busyPart.value = null
  }
}

function applyStylePreset(style: (typeof PROMPT_STYLE_PRESETS)[number]) {
  promptSurface.value = style.surface
  promptBackground.value = style.background
}

async function copyText(key: string, text: string) {
  try {
    await navigator.clipboard.writeText(text)
    copiedKey.value = key
    window.setTimeout(() => {
      if (copiedKey.value === key) copiedKey.value = ''
    }, 1600)
  } catch {
    errorText.value = '無法存取剪貼簿，請手動複製'
  }
}

async function saveGeneratedPromptToPreset() {
  if (!selectedPreset.value) return
  editPromptTemplate.value = generatedPrompt.value
  await patchPreset({ promptTemplate: generatedPrompt.value }, `已將目前 Prompt 範本存回「${selectedPreset.value.name}」`)
}

function openInStudio(target: 'pixai' | 'comfyui') {
  void router.push({
    path: target === 'pixai' ? '/admin/pixai' : '/admin/comfyui',
    query: {
      prompt: generatedPrompt.value,
      negative: NEGATIVE_PROMPT_SAMPLE,
    },
  })
}

async function patchSelectedBook(patch: Parameters<typeof updateBookAppearance>[2], message: string) {
  if (!token.value || !selectedBook.value) return
  busyPart.value = 'book-meta'
  errorText.value = ''
  statusText.value = ''
  try {
    const updated = await updateBookAppearance(token.value, selectedBook.value.id, patch)
    replaceCollection(updated)
    statusText.value = message
  } catch (error) {
    errorText.value = error instanceof Error ? error.message : '更新外觀失敗'
  } finally {
    busyPart.value = null
  }
}

async function onBookTextureFile(part: 'front' | 'spine' | 'page', event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.item(0)
  input.value = ''
  if (!file || !token.value || !selectedBook.value) return
  busyPart.value = `book-${part}`
  errorText.value = ''
  statusText.value = ''
  try {
    const updated = await uploadBookTexture(token.value, selectedBook.value.id, part, file)
    replaceCollection(updated)
    const label = part === 'front' ? '封面／封底' : part === 'spine' ? '書脊' : '內頁紙張'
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
          管理平台提供給用戶選用的 3D 書皮外觀庫（含標準貼圖尺寸與 Prompt 生成範例格式），並可針對已公開的作品集微調書架位置與外觀。
        </p>
      </div>
      <div class="head-actions">
        <RouterLink class="button button-secondary" to="/bookshelf-test">前往 3D 書櫃預覽 →</RouterLink>
      </div>
    </div>

    <div class="tab-bar" role="tablist" aria-label="書籍設計工作區">
      <button
        class="tab-btn"
        :class="{ active: activeTab === 'presets' }"
        type="button"
        role="tab"
        :aria-selected="activeTab === 'presets'"
        @click="activeTab = 'presets'; statusText = ''; errorText = ''"
      >
        平台書皮外觀庫（{{ presets.length }}）
      </button>
      <button
        class="tab-btn"
        :class="{ active: activeTab === 'books' }"
        type="button"
        role="tab"
        :aria-selected="activeTab === 'books'"
        @click="activeTab = 'books'; statusText = ''; errorText = ''"
      >
        公開書架書籍管理（{{ collections.length }}）
      </button>
    </div>

    <p v-if="statusText" class="status-msg" role="status">{{ statusText }}</p>
    <p v-if="errorText" class="error-msg" role="alert">{{ errorText }}</p>

    <div v-if="isLoading" class="empty-note">正在載入書籍外觀資料…</div>

    <!-- 分頁一：平台書皮外觀庫 -->
    <template v-else-if="activeTab === 'presets'">
      <div class="designer-layout">
        <aside class="book-list">
          <button
            class="add-preset-btn"
            type="button"
            @click="createOpen = !createOpen; errorText = ''; statusText = ''"
          >
            {{ createOpen ? '✕ 取消新增' : '+ 新增書皮外觀' }}
          </button>

          <form v-if="createOpen" class="create-box" @submit.prevent="onCreatePreset">
            <label class="field">
              <span>書皮主題名稱 *</span>
              <input v-model="newName" type="text" maxlength="120" required placeholder="例如：溫室植物標本精裝書">
            </label>
            <label class="field">
              <span>風格分類</span>
              <input v-model="newThemeTag" type="text" maxlength="60" placeholder="例如：古典皮革 / 植物標本 / 燙金星象">
            </label>
            <label class="field">
              <span>外觀描述</span>
              <textarea v-model="newDescription" rows="2" maxlength="500" placeholder="簡短說明材質、紋理與適用主題…"></textarea>
            </label>
            <div class="field">
              <span>搭配書脊底色</span>
              <div class="swatches">
                <button
                  v-for="c in SPINE_COLORS"
                  :key="c.hex"
                  class="color-dot"
                  :class="{ on: newSpineColor === c.hex }"
                  type="button"
                  :style="{ background: c.hex }"
                  :title="c.name"
                  @click="newSpineColor = c.hex"
                ></button>
              </div>
            </div>
            <label class="check-row">
              <input v-model="newEnabled" type="checkbox">
              <span>開放一般用戶發布作品集時選用</span>
            </label>
            <button class="button button-primary" type="submit" :disabled="busyPart !== null">
              {{ busyPart === 'create-preset' ? '建立中…' : '建立書皮外觀' }}
            </button>
          </form>

          <button
            v-for="preset in presets"
            :key="preset.id"
            class="book-row"
            :class="{ active: selectedPresetId === preset.id }"
            type="button"
            @click="selectedPresetId = preset.id; statusText = ''; errorText = ''"
          >
            <span class="swatch-bar" :style="{ background: preset.spineColor || '#8d5a3c' }"></span>
            <div class="row-info">
              <strong>{{ preset.name }}</strong>
              <span>{{ preset.themeTag || '未分類' }}{{ preset.builtIn ? ' · 內建' : '' }}</span>
            </div>
            <span class="row-state" :class="preset.enabled ? 'pub' : 'priv'">
              {{ preset.enabled ? '開放選用' : '僅後台' }}
            </span>
          </button>
        </aside>

        <div v-if="selectedPreset" class="editor-stage">
          <div class="meta-editor">
            <div class="meta-row">
              <label class="field">
                <span>書皮主題名稱</span>
                <input v-model="editName" type="text" maxlength="120" placeholder="例如：歐式古董精裝書">
              </label>
              <label class="field">
                <span>風格分類</span>
                <input v-model="editThemeTag" type="text" maxlength="60" placeholder="例如：古典皮革">
              </label>
            </div>
            <label class="field">
              <span>外觀簡介（會顯示給選用此書皮的用戶看）</span>
              <textarea v-model="editDescription" rows="2" maxlength="1000"></textarea>
            </label>
            <div class="meta-actions">
              <div class="control-inline">
                <span class="control-label">搭配書脊底色</span>
                <div class="swatches">
                  <button
                    v-for="c in SPINE_COLORS"
                    :key="c.hex"
                    class="color-dot"
                    :class="{ on: selectedPreset.spineColor === c.hex }"
                    type="button"
                    :style="{ background: c.hex }"
                    :title="c.name"
                    @click="patchPreset({ spineColor: c.hex }, `已更新書脊底色：${c.name}`)"
                  ></button>
                </div>
              </div>
              <div class="meta-buttons">
                <button
                  class="seg-btn"
                  :class="{ on: selectedPreset.enabled }"
                  type="button"
                  :disabled="busyPart !== null"
                  @click="patchPreset({ enabled: !selectedPreset.enabled }, selectedPreset.enabled ? '已關閉用戶選用' : '已開放給一般用戶選用')"
                >
                  {{ selectedPreset.enabled ? '已開放用戶選用' : '目前僅後台可見（點此開放）' }}
                </button>
                <button
                  class="button button-primary"
                  type="button"
                  :disabled="busyPart !== null"
                  @click="savePresetMeta"
                >
                  儲存主題資訊
                </button>
                <button
                  v-if="!selectedPreset.builtIn"
                  class="danger-btn"
                  type="button"
                  :disabled="busyPart !== null"
                  @click="onDeletePreset"
                >
                  刪除
                </button>
              </div>
            </div>
          </div>

          <div class="textures-grid">
            <div class="tex-card">
              <div class="tex-head">
                <div>
                  <h3>封面／封底（Front &amp; Back）</h3>
                  <span class="size-hint">標準 1024 × 1536（2:3，封面與封底共用）</span>
                </div>
                <button
                  v-if="selectedPreset.frontCoverUrl && !selectedPreset.frontCoverUrl.startsWith('/conservatory/')"
                  class="text-link"
                  type="button"
                  @click="patchPreset({ clearFrontCover: true }, '已清除自訂封面／封底貼圖')"
                >
                  清除
                </button>
              </div>
              <div class="tex-preview portrait">
                <img
                  :src="resolvePresetImage(selectedPreset.frontCoverUrl, hardcoverAssets.frontCover)"
                  :alt="`${selectedPreset.name} 封面預覽`"
                >
              </div>
              <label class="upload-btn">
                <input type="file" accept="image/png,image/jpeg,.png,.jpg,.jpeg" @change="onPresetTextureFile('front', $event)">
                <span>{{ busyPart === 'preset-front' ? '上傳中…' : '上傳／替換封面貼圖' }}</span>
              </label>
            </div>

            <div class="tex-card">
              <div class="tex-head">
                <div>
                  <h3>書脊（Spine）</h3>
                  <span class="size-hint">標準 512 × 2048（1:4）</span>
                </div>
                <button
                  v-if="selectedPreset.spineImageUrl && !selectedPreset.spineImageUrl.startsWith('/conservatory/')"
                  class="text-link"
                  type="button"
                  @click="patchPreset({ clearSpineImage: true }, '已清除自訂書脊貼圖')"
                >
                  清除
                </button>
              </div>
              <div class="tex-preview spine">
                <img
                  :src="resolvePresetImage(selectedPreset.spineImageUrl, hardcoverAssets.spine)"
                  :alt="`${selectedPreset.name} 書脊預覽`"
                >
              </div>
              <label class="upload-btn">
                <input type="file" accept="image/png,image/jpeg,.png,.jpg,.jpeg" @change="onPresetTextureFile('spine', $event)">
                <span>{{ busyPart === 'preset-spine' ? '上傳中…' : '上傳／替換書脊貼圖' }}</span>
              </label>
            </div>

            <div class="tex-card">
              <div class="tex-head">
                <div>
                  <h3>內頁紙張（Inner Page）</h3>
                  <span class="size-hint">標準 1024 × 1536（2:3）</span>
                </div>
                <button
                  v-if="selectedPreset.pageImageUrl && !selectedPreset.pageImageUrl.startsWith('/conservatory/')"
                  class="text-link"
                  type="button"
                  @click="patchPreset({ clearPageImage: true }, '已清除自訂內頁紙張貼圖')"
                >
                  清除
                </button>
              </div>
              <div class="tex-preview portrait">
                <img
                  :src="resolvePresetImage(selectedPreset.pageImageUrl, hardcoverAssets.pageFace)"
                  :alt="`${selectedPreset.name} 內頁紙張預覽`"
                >
              </div>
              <label class="upload-btn">
                <input type="file" accept="image/png,image/jpeg,.png,.jpg,.jpeg" @change="onPresetTextureFile('page', $event)">
                <span>{{ busyPart === 'preset-page' ? '上傳中…' : '上傳／替換內頁紙張' }}</span>
              </label>
            </div>
          </div>

          <!-- Prompt 生成範例格式器 -->
          <div class="prompt-builder">
            <div class="builder-head">
              <div>
                <p class="panel-kicker">Prompt Blueprint</p>
                <h3>同尺寸書皮 Prompt 生成範例格式（可自由替換背景與材質）</h3>
              </div>
              <div class="seg-row">
                <button
                  v-for="(spec, key) in PART_SPECS"
                  :key="key"
                  class="seg-btn"
                  :class="{ on: promptPart === key }"
                  type="button"
                  @click="promptPart = key"
                >
                  {{ key === 'front' ? '封面 2:3' : key === 'spine' ? '書脊 1:4' : '內頁 2:3' }}
                </button>
              </div>
            </div>

            <p class="builder-spec">
              目前規格：<strong>{{ PART_SPECS[promptPart].label }}</strong> · 建議尺寸 <strong>{{ PART_SPECS[promptPart].size }}</strong>（正面平視無透視，方便同尺寸自由替換背景）
            </p>

            <div class="style-chips">
              <span class="control-label">快速套用風格基底：</span>
              <button
                v-for="style in PROMPT_STYLE_PRESETS"
                :key="style.label"
                class="chip-btn"
                type="button"
                @click="applyStylePreset(style)"
              >
                {{ style.label }}
              </button>
            </div>

            <div class="builder-fields">
              <label class="field">
                <span>材質與邊框紋飾（Surface & Border）</span>
                <input v-model="promptSurface" type="text">
              </label>
              <label class="field">
                <span>可替換背景與色調（Replaceable Background）</span>
                <input v-model="promptBackground" type="text" placeholder="例如：midnight forest emerald background, subtle gold dust">
              </label>
              <label class="field">
                <span>額外主題元素（選填）</span>
                <input v-model="promptExtra" type="text" placeholder="例如：pressed rose emblem, antique brass corner clasps">
              </label>
            </div>

            <div class="prompt-output">
              <div class="output-head">
                <span class="control-label">生成用正向 Prompt（Positive）</span>
                <div class="output-actions">
                  <button class="text-link" type="button" @click="copyText('pos', generatedPrompt)">
                    {{ copiedKey === 'pos' ? '已複製 ✓' : '複製 Prompt' }}
                  </button>
                  <button class="text-link" type="button" @click="copyText('neg', NEGATIVE_PROMPT_SAMPLE)">
                    {{ copiedKey === 'neg' ? '已複製負向 ✓' : '複製建議 Negative' }}
                  </button>
                  <button class="text-link" type="button" :disabled="busyPart !== null" @click="saveGeneratedPromptToPreset">
                    存回此書皮紀錄
                  </button>
                </div>
              </div>
              <pre class="prompt-code">{{ generatedPrompt }}</pre>
              <div class="studio-launch">
                <button class="seg-btn on" type="button" @click="openInStudio('pixai')">帶入 PixAI 生圖 →</button>
                <button class="seg-btn" type="button" @click="openInStudio('comfyui')">帶入 ComfyUI 生圖 →</button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </template>

    <!-- 分頁二：公開書架書籍管理 -->
    <template v-else>
      <div v-if="collections.length === 0" class="empty-note">
        目前還沒有任何作品集。請先到 <RouterLink to="/profile">個人主頁 → 作品集</RouterLink> 建立第一本作品集。
      </div>

      <div v-else class="designer-layout">
        <aside class="book-list">
          <button
            v-for="col in collections"
            :key="col.id"
            class="book-row"
            :class="{ active: selectedBookId === col.id }"
            type="button"
            @click="selectedBookId = col.id; statusText = ''; errorText = ''"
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

        <div v-if="selectedBook" class="editor-stage">
          <div class="controls-grid">
            <div class="control-block">
              <span class="control-label">一鍵套用平台書皮外觀</span>
              <div class="preset-apply-row">
                <button
                  v-for="preset in presets"
                  :key="preset.id"
                  class="seg-btn"
                  :class="{ on: selectedBook.coverPresetId === preset.id }"
                  type="button"
                  :disabled="busyPart !== null"
                  @click="patchSelectedBook({ coverPresetId: preset.id }, `已為「${selectedBook.title}」套用書皮：${preset.name}`)"
                >
                  {{ preset.name }}
                </button>
              </div>
            </div>

            <div class="control-block">
              <span class="control-label">書架上架狀態</span>
              <button
                class="button button-secondary"
                type="button"
                :disabled="busyPart !== null"
                @click="patchSelectedBook({ isPublic: !selectedBook.isPublic }, selectedBook.isPublic ? '已從公開書架下架' : '已上架至公開 3D 書架')"
              >
                {{ selectedBook.isPublic ? '已公開上架（點此下架）' : '目前為私密（點此公開上架）' }}
              </button>
            </div>

            <div class="control-block">
              <span class="control-label">層架位置</span>
              <div class="seg-row">
                <button
                  class="seg-btn"
                  :class="{ on: selectedBook.shelfRow === 1 }"
                  type="button"
                  @click="patchSelectedBook({ shelfRow: 1 }, '已移至中層書架')"
                >
                  中層
                </button>
                <button
                  class="seg-btn"
                  :class="{ on: selectedBook.shelfRow === 0 }"
                  type="button"
                  @click="patchSelectedBook({ shelfRow: 0 }, '已移至下層書架')"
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
                  :class="{ on: selectedBook.spineColor === c.hex }"
                  type="button"
                  :style="{ background: c.hex }"
                  :title="c.name"
                  @click="patchSelectedBook({ spineColor: c.hex }, `已切換書脊底色：${c.name}`)"
                ></button>
              </div>
            </div>

            <div class="control-block">
              <span class="control-label">書本厚度（{{ (selectedBook.spineWidth || 0.85).toFixed(2) }}×）</span>
              <input
                type="range"
                min="0.5"
                max="1.25"
                step="0.05"
                :value="selectedBook.spineWidth || 0.85"
                @change="patchSelectedBook({ spineWidth: Number(($event.target as HTMLInputElement).value) }, '已更新書本厚度')"
              >
            </div>
          </div>

          <div class="textures-grid">
            <div class="tex-card">
              <div class="tex-head">
                <h3>封面／封底（Front &amp; Back）</h3>
                <button
                  v-if="selectedBook.frontCoverUrl"
                  class="text-link"
                  type="button"
                  @click="patchSelectedBook({ clearFrontCover: true }, '已恢復內建皮革封面／封底')"
                >
                  恢復內建預設
                </button>
                <span v-else class="preset-tag">內建預設</span>
              </div>
              <div class="tex-preview portrait">
                <img
                  :src="resolvePresetImage(selectedBook.frontCoverUrl, hardcoverAssets.frontCover)"
                  alt="封面預覽"
                >
              </div>
              <label class="upload-btn">
                <input type="file" accept="image/png,image/jpeg,.png,.jpg,.jpeg" @change="onBookTextureFile('front', $event)">
                <span>{{ busyPart === 'book-front' ? '上傳中…' : '單獨更換封面／封底圖' }}</span>
              </label>
            </div>

            <div class="tex-card">
              <div class="tex-head">
                <h3>書脊（Spine）</h3>
                <button
                  v-if="selectedBook.spineImageUrl"
                  class="text-link"
                  type="button"
                  @click="patchSelectedBook({ clearSpineImage: true }, '已恢復內建皮革書脊')"
                >
                  恢復內建預設
                </button>
                <span v-else class="preset-tag">內建預設</span>
              </div>
              <div class="tex-preview spine">
                <img
                  :src="resolvePresetImage(selectedBook.spineImageUrl, hardcoverAssets.spine)"
                  alt="書脊預覽"
                >
              </div>
              <label class="upload-btn">
                <input type="file" accept="image/png,image/jpeg,.png,.jpg,.jpeg" @change="onBookTextureFile('spine', $event)">
                <span>{{ busyPart === 'book-spine' ? '上傳中…' : '單獨更換書脊圖' }}</span>
              </label>
            </div>

            <div class="tex-card">
              <div class="tex-head">
                <h3>內頁紙張（Inner Page）</h3>
                <button
                  v-if="selectedBook.pageImageUrl"
                  class="text-link"
                  type="button"
                  @click="patchSelectedBook({ clearPageImage: true }, '已恢復預設內頁紙張')"
                >
                  恢復內建預設
                </button>
                <span v-else class="preset-tag">內建預設</span>
              </div>
              <div class="tex-preview portrait">
                <img
                  :src="resolvePresetImage(selectedBook.pageImageUrl, hardcoverAssets.pageFace)"
                  alt="內頁紙張預覽"
                >
              </div>
              <label class="upload-btn">
                <input type="file" accept="image/png,image/jpeg,.png,.jpg,.jpeg" @change="onBookTextureFile('page', $event)">
                <span>{{ busyPart === 'book-page' ? '上傳中…' : '單獨更換內頁紙張' }}</span>
              </label>
            </div>
          </div>
        </div>
      </div>
    </template>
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
  max-width: 46rem;
  color: var(--color-text-muted);
  font-size: 0.9rem;
}

.tab-bar {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  border-bottom: 1px solid var(--color-border);
  padding-bottom: 0.75rem;
}

.tab-btn {
  padding: 0.5rem 1rem;
  border: 1px solid var(--color-border);
  background: transparent;
  color: var(--color-text-muted);
  font: inherit;
  font-size: 0.88rem;
  font-weight: 600;
  cursor: pointer;
}

.tab-btn.active {
  border-color: #e5b96b;
  background: rgba(229, 185, 107, 0.16);
  color: #e5b96b;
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
  grid-template-columns: minmax(15rem, 19rem) minmax(0, 1fr);
  gap: 1.25rem;
  align-items: start;
}

.book-list {
  display: grid;
  gap: 0.55rem;
}

.add-preset-btn {
  padding: 0.6rem 0.85rem;
  border: 1px dashed rgba(229, 185, 107, 0.65);
  background: rgba(229, 185, 107, 0.08);
  color: #e5b96b;
  font: inherit;
  font-size: 0.88rem;
  font-weight: 600;
  cursor: pointer;
}

.add-preset-btn:hover {
  background: rgba(229, 185, 107, 0.16);
}

.create-box {
  display: grid;
  gap: 0.7rem;
  padding: 0.9rem;
  border: 1px solid rgba(229, 185, 107, 0.45);
  background: rgba(0, 0, 0, 0.3);
}

.field {
  display: grid;
  gap: 0.3rem;
  color: var(--color-text-muted);
  font-size: 0.78rem;
}

.field input,
.field textarea {
  width: 100%;
  padding: 0.48rem 0.65rem;
  border: 1px solid var(--color-border);
  background: #14161a;
  color: var(--color-heading);
  font: inherit;
  font-size: 0.88rem;
}

.check-row {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  color: var(--color-text);
  font-size: 0.82rem;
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

.meta-editor,
.controls-grid,
.prompt-builder {
  display: grid;
  gap: 0.9rem;
  padding: 1rem;
  border: 1px solid var(--color-border);
  background: rgba(0, 0, 0, 0.22);
}

.meta-row {
  display: grid;
  grid-template-columns: 1.3fr 0.9fr;
  gap: 0.8rem;
}

.meta-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.9rem;
}

.control-inline {
  display: flex;
  align-items: center;
  gap: 0.65rem;
}

.meta-buttons,
.preset-apply-row,
.studio-launch,
.output-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}

.danger-btn {
  padding: 0.42rem 0.8rem;
  border: 1px solid rgba(232, 140, 140, 0.45);
  background: transparent;
  color: #e8a4a4;
  font: inherit;
  font-size: 0.82rem;
  cursor: pointer;
}

.controls-grid {
  grid-template-columns: repeat(auto-fit, minmax(13rem, 1fr));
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
  flex-wrap: wrap;
  gap: 0.4rem;
}

.seg-btn {
  padding: 0.4rem 0.8rem;
  border: 1px solid var(--color-border);
  background: transparent;
  color: var(--color-heading);
  font: inherit;
  font-size: 0.82rem;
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
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.5rem;
}

.tex-head h3 {
  margin: 0;
  font-size: 0.94rem;
}

.size-hint {
  display: block;
  margin-top: 0.15rem;
  color: var(--color-text-muted);
  font-size: 0.72rem;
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

.builder-head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem;
}

.builder-head h3 {
  margin: 0;
  font-size: 1.05rem;
}

.builder-spec {
  margin: 0;
  color: var(--color-text-muted);
  font-size: 0.84rem;
}

.style-chips {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.45rem;
}

.chip-btn {
  padding: 0.28rem 0.62rem;
  border: 1px solid rgba(229, 185, 107, 0.35);
  background: rgba(229, 185, 107, 0.06);
  color: var(--color-heading);
  font-size: 0.78rem;
  cursor: pointer;
}

.chip-btn:hover {
  border-color: #e5b96b;
  background: rgba(229, 185, 107, 0.16);
}

.builder-fields {
  display: grid;
  gap: 0.65rem;
}

.prompt-output {
  display: grid;
  gap: 0.55rem;
}

.output-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.prompt-code {
  margin: 0;
  padding: 0.75rem 0.85rem;
  border: 1px solid var(--color-border);
  background: #101216;
  color: #f4f1ea;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 0.82rem;
  line-height: 1.55;
  white-space: pre-wrap;
  word-break: break-word;
}

@media (max-width: 860px) {
  .designer-layout,
  .textures-grid,
  .meta-row {
    grid-template-columns: 1fr;
  }
}
</style>
