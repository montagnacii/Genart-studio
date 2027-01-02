<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import {
  assignDailyCharacterByAdmin,
  deleteDailyCharacterAssignment,
  importCharacterPool,
  listCharacterPool,
  listDailyCharacterAssignments,
  patchCharacterPool,
  type CharacterPoolImportResponse,
  type CharacterPoolItem,
  type CharacterPoolUpsertRequest,
  type DailyCharacterAssignmentItem,
  type RecognitionStatus,
} from '@/api/agentCharacterPoolApi'
import {
  listCharacterCategories,
  listCharacters,
  type ArtistCategory,
  type PromptCharacter,
} from '@/api/promptLibraryApi'
import { useAuth } from '@/composables/useAuth'
import { resolveThumbnailUrl } from '@/lib/resolveThumbnailUrl'

type QueuedCharacter = {
  characterTag: string
  displayName: string
  seriesTag: string | null
  seriesName: string | null
  trigger: string | null
  thumbnailUrl: string | null
  appearancePrompt: string
  defaultOutfitTags: string
  recognitionStatus: RecognitionStatus
  enabled: boolean
  weight: number
  popularity: number | null
  identityNotes: string
}

const OUTFIT_PATTERNS = [
  /\b(dress|shirt|skirt|jacket|coat|hoodie|sweater|vest|uniform|kimono|bikini|swimsuit|lingerie|bra|panties|shorts|pants|jeans|leggings|tights|pantyhose|thighhighs|socks|shoes|boots|heels|sandals|gloves|hat|cap|beret|helmet|cape|cloak|apron|maid|armor|suit|tie|necktie|bowtie|ribbon|choker|collar|scarf|belt|bag|backpack|glasses|sunglasses|eyepatch|mask|veil|hood|sleeves|bodysuit|leotard|corset|kimono|yukata|hakama|cheongsam|chinese clothes|school uniform|sailor|cardigan|blouse|tank top|crop top|camisole|turtleneck|overalls|poncho|shawl|stole|sash|obi|garter|stockings)\b/i,
]

const APPEARANCE_PATTERNS = [
  /\b(hair|eyes|ears|tail|tails|horns|wings|halo|fang|fangs|ahoge|braid|braids|twintails|ponytail|sidelocks|bangs|bob cut|bun|buns|drill hair|ringlets|forehead|freckles|mole|scar|tattoo|skin|breasts|flat chest|petite|tall|elf|demon|fox|cat|dog|wolf|rabbit|bunny|horse|dragon|angel|oni|cow|sheep|deer|bird|shark|kemonomimi|heterochromia|slit pupils|symbol-shaped pupils|third eye|pointy ears|animal ears|long ears|floppy ears|short hair|long hair|very long hair|medium hair|absurdly long hair|hair ornament|hairpin|hairclip|hairband)\b/i,
]

function splitAppearanceAndOutfit(tags: string[]): { appearance: string; outfit: string } {
  const appearance: string[] = []
  const outfit: string[] = []
  for (const raw of tags) {
    const t = raw.trim()
    if (!t || /^1girl$|^1boy$|^solo$/i.test(t)) continue
    const isOutfit = OUTFIT_PATTERNS.some((re) => re.test(t))
    const isAppearance = APPEARANCE_PATTERNS.some((re) => re.test(t))
    if (isOutfit && !isAppearance) {
      outfit.push(t)
    } else if (isAppearance) {
      appearance.push(t)
    } else {
      outfit.push(t)
    }
  }
  return {
    appearance: appearance.slice(0, 12).join(', '),
    outfit: outfit.slice(0, 12).join(', '),
  }
}

const { token } = useAuth()

// Catalog picker state
const searchQuery = ref('')
const selectedCategoryId = ref<number | null>(null)
const categories = ref<ArtistCategory[]>([])
const catalogItems = ref<PromptCharacter[]>([])
const catalogPage = ref(1)
const catalogTotalPages = ref(1)
const catalogTotal = ref(0)
const catalogLoading = ref(false)
const catalogError = ref('')

// Ordered selection queue
const queue = ref<QueuedCharacter[]>([])
const autoWeightByOrder = ref(true)
const expandedTag = ref<string | null>(null)
const jsonPreviewOpen = ref(false)
const importing = ref(false)
const importResult = ref<CharacterPoolImportResponse | null>(null)

// Live DB pool state
const poolItems = ref<CharacterPoolItem[]>([])
const poolStatusFilter = ref<RecognitionStatus | ''>('')
const poolQuery = ref('')
const poolLoading = ref(false)
const poolError = ref('')
const savingTag = ref<string | null>(null)

// Manual daily assignment schedule state
const assignments = ref<DailyCharacterAssignmentItem[]>([])
const assignmentsLoading = ref(false)
const assignmentsError = ref('')
const manualDate = ref(new Date().toISOString().slice(0, 10))
const manualCharacterTag = ref('')
const manualSubmitting = ref(false)

const verifiedEnabledPool = computed(() =>
  poolItems.value
    .filter((p) => p.recognitionStatus === 'VERIFIED' && p.enabled)
    .sort((a, b) => b.weight - a.weight || a.characterTag.localeCompare(b.characterTag)),
)

const toast = ref('')
let toastTimer = 0

function showToast(msg: string) {
  toast.value = msg
  window.clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => {
    toast.value = ''
  }, 3000)
}

const queuedTagSet = computed(() => new Set(queue.value.map((q) => q.characterTag)))

function computeOrderWeight(index: number, total: number): number {
  if (total <= 1) return 200
  const maxW = 200
  const minW = 80
  const ratio = 1 - index / (total - 1)
  return Math.round(minW + (maxW - minW) * ratio)
}

function syncOrderWeights() {
  if (!autoWeightByOrder.value) return
  const total = queue.value.length
  queue.value.forEach((item, idx) => {
    item.weight = computeOrderWeight(idx, total)
  })
}

const exportPayload = computed<CharacterPoolUpsertRequest[]>(() =>
  queue.value.map((item, idx) => ({
    characterTag: item.characterTag,
    seriesTag: item.seriesTag || null,
    seriesName: item.seriesName || null,
    trigger: item.trigger || null,
    appearancePrompt: item.appearancePrompt.trim() || null,
    defaultOutfitTags: item.defaultOutfitTags.trim() || null,
    recognitionStatus: item.recognitionStatus,
    enabled: item.enabled,
    weight: autoWeightByOrder.value ? computeOrderWeight(idx, queue.value.length) : item.weight,
    popularity: item.popularity,
    identityNotes: item.identityNotes.trim() || null,
    source: 'admin-ui',
  })),
)

const exportJsonText = computed(() => JSON.stringify(exportPayload.value, null, 2))

async function loadCategories() {
  if (!token.value) return
  try {
    categories.value = await listCharacterCategories(token.value)
  } catch {
    categories.value = []
  }
}

async function loadCatalog(page = 1) {
  catalogLoading.value = true
  catalogError.value = ''
  try {
    const res = await listCharacters({
      q: searchQuery.value.trim() || undefined,
      categoryId: selectedCategoryId.value ?? undefined,
      token: token.value || undefined,
      page,
      size: 24,
    })
    catalogItems.value = res.content
    catalogPage.value = res.currentPage
    catalogTotalPages.value = Math.max(1, res.totalPages)
    catalogTotal.value = res.totalElements
  } catch (err) {
    catalogError.value = err instanceof Error ? err.message : '載入角色目錄失敗'
  } finally {
    catalogLoading.value = false
  }
}

function selectCategory(id: number | null) {
  selectedCategoryId.value = id
  void loadCatalog(1)
}

function addFromCatalog(char: PromptCharacter) {
  if (queuedTagSet.value.has(char.tag)) {
    removeFromQueue(char.tag)
    return
  }
  const { appearance, outfit } = splitAppearanceAndOutfit(char.tags ?? [])
  queue.value.push({
    characterTag: char.tag,
    displayName: char.name || char.tag,
    seriesTag: char.seriesTag || null,
    seriesName: char.seriesName || null,
    trigger: char.trigger || null,
    thumbnailUrl: char.thumbnailUrl ? resolveThumbnailUrl(char.thumbnailUrl) : null,
    appearancePrompt: appearance,
    defaultOutfitTags: outfit,
    recognitionStatus: 'VERIFIED',
    enabled: true,
    weight: 100,
    popularity: char.count ?? null,
    identityNotes: '',
  })
  syncOrderWeights()
}

function addAllCurrentPage() {
  let added = 0
  for (const char of catalogItems.value) {
    if (!queuedTagSet.value.has(char.tag)) {
      addFromCatalog(char)
      added += 1
    }
  }
  if (added > 0) {
    showToast(`已加入 ${added} 位角色至排序區`)
  } else {
    showToast('本頁角色皆已在排序區中')
  }
}

function removeFromQueue(tag: string) {
  queue.value = queue.value.filter((item) => item.characterTag !== tag)
  syncOrderWeights()
}

function moveItem(index: number, delta: number) {
  const target = index + delta
  if (target < 0 || target >= queue.value.length) return
  const list = [...queue.value]
  const [moved] = list.splice(index, 1)
  if (!moved) return
  list.splice(target, 0, moved)
  queue.value = list
  syncOrderWeights()
}

function moveToTop(index: number) {
  if (index <= 0 || index >= queue.value.length) return
  const list = [...queue.value]
  const [moved] = list.splice(index, 1)
  if (!moved) return
  list.unshift(moved)
  queue.value = list
  syncOrderWeights()
}

function clearQueue() {
  queue.value = []
  importResult.value = null
}

function loadVerifiedPoolIntoQueue() {
  const verified = poolItems.value
    .filter((p) => p.recognitionStatus === 'VERIFIED')
    .sort((a, b) => b.weight - a.weight || a.characterTag.localeCompare(b.characterTag))
  if (!verified.length) {
    showToast('目前角色池尚無 VERIFIED 角色')
    return
  }
  queue.value = verified.map((p) => ({
    characterTag: p.characterTag,
    displayName: p.characterTag,
    seriesTag: p.seriesTag,
    seriesName: p.seriesName,
    trigger: p.trigger,
    thumbnailUrl: null,
    appearancePrompt: p.appearancePrompt || '',
    defaultOutfitTags: p.defaultOutfitTags || '',
    recognitionStatus: p.recognitionStatus,
    enabled: p.enabled,
    weight: p.weight,
    popularity: p.popularity,
    identityNotes: p.identityNotes || '',
  }))
  showToast(`已載入 ${verified.length} 位已驗證角色至排序區`)
}

async function copyJson() {
  if (!queue.value.length) return
  await navigator.clipboard.writeText(exportJsonText.value)
  showToast(`已複製 ${queue.value.length} 位角色的匯入 JSON`)
}

function downloadJson() {
  if (!queue.value.length) return
  const blob = new Blob([exportJsonText.value], { type: 'application/json;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `agent-character-pool-${new Date().toISOString().slice(0, 10)}.json`
  a.click()
  URL.revokeObjectURL(url)
}

async function submitImport() {
  if (!token.value || !queue.value.length || importing.value) return
  importing.value = true
  importResult.value = null
  try {
    const res = await importCharacterPool(token.value, exportPayload.value)
    importResult.value = res
    showToast(`匯入完成：新增 ${res.inserted}、更新 ${res.updated}、略過 ${res.skipped}`)
    await loadPool()
  } catch (err) {
    showToast(err instanceof Error ? err.message : '匯入失敗')
  } finally {
    importing.value = false
  }
}

async function loadPool() {
  if (!token.value) return
  poolLoading.value = true
  poolError.value = ''
  try {
    const res = await listCharacterPool(token.value, {
      status: poolStatusFilter.value || undefined,
      q: poolQuery.value.trim() || undefined,
      page: 1,
      size: 200,
    })
    poolItems.value = res.content
  } catch (err) {
    poolError.value = err instanceof Error ? err.message : '載入角色池失敗'
  } finally {
    poolLoading.value = false
  }
}

async function togglePoolEnabled(item: CharacterPoolItem) {
  if (!token.value || savingTag.value) return
  savingTag.value = item.characterTag
  try {
    const updated = await patchCharacterPool(token.value, item.characterTag, {
      enabled: !item.enabled,
    })
    poolItems.value = poolItems.value.map((p) => (p.characterTag === item.characterTag ? updated : p))
    showToast(`${item.characterTag} 已${updated.enabled ? '啟用' : '停用'}`)
  } catch (err) {
    showToast(err instanceof Error ? err.message : '更新失敗')
  } finally {
    savingTag.value = null
  }
}

async function changePoolStatus(item: CharacterPoolItem, status: RecognitionStatus) {
  if (!token.value || savingTag.value) return
  savingTag.value = item.characterTag
  try {
    const updated = await patchCharacterPool(token.value, item.characterTag, {
      recognitionStatus: status,
    })
    poolItems.value = poolItems.value.map((p) => (p.characterTag === item.characterTag ? updated : p))
    showToast(`${item.characterTag} 狀態已改為 ${status}`)
  } catch (err) {
    showToast(err instanceof Error ? err.message : '更新狀態失敗')
  } finally {
    savingTag.value = null
  }
}

async function loadAssignments() {
  if (!token.value) return
  assignmentsLoading.value = true
  assignmentsError.value = ''
  try {
    assignments.value = await listDailyCharacterAssignments(token.value)
  } catch (err) {
    assignmentsError.value = err instanceof Error ? err.message : '載入每日排程失敗'
  } finally {
    assignmentsLoading.value = false
  }
}

async function submitManualAssignment() {
  if (!token.value || !manualDate.value || !manualCharacterTag.value || manualSubmitting.value) return
  manualSubmitting.value = true
  try {
    const saved = await assignDailyCharacterByAdmin(token.value, manualDate.value, manualCharacterTag.value)
    showToast(`已指定 ${saved.date} 使用 ${saved.characterTag}`)
    await loadAssignments()
  } catch (err) {
    showToast(err instanceof Error ? err.message : '指定失敗')
  } finally {
    manualSubmitting.value = false
  }
}

async function cancelAssignment(date: string) {
  if (!token.value || manualSubmitting.value) return
  manualSubmitting.value = true
  try {
    await deleteDailyCharacterAssignment(token.value, date)
    showToast(`已取消 ${date} 的指定排程（恢復自動選角）`)
    await loadAssignments()
  } catch (err) {
    showToast(err instanceof Error ? err.message : '取消失敗')
  } finally {
    manualSubmitting.value = false
  }
}

function prefillManualSchedule(characterTag: string) {
  manualCharacterTag.value = characterTag
  showToast(`已帶入 ${characterTag}，請選擇日期並按「指定此日角色」`)
}

onMounted(() => {
  void loadCategories()
  void loadCatalog(1)
  void loadPool()
  void loadAssignments()
})
</script>

<template>
  <main class="pool-page page-width">
    <header class="pool-head">
      <div>
        <RouterLink class="back-link" to="/admin">← 返回後台總覽</RouterLink>
        <h1>MuseAI 每日角色池與排序</h1>
        <p class="sub">
          從左欄挑選角色（支援「我的角色分類」與關鍵字搜尋），在右欄直接用按鈕調整順序與權重，確認 JSON 後一鍵匯入 `agent_character_pool`。
        </p>
      </div>
      <div class="head-stats">
        <span class="stat-pill">排序區：<strong>{{ queue.length }}</strong> 位</span>
        <span class="stat-pill">資料庫角色池：<strong>{{ poolItems.length }}</strong> 位</span>
      </div>
    </header>

    <p v-if="toast" class="toast-banner" role="status">{{ toast }}</p>

    <div class="workspace-grid">
      <!-- Left: Character Picker -->
      <section class="panel picker-panel" aria-label="角色挑選區">
        <div class="panel-head">
          <h2>1. 選擇角色</h2>
          <button
            class="btn-ghost"
            type="button"
            :disabled="!catalogItems.length"
            @click="addAllCurrentPage"
          >
            ＋ 本頁全部加入排序
          </button>
        </div>

        <form class="search-row" @submit.prevent="loadCatalog(1)">
          <input
            v-model="searchQuery"
            class="text-input"
            type="search"
            placeholder="搜尋角色名稱、tag 或作品（如 arknights、ceobe、frieren）…"
          >
          <button class="btn-primary" type="submit" :disabled="catalogLoading">搜尋</button>
        </form>

        <div v-if="categories.length" class="cat-chips" role="group" aria-label="我的角色分類">
          <button
            class="chip"
            :class="{ active: selectedCategoryId === null }"
            type="button"
            @click="selectCategory(null)"
          >
            全部目錄
          </button>
          <button
            v-for="cat in categories"
            :key="cat.id"
            class="chip"
            :class="{ active: selectedCategoryId === cat.id }"
            type="button"
            @click="selectCategory(cat.id)"
          >
            {{ cat.name }} ({{ cat.artistCount }})
          </button>
        </div>

        <p v-if="catalogError" class="err-msg">{{ catalogError }}</p>
        <p v-else-if="catalogLoading" class="muted">載入角色目錄中…</p>
        <p v-else-if="!catalogItems.length" class="muted">找不到符合的角色</p>

        <div v-else class="catalog-grid">
          <article
            v-for="char in catalogItems"
            :key="char.tag"
            class="char-card"
            :class="{ picked: queuedTagSet.has(char.tag) }"
          >
            <div class="char-thumb">
              <img
                v-if="char.thumbnailUrl"
                :src="resolveThumbnailUrl(char.thumbnailUrl)"
                :alt="char.name"
                loading="lazy"
              >
              <span v-else class="thumb-placeholder">?</span>
            </div>
            <div class="char-info">
              <strong :title="char.name">{{ char.name }}</strong>
              <code :title="char.tag">{{ char.tag }}</code>
              <small>{{ char.seriesName || char.seriesTag }} · {{ char.count ?? 0 }}</small>
            </div>
            <button
              class="pick-btn"
              :class="{ picked: queuedTagSet.has(char.tag) }"
              type="button"
              @click="addFromCatalog(char)"
            >
              {{ queuedTagSet.has(char.tag) ? '✓ 已加入' : '＋ 加入' }}
            </button>
          </article>
        </div>

        <footer v-if="catalogTotalPages > 1" class="pager">
          <button
            class="btn-ghost"
            type="button"
            :disabled="catalogPage <= 1 || catalogLoading"
            @click="loadCatalog(catalogPage - 1)"
          >
            上一頁
          </button>
          <span class="muted">第 {{ catalogPage }} / {{ catalogTotalPages }} 頁（共 {{ catalogTotal }} 筆）</span>
          <button
            class="btn-ghost"
            type="button"
            :disabled="catalogPage >= catalogTotalPages || catalogLoading"
            @click="loadCatalog(catalogPage + 1)"
          >
            下一頁
          </button>
        </footer>
      </section>

      <!-- Right: Ordered Queue & Export/Import -->
      <section class="panel queue-panel" aria-label="角色排序與匯入區">
        <div class="panel-head">
          <h2>2. 要用的角色排序（{{ queue.length }}）</h2>
          <div class="head-actions">
            <button class="btn-ghost" type="button" @click="loadVerifiedPoolIntoQueue">
              從現有池載入
            </button>
            <button class="btn-ghost" type="button" :disabled="!queue.length" @click="clearQueue">
              清空
            </button>
          </div>
        </div>

        <label class="toggle-row">
          <input v-model="autoWeightByOrder" type="checkbox" @change="syncOrderWeights">
          <span>依排序自動換算加權 weight（第 1 位 200 → 遞減至 80）</span>
        </label>

        <p v-if="!queue.length" class="empty-queue">
          尚未挑選角色。請在左欄點擊「＋ 加入」建立每日輪換名單與優先順序。
        </p>

        <ol v-else class="queue-list">
          <li v-for="(item, idx) in queue" :key="item.characterTag" class="queue-item">
            <div class="queue-main">
              <span class="order-badge">#{{ idx + 1 }}</span>
              <div class="queue-meta">
                <strong>{{ item.displayName }}</strong>
                <code>{{ item.characterTag }}</code>
                <small>
                  {{ item.seriesName || item.seriesTag || '未分類' }} · weight:
                  <strong>{{ autoWeightByOrder ? computeOrderWeight(idx, queue.length) : item.weight }}</strong>
                </small>
              </div>
              <div class="order-btns">
                <button
                  class="mini-btn"
                  type="button"
                  title="移到最前"
                  :disabled="idx === 0"
                  @click="moveToTop(idx)"
                >
                  ⤒
                </button>
                <button
                  class="mini-btn"
                  type="button"
                  title="上移"
                  :disabled="idx === 0"
                  @click="moveItem(idx, -1)"
                >
                  ↑
                </button>
                <button
                  class="mini-btn"
                  type="button"
                  title="下移"
                  :disabled="idx === queue.length - 1"
                  @click="moveItem(idx, 1)"
                >
                  ↓
                </button>
                <button
                  class="mini-btn"
                  type="button"
                  title="編輯外觀與備註"
                  @click="expandedTag = expandedTag === item.characterTag ? null : item.characterTag"
                >
                  ✎
                </button>
                <button
                  class="mini-btn danger"
                  type="button"
                  title="移除"
                  @click="removeFromQueue(item.characterTag)"
                >
                  ✕
                </button>
              </div>
            </div>

            <div v-if="expandedTag === item.characterTag" class="queue-editor">
              <label>
                <span>外觀特徵 Prompt（不含服裝）</span>
                <textarea v-model="item.appearancePrompt" rows="2" />
              </label>
              <label>
                <span>原設服裝參考（選填）</span>
                <input v-model="item.defaultOutfitTags" class="text-input" type="text">
              </label>
              <div class="editor-row">
                <label>
                  <span>狀態</span>
                  <select v-model="item.recognitionStatus" class="text-input">
                    <option value="VERIFIED">VERIFIED（已驗證）</option>
                    <option value="UNTESTED">UNTESTED（待驗證）</option>
                    <option value="NEEDS_REVIEW">NEEDS_REVIEW（待人工確認）</option>
                    <option value="BLACKLISTED">BLACKLISTED（停用名單）</option>
                  </select>
                </label>
                <label v-if="!autoWeightByOrder">
                  <span>Weight (1-10000)</span>
                  <input v-model.number="item.weight" class="text-input" type="number" min="1" max="10000">
                </label>
              </div>
              <label>
                <span>身分備註（identityNotes，選角時會一併回傳給 MuseAI）</span>
                <input v-model="item.identityNotes" class="text-input" type="text" placeholder="例如：不可與其他同名角色混淆">
              </label>
            </div>
          </li>
        </ol>

        <div class="queue-actions">
          <button class="btn-ghost" type="button" :disabled="!queue.length" @click="jsonPreviewOpen = !jsonPreviewOpen">
            {{ jsonPreviewOpen ? '隱藏 JSON 預覽' : '預覽 JSON' }}
          </button>
          <button class="btn-ghost" type="button" :disabled="!queue.length" @click="copyJson">
            複製 JSON
          </button>
          <button class="btn-ghost" type="button" :disabled="!queue.length" @click="downloadJson">
            下載 JSON
          </button>
          <button
            class="btn-primary"
            type="button"
            :disabled="!queue.length || importing"
            @click="submitImport"
          >
            {{ importing ? '匯入中…' : `確認匯入角色池（${queue.length}）` }}
          </button>
        </div>

        <div v-if="importResult" class="import-summary">
          <strong>匯入結果：</strong>
          新增 {{ importResult.inserted }} 筆 · 更新 {{ importResult.updated }} 筆 · 略過 {{ importResult.skipped }} 筆
          <template v-if="importResult.unmatchedTags.length">
            · 未在目錄比對到：{{ importResult.unmatchedTags.join(', ') }}
          </template>
        </div>

        <pre v-if="jsonPreviewOpen && queue.length" class="json-preview">{{ exportJsonText }}</pre>
      </section>
    </div>

    <!-- Manual Daily Schedule Panel -->
    <section class="panel db-panel" aria-label="每日角色指定排程">
      <div class="panel-head">
        <h2>3. 每日角色指定排程（手動優先於自動輪換與生日）</h2>
        <button class="btn-ghost" type="button" :disabled="assignmentsLoading" @click="loadAssignments">
          重新整理排程
        </button>
      </div>

      <form class="manual-row" @submit.prevent="submitManualAssignment">
        <input v-model="manualDate" class="text-input date-input" type="date" required aria-label="指定日期">
        <select v-model="manualCharacterTag" class="text-input" required aria-label="選擇已驗證角色">
          <option value="" disabled>請選擇已驗證且啟用的角色…</option>
          <option v-for="c in verifiedEnabledPool" :key="c.characterTag" :value="c.characterTag">
            {{ c.characterTag }}（{{ c.seriesName || c.seriesTag || '未分類' }} · weight {{ c.weight }}）
          </option>
        </select>
        <button
          class="btn-primary"
          type="submit"
          :disabled="!manualDate || !manualCharacterTag || manualSubmitting"
        >
          {{ manualSubmitting ? '指定中…' : '指定此日角色' }}
        </button>
      </form>

      <p v-if="assignmentsError" class="err-msg">{{ assignmentsError }}</p>
      <p v-else-if="assignmentsLoading" class="muted">載入排程中…</p>
      <p v-else-if="!assignments.length" class="muted">近 7 天至未來 30 天尚無排定紀錄。</p>

      <div v-else class="table-wrap">
        <table class="pool-table">
          <thead>
            <tr>
              <th>日期</th>
              <th>指定角色</th>
              <th>作品</th>
              <th>來源</th>
              <th>狀態</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="a in assignments" :key="a.id">
              <td><strong>{{ a.date }}</strong></td>
              <td><code>{{ a.characterTag }}</code></td>
              <td>{{ a.seriesName || a.seriesTag || '—' }}</td>
              <td>{{ a.selectionReason }}</td>
              <td>{{ a.status }}</td>
              <td>
                <button
                  v-if="a.status !== 'USED'"
                  class="mini-btn danger"
                  type="button"
                  :disabled="manualSubmitting"
                  @click="cancelAssignment(a.date)"
                >
                  取消指定
                </button>
                <span v-else class="muted">已鎖定</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <!-- Bottom: Live DB Pool Table -->
    <section class="panel db-panel" aria-label="目前資料庫角色池">
      <div class="panel-head">
        <h2>4. 目前資料庫角色池（`agent_character_pool`）</h2>
        <div class="pool-filters">
          <select v-model="poolStatusFilter" class="text-input" @change="loadPool">
            <option value="">全部狀態</option>
            <option value="VERIFIED">VERIFIED</option>
            <option value="UNTESTED">UNTESTED</option>
            <option value="NEEDS_REVIEW">NEEDS_REVIEW</option>
            <option value="BLACKLISTED">BLACKLISTED</option>
          </select>
          <input
            v-model="poolQuery"
            class="text-input"
            type="search"
            placeholder="篩選 tag / 作品…"
            @keydown.enter.prevent="loadPool"
          >
          <button class="btn-ghost" type="button" :disabled="poolLoading" @click="loadPool">重新整理</button>
        </div>
      </div>

      <p v-if="poolError" class="err-msg">{{ poolError }}</p>
      <p v-else-if="poolLoading" class="muted">載入角色池中…</p>
      <p v-else-if="!poolItems.length" class="muted">角色池目前為空。請在上方挑選角色後點擊「確認匯入角色池」。</p>

      <div v-else class="table-wrap">
        <table class="pool-table">
          <thead>
            <tr>
              <th>Character Tag</th>
              <th>作品</th>
              <th>狀態</th>
              <th>啟用</th>
              <th>Weight</th>
              <th>使用次數 / 最近使用</th>
              <th>辨識回饋</th>
              <th>外觀 Prompt</th>
              <th>排程</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="item in poolItems" :key="item.id">
              <td><code>{{ item.characterTag }}</code></td>
              <td>{{ item.seriesName || item.seriesTag || '—' }}</td>
              <td>
                <select
                  class="status-select"
                  :value="item.recognitionStatus"
                  :disabled="savingTag === item.characterTag"
                  @change="changePoolStatus(item, ($event.target as HTMLSelectElement).value as RecognitionStatus)"
                >
                  <option value="VERIFIED">VERIFIED</option>
                  <option value="UNTESTED">UNTESTED</option>
                  <option value="NEEDS_REVIEW">NEEDS_REVIEW</option>
                  <option value="BLACKLISTED">BLACKLISTED</option>
                </select>
              </td>
              <td>
                <button
                  class="mini-btn"
                  :class="{ on: item.enabled }"
                  type="button"
                  :disabled="savingTag === item.characterTag"
                  @click="togglePoolEnabled(item)"
                >
                  {{ item.enabled ? '啟用中' : '已停用' }}
                </button>
              </td>
              <td>{{ item.weight }}</td>
              <td>{{ item.useCount }} 次 / {{ item.lastUsedDate || '未使用' }}</td>
              <td>✓{{ item.recognitionSuccessCount }} / ✕{{ item.recognitionFailCount }}</td>
              <td class="prompt-cell" :title="item.appearancePrompt || ''">{{ item.appearancePrompt || '—' }}</td>
              <td>
                <button
                  v-if="item.recognitionStatus === 'VERIFIED' && item.enabled"
                  class="mini-btn"
                  type="button"
                  @click="prefillManualSchedule(item.characterTag)"
                >
                  指定日期
                </button>
                <span v-else class="muted">—</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  </main>
</template>

<style scoped>
.pool-page {
  padding-top: 1.5rem;
  padding-bottom: 3rem;
  display: grid;
  gap: 1.25rem;
}

.pool-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-end;
  gap: 1rem;
  flex-wrap: wrap;
}

.back-link {
  color: var(--color-accent);
  text-decoration: none;
  font-size: 0.86rem;
}

.pool-head h1 {
  margin: 0.25rem 0 0.35rem;
  font-size: clamp(1.6rem, 3.2vw, 2.2rem);
}

.sub {
  margin: 0;
  color: var(--color-text-muted);
  font-size: 0.9rem;
}

.head-stats {
  display: flex;
  gap: 0.6rem;
}

.stat-pill {
  padding: 0.35rem 0.75rem;
  border: 1px solid var(--color-border);
  border-radius: 999px;
  font-size: 0.84rem;
  background: var(--color-background-soft);
}

.toast-banner {
  margin: 0;
  padding: 0.65rem 1rem;
  border-radius: 10px;
  background: rgba(229, 185, 107, 0.14);
  border: 1px solid rgba(229, 185, 107, 0.45);
  color: var(--color-heading);
  font-size: 0.88rem;
}

.workspace-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr);
  gap: 1.1rem;
  align-items: start;
}

@media (max-width: 1080px) {
  .workspace-grid {
    grid-template-columns: 1fr;
  }
}

.panel {
  border: 1px solid var(--color-border);
  border-radius: 14px;
  background: var(--color-background-soft);
  padding: 1.1rem;
  display: grid;
  gap: 0.9rem;
}

.panel-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.panel-head h2 {
  margin: 0;
  font-size: 1.05rem;
}

.head-actions,
.pool-filters,
.queue-actions {
  display: flex;
  gap: 0.5rem;
  flex-wrap: wrap;
  align-items: center;
}

.search-row,
.manual-row {
  display: flex;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.date-input {
  flex: 0 0 11rem;
}

.text-input {
  flex: 1;
  min-width: 0;
  padding: 0.48rem 0.7rem;
  border: 1px solid var(--color-border);
  border-radius: 8px;
  background: var(--color-background);
  color: var(--color-text);
  font-size: 0.88rem;
}

.btn-primary,
.btn-ghost,
.pick-btn,
.mini-btn,
.chip {
  border-radius: 8px;
  font-size: 0.82rem;
  cursor: pointer;
  transition: border-color 140ms ease, background-color 140ms ease;
}

.btn-primary {
  padding: 0.48rem 0.95rem;
  border: 1px solid rgba(229, 185, 107, 0.7);
  background: rgba(229, 185, 107, 0.2);
  color: var(--color-heading);
  font-weight: 600;
}

.btn-primary:disabled,
.btn-ghost:disabled,
.mini-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.btn-ghost {
  padding: 0.42rem 0.8rem;
  border: 1px solid var(--color-border);
  background: transparent;
  color: var(--color-text);
}

.cat-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
}

.chip {
  padding: 0.3rem 0.65rem;
  border: 1px solid var(--color-border);
  background: var(--color-background);
  color: var(--color-text-muted);
}

.chip.active {
  border-color: rgba(229, 185, 107, 0.75);
  background: rgba(229, 185, 107, 0.16);
  color: var(--color-heading);
}

.catalog-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 0.65rem;
  max-height: 560px;
  overflow-y: auto;
  padding-right: 0.2rem;
}

.char-card {
  display: grid;
  grid-template-columns: 44px minmax(0, 1fr) auto;
  gap: 0.55rem;
  align-items: center;
  padding: 0.5rem;
  border: 1px solid var(--color-border);
  border-radius: 10px;
  background: var(--color-background);
}

.char-card.picked {
  border-color: rgba(229, 185, 107, 0.65);
  background: rgba(229, 185, 107, 0.06);
}

.char-thumb {
  width: 44px;
  height: 56px;
  border-radius: 6px;
  overflow: hidden;
  background: rgba(255, 255, 255, 0.05);
  display: grid;
  place-items: center;
}

.char-thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.char-info {
  min-width: 0;
  display: grid;
  gap: 0.12rem;
}

.char-info strong,
.char-info code,
.char-info small {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.char-info strong {
  font-size: 0.85rem;
}

.char-info code {
  font-size: 0.72rem;
  color: var(--color-text-muted);
}

.char-info small {
  font-size: 0.72rem;
  color: var(--color-text-muted);
}

.pick-btn {
  padding: 0.32rem 0.55rem;
  border: 1px solid var(--color-border);
  background: transparent;
  color: var(--color-text);
  white-space: nowrap;
}

.pick-btn.picked {
  border-color: rgba(102, 204, 153, 0.6);
  background: rgba(102, 204, 153, 0.14);
  color: #8ee5b6;
}

.pager {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.toggle-row {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.84rem;
  color: var(--color-text-muted);
}

.empty-queue {
  margin: 0;
  padding: 1.5rem 1rem;
  text-align: center;
  border: 1px dashed var(--color-border);
  border-radius: 10px;
  color: var(--color-text-muted);
  font-size: 0.88rem;
}

.queue-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 0.5rem;
  max-height: 460px;
  overflow-y: auto;
}

.queue-item {
  border: 1px solid var(--color-border);
  border-radius: 10px;
  background: var(--color-background);
  padding: 0.55rem 0.7rem;
  display: grid;
  gap: 0.6rem;
}

.queue-main {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  gap: 0.6rem;
  align-items: center;
}

.order-badge {
  font-weight: 700;
  font-size: 0.82rem;
  color: var(--color-accent);
  min-width: 2rem;
}

.queue-meta {
  min-width: 0;
  display: grid;
  gap: 0.1rem;
}

.queue-meta strong,
.queue-meta code,
.queue-meta small {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.queue-meta code,
.queue-meta small {
  font-size: 0.74rem;
  color: var(--color-text-muted);
}

.order-btns {
  display: flex;
  gap: 0.25rem;
}

.mini-btn {
  padding: 0.25rem 0.48rem;
  border: 1px solid var(--color-border);
  background: transparent;
  color: var(--color-text);
}

.mini-btn.on {
  border-color: rgba(102, 204, 153, 0.55);
  color: #8ee5b6;
}

.mini-btn.danger:hover {
  border-color: rgba(220, 88, 88, 0.65);
  color: #f08a8a;
}

.queue-editor {
  display: grid;
  gap: 0.55rem;
  padding-top: 0.55rem;
  border-top: 1px solid var(--color-border);
}

.queue-editor label {
  display: grid;
  gap: 0.25rem;
  font-size: 0.78rem;
  color: var(--color-text-muted);
}

.queue-editor textarea {
  padding: 0.45rem 0.6rem;
  border: 1px solid var(--color-border);
  border-radius: 8px;
  background: var(--color-background-soft);
  color: var(--color-text);
  font-size: 0.82rem;
  resize: vertical;
}

.editor-row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.5rem;
}

.import-summary {
  padding: 0.6rem 0.8rem;
  border-radius: 8px;
  background: rgba(102, 204, 153, 0.12);
  border: 1px solid rgba(102, 204, 153, 0.35);
  font-size: 0.84rem;
}

.json-preview {
  margin: 0;
  padding: 0.75rem;
  border-radius: 10px;
  background: #101014;
  border: 1px solid var(--color-border);
  font-size: 0.75rem;
  max-height: 280px;
  overflow: auto;
  white-space: pre-wrap;
  word-break: break-all;
}

.table-wrap {
  overflow-x: auto;
}

.pool-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.82rem;
}

.pool-table th,
.pool-table td {
  padding: 0.55rem 0.6rem;
  border-bottom: 1px solid var(--color-border);
  text-align: left;
  vertical-align: middle;
}

.pool-table th {
  color: var(--color-text-muted);
  font-weight: 600;
  white-space: nowrap;
}

.status-select {
  padding: 0.25rem 0.45rem;
  border: 1px solid var(--color-border);
  border-radius: 6px;
  background: var(--color-background);
  color: var(--color-text);
  font-size: 0.78rem;
}

.prompt-cell {
  max-width: 260px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--color-text-muted);
}

.muted {
  color: var(--color-text-muted);
  font-size: 0.86rem;
}

.err-msg {
  color: #f08a8a;
  font-size: 0.86rem;
}
</style>
