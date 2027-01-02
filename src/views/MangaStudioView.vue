<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useAuth } from '@/composables/useAuth'
import MangaCanvasEditor from '@/components/manga/MangaCanvasEditor.vue'
import {
  MangaApiError,
  addCharacterVariant,
  compilePagePreview,
  createCharacter,
  createPage,
  createProject,
  deleteCharacter,
  deleteCharacterVariant,
  deletePage,
  deleteProject,
  generatePage,
  getJob,
  getWorkerStatus,
  importExcel,
  listCharacters,
  listPageJobs,
  listPageVersions,
  listPages,
  listProjects,
  updateCharacter,
  updatePage,
  type MangaCharacter,
  type MangaJob,
  type MangaLayoutData,
  type MangaLayoutItem,
  type MangaLayoutItemType,
  type MangaPage,
  type MangaPageVersion,
  type MangaProject,
  type MangaStyle,
  type ValidationIssue,
  type WorkerStatus,
} from '@/api/mangaApi'

const { token } = useAuth()

// ---- Global & Worker Status ----
const workerStatus = ref<WorkerStatus | null>(null)
const notice = ref<{ kind: 'ok' | 'err'; text: string } | null>(null)
let workerStatusTimer: number | null = null
let jobPollTimer: number | null = null

// ---- Projects ----
const projects = ref<MangaProject[]>([])
const loadingProjects = ref(false)
const activeProject = ref<MangaProject | null>(null)
const activeTab = ref<'editor' | 'characters'>('editor')

const newProjectForm = reactive({
  name: '',
  canvasW: 896,
  canvasH: 1152,
  style: 'color' as MangaStyle,
})

// ---- Characters ----
const characters = ref<MangaCharacter[]>([])
const newCharForm = reactive({
  charId: '',
  name: '',
  look: '',
  note: '',
})
const editingCharId = ref<number | null>(null)
const editCharForm = reactive({
  charId: '',
  name: '',
  look: '',
  note: '',
})
const variantDrafts = reactive<Record<number, { variantId: string; name: string; look: string }>>({})

// ---- Pages & Layout Editor ----
const pages = ref<MangaPage[]>([])
const activePageId = ref<number | null>(null)
const pageTitle = ref('')
const layout = ref<MangaLayoutData>(emptyLayout(896, 1152, 'color'))
const selectedItemId = ref<string | null>(null)
const dirty = ref(false)
const savingPage = ref(false)
const showBgOverlay = ref(false)

// ---- Versions, Compile Preview, Jobs ----
const versions = ref<MangaPageVersion[]>([])
const activeJob = ref<MangaJob | null>(null)
const compilePreviewText = ref<string | null>(null)
const compileIssues = ref<ValidationIssue[]>([])
const compileErrorMessage = ref<string | null>(null)
const lightboxVersion = ref<MangaPageVersion | null>(null)

// ---- Excel Import ----
const excelInputRef = ref<HTMLInputElement | null>(null)
const importingExcel = ref(false)

const activePage = computed(() => pages.value.find((p) => p.id === activePageId.value) ?? null)
const selectedItem = computed<MangaLayoutItem | null>(
  () => layout.value.items.find((it) => it.id === selectedItemId.value) ?? null,
)
const selectedCharacterObj = computed(() => {
  const refId = selectedItem.value?.ref
  if (!refId) return null
  return characters.value.find((c) => c.charId === refId) ?? null
})
const latestVersionUrl = computed(() => versions.value[0]?.imageUrl ?? activePage.value?.latestImageUrl ?? null)

function emptyLayout(w: number, h: number, style: MangaStyle): MangaLayoutData {
  return {
    size: [w, h],
    style,
    vertical: true,
    scene: '',
    cast: [],
    items: [],
  }
}

function parseLayout(raw: string, project: MangaProject): MangaLayoutData {
  try {
    const parsed = JSON.parse(raw || '{}') as Partial<MangaLayoutData>
    return {
      size:
        Array.isArray(parsed.size) && parsed.size.length === 2
          ? [Number(parsed.size[0]) || project.canvasW, Number(parsed.size[1]) || project.canvasH]
          : [project.canvasW, project.canvasH],
      style: parsed.style === 'mono' ? 'mono' : project.style || 'color',
      vertical: parsed.vertical !== false,
      scene: typeof parsed.scene === 'string' ? parsed.scene : '',
      cast: Array.isArray(parsed.cast) ? parsed.cast : [],
      items: Array.isArray(parsed.items)
        ? parsed.items.map((it, idx) => ({
            type: it.type === 'character' || it.type === 'bubble' ? it.type : 'panel',
            id: it.id || `item_${idx + 1}`,
            bbox:
              Array.isArray(it.bbox) && it.bbox.length === 4
                ? [
                    Math.round(Number(it.bbox[0]) || 0),
                    Math.round(Number(it.bbox[1]) || 0),
                    Math.round(Number(it.bbox[2]) || 200),
                    Math.round(Number(it.bbox[3]) || 200),
                  ]
                : [20, 20, 260, 260],
            desc: it.desc ?? '',
            ref: it.ref ?? '',
            variant: it.variant ?? '',
            kind: it.kind ?? 'speech',
            text: it.text ?? '',
          }))
        : [],
    }
  } catch {
    return emptyLayout(project.canvasW, project.canvasH, project.style)
  }
}

function flash(kind: 'ok' | 'err', text: string) {
  notice.value = { kind, text }
}

function formatTime(iso: string | null | undefined): string {
  if (!iso) return '尚無紀錄'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return date.toLocaleString('zh-TW', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
}

// ---- Worker Status Polling ----
async function refreshWorkerStatus() {
  if (!token.value) return
  try {
    workerStatus.value = await getWorkerStatus(token.value)
  } catch {
    // ignore transient status poll error
  }
}

// ---- Projects ----
async function loadProjects() {
  if (!token.value) return
  loadingProjects.value = true
  try {
    projects.value = await listProjects(token.value)
  } catch (err) {
    flash('err', err instanceof Error ? err.message : '載入專案失敗')
  } finally {
    loadingProjects.value = false
  }
}

async function handleCreateProject() {
  if (!token.value) return
  if (!newProjectForm.name.trim()) {
    flash('err', '請輸入專案名稱')
    return
  }
  try {
    const created = await createProject(token.value, {
      name: newProjectForm.name.trim(),
      canvasW: Number(newProjectForm.canvasW) || 896,
      canvasH: Number(newProjectForm.canvasH) || 1152,
      style: newProjectForm.style,
    })
    newProjectForm.name = ''
    projects.value.unshift(created)
    await openProject(created)
    flash('ok', `已建立專案「${created.name}」`)
  } catch (err) {
    flash('err', err instanceof Error ? err.message : '建立專案失敗')
  }
}

async function handleDeleteProject(project: MangaProject) {
  if (!token.value) return
  if (!window.confirm(`確定要刪除專案「${project.name}」及所有頁面與角色嗎？`)) return
  try {
    await deleteProject(token.value, project.id)
    projects.value = projects.value.filter((p) => p.id !== project.id)
    if (activeProject.value?.id === project.id) {
      activeProject.value = null
    }
    flash('ok', `已刪除專案「${project.name}」`)
  } catch (err) {
    flash('err', err instanceof Error ? err.message : '刪除專案失敗')
  }
}

async function openProject(project: MangaProject) {
  stopJobPolling()
  activeProject.value = project
  activeTab.value = 'editor'
  activePageId.value = null
  selectedItemId.value = null
  compilePreviewText.value = null
  compileIssues.value = []
  compileErrorMessage.value = null
  activeJob.value = null

  await Promise.all([loadCharacters(project.id), loadPages(project.id)])
  if (pages.value.length > 0) {
    await selectPage(pages.value[0]!.id)
  } else {
    layout.value = emptyLayout(project.canvasW, project.canvasH, project.style)
    pageTitle.value = ''
    versions.value = []
  }
}

function backToProjects() {
  stopJobPolling()
  activeProject.value = null
  activePageId.value = null
  void loadProjects()
}

// ---- Characters ----
async function loadCharacters(projectId: number) {
  if (!token.value) return
  try {
    characters.value = await listCharacters(token.value, projectId)
    for (const ch of characters.value) {
      if (!variantDrafts[ch.id]) {
        variantDrafts[ch.id] = { variantId: '', name: '', look: '' }
      }
    }
  } catch (err) {
    flash('err', err instanceof Error ? err.message : '載入角色表失敗')
  }
}

async function handleCreateCharacter() {
  if (!token.value || !activeProject.value) return
  if (!newCharForm.charId.trim() || !newCharForm.name.trim()) {
    flash('err', '請輸入角色代碼（如 aoi）與名稱')
    return
  }
  try {
    const created = await createCharacter(token.value, activeProject.value.id, {
      charId: newCharForm.charId.trim(),
      name: newCharForm.name.trim(),
      look: newCharForm.look.trim(),
      note: newCharForm.note.trim() || undefined,
    })
    characters.value.push(created)
    variantDrafts[created.id] = { variantId: '', name: '', look: '' }
    newCharForm.charId = ''
    newCharForm.name = ''
    newCharForm.look = ''
    newCharForm.note = ''
    flash('ok', `已新增角色「${created.name}」`)
  } catch (err) {
    flash('err', err instanceof Error ? err.message : '新增角色失敗')
  }
}

function startEditCharacter(ch: MangaCharacter) {
  editingCharId.value = ch.id
  editCharForm.charId = ch.charId
  editCharForm.name = ch.name
  editCharForm.look = ch.look
  editCharForm.note = ch.note ?? ''
}

async function handleSaveCharacter(ch: MangaCharacter) {
  if (!token.value || !activeProject.value) return
  try {
    const updated = await updateCharacter(token.value, activeProject.value.id, ch.id, {
      charId: editCharForm.charId.trim(),
      name: editCharForm.name.trim(),
      look: editCharForm.look.trim(),
      note: editCharForm.note.trim(),
    })
    const idx = characters.value.findIndex((item) => item.id === ch.id)
    if (idx >= 0) characters.value[idx] = updated
    editingCharId.value = null
    flash('ok', `已更新角色「${updated.name}」`)
  } catch (err) {
    flash('err', err instanceof Error ? err.message : '更新角色失敗')
  }
}

async function handleDeleteCharacter(ch: MangaCharacter) {
  if (!token.value || !activeProject.value) return
  if (!window.confirm(`確定要刪除角色「${ch.name} (${ch.charId})」嗎？`)) return
  try {
    await deleteCharacter(token.value, activeProject.value.id, ch.id)
    characters.value = characters.value.filter((c) => c.id !== ch.id)
    flash('ok', `已刪除角色「${ch.name}」`)
  } catch (err) {
    flash('err', err instanceof Error ? err.message : '刪除角色失敗')
  }
}

async function handleAddVariant(ch: MangaCharacter) {
  if (!token.value || !activeProject.value) return
  const draft = variantDrafts[ch.id]
  if (!draft || !draft.variantId.trim() || !draft.name.trim()) {
    flash('err', '請輸入變種代碼（如 hiking）與名稱')
    return
  }
  try {
    const added = await addCharacterVariant(token.value, activeProject.value.id, ch.id, {
      variantId: draft.variantId.trim(),
      name: draft.name.trim(),
      look: draft.look.trim(),
    })
    ch.variants.push(added)
    draft.variantId = ''
    draft.name = ''
    draft.look = ''
    flash('ok', `已新增服裝變種「${added.name}」`)
  } catch (err) {
    flash('err', err instanceof Error ? err.message : '新增變種失敗')
  }
}

async function handleDeleteVariant(ch: MangaCharacter, variantId: number) {
  if (!token.value || !activeProject.value) return
  try {
    await deleteCharacterVariant(token.value, activeProject.value.id, ch.id, variantId)
    ch.variants = ch.variants.filter((v) => v.id !== variantId)
    flash('ok', '已刪除服裝變種')
  } catch (err) {
    flash('err', err instanceof Error ? err.message : '刪除變種失敗')
  }
}

// ---- Pages ----
async function loadPages(projectId: number) {
  if (!token.value) return
  try {
    pages.value = await listPages(token.value, projectId)
  } catch (err) {
    flash('err', err instanceof Error ? err.message : '載入頁面失敗')
  }
}

async function selectPage(pageId: number) {
  if (!activeProject.value || !token.value) return
  stopJobPolling()
  activePageId.value = pageId
  selectedItemId.value = null
  compilePreviewText.value = null
  compileIssues.value = []
  compileErrorMessage.value = null
  dirty.value = false

  const page = pages.value.find((p) => p.id === pageId)
  if (page) {
    pageTitle.value = page.title
    layout.value = parseLayout(page.layoutJson, activeProject.value)
  }

  await Promise.all([loadVersions(pageId), loadLatestJob(pageId)])
}

async function loadVersions(pageId: number) {
  if (!token.value) return
  try {
    versions.value = await listPageVersions(token.value, pageId)
  } catch {
    versions.value = []
  }
}

async function loadLatestJob(pageId: number) {
  if (!token.value) return
  try {
    const jobs = await listPageJobs(token.value, pageId)
    activeJob.value = jobs[0] ?? null
    if (activeJob.value && (activeJob.value.status === 'QUEUED' || activeJob.value.status === 'RUNNING')) {
      startJobPolling(activeJob.value.id)
    }
  } catch {
    activeJob.value = null
  }
}

async function handleCreatePage() {
  if (!token.value || !activeProject.value) return
  try {
    const created = await createPage(token.value, activeProject.value.id, {})
    pages.value.push(created)
    await selectPage(created.id)
    flash('ok', `已新增「${created.title}」`)
  } catch (err) {
    flash('err', err instanceof Error ? err.message : '新增頁面失敗')
  }
}

async function handleDeletePage(pageId: number) {
  if (!token.value || !activeProject.value) return
  if (!window.confirm('確定要刪除此頁面與所有版本嗎？')) return
  try {
    await deletePage(token.value, pageId)
    pages.value = pages.value.filter((p) => p.id !== pageId)
    if (activePageId.value === pageId) {
      if (pages.value.length > 0) {
        await selectPage(pages.value[0]!.id)
      } else {
        activePageId.value = null
        versions.value = []
        activeJob.value = null
        layout.value = emptyLayout(
          activeProject.value.canvasW,
          activeProject.value.canvasH,
          activeProject.value.style,
        )
      }
    }
    flash('ok', '已刪除頁面')
  } catch (err) {
    flash('err', err instanceof Error ? err.message : '刪除頁面失敗')
  }
}

async function handleSavePage(silent = false): Promise<boolean> {
  if (!token.value || !activePageId.value) return false
  savingPage.value = true
  try {
    const updated = await updatePage(token.value, activePageId.value, {
      title: pageTitle.value.trim() || '未命名頁面',
      layoutJson: JSON.stringify(layout.value),
    })
    const idx = pages.value.findIndex((p) => p.id === updated.id)
    if (idx >= 0) pages.value[idx] = updated
    dirty.value = false
    if (!silent) flash('ok', '頁面已儲存')
    return true
  } catch (err) {
    flash('err', err instanceof Error ? err.message : '儲存頁面失敗')
    return false
  } finally {
    savingPage.value = false
  }
}

// ---- Canvas Item Operations ----
function nextItemId(type: MangaLayoutItemType): string {
  const prefix = type === 'panel' ? 'pn' : type === 'character' ? 'ch' : 'bb'
  let n = layout.value.items.filter((i) => i.type === type).length + 1
  while (layout.value.items.some((i) => i.id === `${prefix}_${n}`)) {
    n += 1
  }
  return `${prefix}_${n}`
}

function addItem(type: MangaLayoutItemType) {
  const [cw, ch] = layout.value.size
  const id = nextItemId(type)
  const offset = (layout.value.items.length % 5) * 24

  let item: MangaLayoutItem
  if (type === 'panel') {
    const w = Math.min(cw - 40, Math.round(cw * 0.45))
    const h = Math.min(ch - 40, Math.round(ch * 0.35))
    item = {
      type: 'panel',
      id,
      bbox: [20 + offset, 20 + offset, Math.min(cw, 20 + offset + w), Math.min(ch, 20 + offset + h)],
      desc: '',
    }
  } else if (type === 'character') {
    const firstChar = characters.value[0]
    item = {
      type: 'character',
      id,
      ref: firstChar?.charId ?? '',
      variant: firstChar?.variants[0]?.variantId ?? '',
      bbox: [
        Math.min(cw - 200, 60 + offset),
        Math.min(ch - 260, 80 + offset),
        Math.min(cw, 260 + offset),
        Math.min(ch, 340 + offset),
      ],
      desc: '',
    }
  } else {
    item = {
      type: 'bubble',
      id,
      kind: 'speech',
      text: '台詞內容',
      bbox: [
        Math.min(cw - 180, 80 + offset),
        Math.min(ch - 140, 60 + offset),
        Math.min(cw, 240 + offset),
        Math.min(ch, 180 + offset),
      ],
      desc: '',
    }
  }

  layout.value.items.push(item)
  selectedItemId.value = item.id
  dirty.value = true
}

function duplicateSelectedItem() {
  const src = selectedItem.value
  if (!src) return
  const [cw, ch] = layout.value.size
  const [x1, y1, x2, y2] = src.bbox
  const w = x2 - x1
  const h = y2 - y1
  const nx1 = Math.min(cw - w, x1 + 24)
  const ny1 = Math.min(ch - h, y1 + 24)
  const copy: MangaLayoutItem = {
    ...src,
    id: nextItemId(src.type),
    bbox: [nx1, ny1, nx1 + w, ny1 + h],
  }
  layout.value.items.push(copy)
  selectedItemId.value = copy.id
  dirty.value = true
}

function deleteSelectedItem() {
  if (!selectedItemId.value) return
  layout.value.items = layout.value.items.filter((it) => it.id !== selectedItemId.value)
  selectedItemId.value = null
  dirty.value = true
}

function onUpdateBbox(payload: { id: string; bbox: [number, number, number, number] }) {
  const target = layout.value.items.find((it) => it.id === payload.id)
  if (!target) return
  target.bbox = payload.bbox
  dirty.value = true
}

function onBboxInput(index: number, rawValue: string) {
  if (!selectedItem.value) return
  const num = Number(rawValue)
  if (!Number.isFinite(num)) return
  const next: [number, number, number, number] = [...selectedItem.value.bbox]
  next[index] = Math.round(num)
  selectedItem.value.bbox = next
  dirty.value = true
}

function addCastEntry() {
  const firstChar = characters.value[0]
  layout.value.cast.push({
    ref: firstChar?.charId ?? '',
    variant: firstChar?.variants[0]?.variantId ?? '',
  })
  dirty.value = true
}

function removeCastEntry(index: number) {
  layout.value.cast.splice(index, 1)
  dirty.value = true
}

// ---- Compile Preview & Generate ----
async function handleCompilePreview() {
  if (!token.value || !activePageId.value) return
  if (dirty.value) {
    const ok = await handleSavePage(true)
    if (!ok) return
  }
  compileIssues.value = []
  compileErrorMessage.value = null
  try {
    const res = await compilePagePreview(token.value, activePageId.value)
    compilePreviewText.value = res.promptText
  } catch (err) {
    compilePreviewText.value = null
    if (err instanceof MangaApiError) {
      compileErrorMessage.value = err.message
      compileIssues.value = err.issues
    } else {
      compileErrorMessage.value = err instanceof Error ? err.message : '編譯失敗'
    }
  }
}

async function handleGenerate() {
  if (!token.value || !activePageId.value) return
  if (dirty.value) {
    const ok = await handleSavePage(true)
    if (!ok) return
  }
  compileIssues.value = []
  compileErrorMessage.value = null
  try {
    const job = await generatePage(token.value, activePageId.value, {})
    activeJob.value = job
    flash('ok', `已建立生成任務 #${job.id}（排隊中）`)
    startJobPolling(job.id)
    void refreshWorkerStatus()
  } catch (err) {
    if (err instanceof MangaApiError) {
      compileErrorMessage.value = err.message
      compileIssues.value = err.issues
      flash('err', err.message)
    } else {
      flash('err', err instanceof Error ? err.message : '建立生成任務失敗')
    }
  }
}

function startJobPolling(jobId: number) {
  stopJobPolling()
  jobPollTimer = window.setInterval(async () => {
    if (!token.value) return
    try {
      const updated = await getJob(token.value, jobId)
      activeJob.value = updated
      if (updated.status === 'DONE' || updated.status === 'FAILED') {
        stopJobPolling()
        if (updated.status === 'DONE' && activePageId.value) {
          await loadVersions(activePageId.value)
          if (activeProject.value) await loadPages(activeProject.value.id)
          flash('ok', `任務 #${updated.id} 生成完成！`)
        } else if (updated.status === 'FAILED') {
          flash('err', `任務 #${updated.id} 失敗：${updated.errorMessage || '未知錯誤'}`)
        }
        void refreshWorkerStatus()
      }
    } catch {
      // keep polling on transient error
    }
  }, 2500)
}

function stopJobPolling() {
  if (jobPollTimer !== null) {
    clearInterval(jobPollTimer)
    jobPollTimer = null
  }
}

// ---- Excel Import ----
function triggerExcelPicker() {
  excelInputRef.value?.click()
}

async function handleExcelFileChange(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file || !token.value || !activeProject.value) return

  importingExcel.value = true
  try {
    const res = await importExcel(token.value, activeProject.value.id, file)
    flash('ok', `Excel 匯入成功：新增 ${res.createdPages} 頁並排入 ${res.createdJobs} 個生成任務`)
    await loadPages(activeProject.value.id)
    if (res.items.length > 0) {
      await selectPage(res.items[0]!.pageId)
    }
    void refreshWorkerStatus()
  } catch (err) {
    flash('err', err instanceof Error ? err.message : 'Excel 匯入失敗')
  } finally {
    importingExcel.value = false
  }
}

watch(
  () => layout.value.scene,
  () => {
    if (activePageId.value) dirty.value = true
  },
)

onMounted(async () => {
  await Promise.all([loadProjects(), refreshWorkerStatus()])
  workerStatusTimer = window.setInterval(() => {
    void refreshWorkerStatus()
  }, 15000)
})

onBeforeUnmount(() => {
  stopJobPolling()
  if (workerStatusTimer !== null) {
    clearInterval(workerStatusTimer)
  }
})
</script>

<template>
  <article class="manga-studio">
    <!-- Top Header & Worker Status Light -->
    <header class="studio-header">
      <div class="header-left">
        <p class="section-kicker">MOSS Manga Studio</p>
        <h1>
          <template v-if="activeProject">
            <button class="link-back" type="button" @click="backToProjects">← 專案列表</button>
            <span class="sep">/</span>
            {{ activeProject.name }}
            <span class="project-badge">
              {{ activeProject.canvasW }}×{{ activeProject.canvasH }} ·
              {{ activeProject.style === 'mono' ? '黑白' : '彩色' }}
            </span>
          </template>
          <template v-else>漫畫製作</template>
        </h1>
      </div>

      <div class="worker-light" :class="{ online: workerStatus?.online }">
        <span class="status-dot" aria-hidden="true"></span>
        <div class="worker-info">
          <strong>Colab Worker：{{ workerStatus?.online ? '在線' : '離線' }}</strong>
          <small>
            最近心跳：{{ formatTime(workerStatus?.lastHeartbeatAt) }}
            <template v-if="workerStatus">
              · 排隊 {{ workerStatus.queuedCount }} / 生成中 {{ workerStatus.runningCount }}
            </template>
          </small>
        </div>
        <button class="btn-ghost" type="button" @click="refreshWorkerStatus">更新</button>
      </div>
    </header>

    <p v-if="notice" class="notice-bar" :class="notice.kind">
      <span>{{ notice.text }}</span>
      <button type="button" class="notice-close" @click="notice = null">×</button>
    </p>

    <!-- VIEW 1: Project List -->
    <section v-if="!activeProject" class="projects-section">
      <form class="create-project-card" @submit.prevent="handleCreateProject">
        <h2>建立新漫畫專案</h2>
        <div class="form-row">
          <label class="field grow">
            <span>專案名稱</span>
            <input v-model="newProjectForm.name" type="text" placeholder="例如：放學後的植物園 第 1 話" required />
          </label>
          <label class="field">
            <span>寬度 (px)</span>
            <input v-model.number="newProjectForm.canvasW" type="number" min="256" max="4096" step="64" />
          </label>
          <label class="field">
            <span>高度 (px)</span>
            <input v-model.number="newProjectForm.canvasH" type="number" min="256" max="4096" step="64" />
          </label>
          <label class="field">
            <span>風格</span>
            <select v-model="newProjectForm.style">
              <option value="color">彩色（color）</option>
              <option value="mono">黑白（mono）</option>
            </select>
          </label>
          <button class="btn-primary" type="submit">建立專案</button>
        </div>
      </form>

      <div v-if="loadingProjects" class="empty-hint">載入專案列表中...</div>
      <div v-else-if="projects.length === 0" class="empty-hint">尚無漫畫專案，請先建立一個新專案。</div>
      <div v-else class="project-grid">
        <div v-for="proj in projects" :key="proj.id" class="project-card">
          <div class="project-card-head">
            <h3>{{ proj.name }}</h3>
            <span class="pill">{{ proj.style === 'mono' ? '黑白' : '彩色' }}</span>
          </div>
          <p class="project-meta">畫布 {{ proj.canvasW }} × {{ proj.canvasH }} px</p>
          <p class="project-meta">更新：{{ formatTime(proj.updatedAt) }}</p>
          <div class="project-actions">
            <button class="btn-primary" type="button" @click="openProject(proj)">進入專案 →</button>
            <button class="btn-danger-ghost" type="button" @click="handleDeleteProject(proj)">刪除</button>
          </div>
        </div>
      </div>
    </section>

    <!-- INSIDE PROJECT: Tabs (Editor / Characters) -->
    <section v-else class="workspace-shell">
      <div class="workspace-tabs">
        <button
          type="button"
          class="tab-btn"
          :class="{ active: activeTab === 'editor' }"
          @click="activeTab = 'editor'"
        >
          頁面編輯器（{{ pages.length }} 頁）
        </button>
        <button
          type="button"
          class="tab-btn"
          :class="{ active: activeTab === 'characters' }"
          @click="activeTab = 'characters'"
        >
          角色表（{{ characters.length }} 位）
        </button>

        <div class="tab-spacer"></div>

        <input
          ref="excelInputRef"
          type="file"
          accept=".xlsx"
          class="hidden-input"
          @change="handleExcelFileChange"
        />
        <button
          type="button"
          class="btn-secondary"
          :disabled="importingExcel"
          @click="triggerExcelPicker"
        >
          {{ importingExcel ? '匯入中...' : '匯入 Excel (.xlsx)' }}
        </button>
      </div>

      <!-- VIEW 2: Character Sheet -->
      <div v-if="activeTab === 'characters'" class="characters-view">
        <form class="panel-card" @submit.prevent="handleCreateCharacter">
          <h2>新增角色</h2>
          <div class="char-form-grid">
            <label class="field">
              <span>角色代碼 (char_id)</span>
              <input v-model="newCharForm.charId" type="text" placeholder="例如：aoi" required />
            </label>
            <label class="field">
              <span>角色名稱</span>
              <input v-model="newCharForm.name" type="text" placeholder="例如：葵" required />
            </label>
            <label class="field span-2">
              <span>英文外貌描述 (look)</span>
              <textarea
                v-model="newCharForm.look"
                rows="2"
                placeholder="1girl, short dark blue hair, amber eyes, gentle expression"
              ></textarea>
            </label>
            <label class="field span-2">
              <span>備註 (note)</span>
              <input v-model="newCharForm.note" type="text" placeholder="選填：性格、身高或分鏡提醒" />
            </label>
          </div>
          <button class="btn-primary" type="submit">新增角色</button>
        </form>

        <div v-if="characters.length === 0" class="empty-hint">
          尚未建立角色。新增角色後，頁面編輯器即可直接引用並自動編譯外貌描述。
        </div>

        <div v-else class="char-list">
          <div v-for="ch in characters" :key="ch.id" class="panel-card char-card">
            <template v-if="editingCharId === ch.id">
              <div class="char-form-grid">
                <label class="field">
                  <span>char_id</span>
                  <input v-model="editCharForm.charId" type="text" />
                </label>
                <label class="field">
                  <span>名稱</span>
                  <input v-model="editCharForm.name" type="text" />
                </label>
                <label class="field span-2">
                  <span>英文外貌 (look)</span>
                  <textarea v-model="editCharForm.look" rows="2"></textarea>
                </label>
                <label class="field span-2">
                  <span>備註</span>
                  <input v-model="editCharForm.note" type="text" />
                </label>
              </div>
              <div class="row-actions">
                <button class="btn-primary" type="button" @click="handleSaveCharacter(ch)">儲存</button>
                <button class="btn-ghost" type="button" @click="editingCharId = null">取消</button>
              </div>
            </template>

            <template v-else>
              <div class="char-head">
                <div>
                  <h3>
                    {{ ch.name }}
                    <code class="code-tag">{{ ch.charId }}</code>
                  </h3>
                  <p class="char-look">{{ ch.look || '（未填寫英文外貌）' }}</p>
                  <p v-if="ch.note" class="char-note">備註：{{ ch.note }}</p>
                </div>
                <div class="row-actions">
                  <button class="btn-ghost" type="button" @click="startEditCharacter(ch)">編輯</button>
                  <button class="btn-danger-ghost" type="button" @click="handleDeleteCharacter(ch)">刪除</button>
                </div>
              </div>

              <!-- Outfit Variants -->
              <div class="variants-box">
                <h4>服裝變種（{{ ch.variants.length }}）</h4>
                <ul v-if="ch.variants.length > 0" class="variant-list">
                  <li v-for="v in ch.variants" :key="v.id" class="variant-row">
                    <div>
                      <strong>{{ v.name }}</strong>
                      <code class="code-tag">{{ v.variantId }}</code>
                      <span class="variant-look">{{ v.look }}</span>
                    </div>
                    <button
                      class="btn-danger-ghost"
                      type="button"
                      @click="handleDeleteVariant(ch, v.id)"
                    >
                      刪除
                    </button>
                  </li>
                </ul>

                <div v-if="variantDrafts[ch.id]" class="variant-add-row">
                  <input
                    v-model="variantDrafts[ch.id]!.variantId"
                    type="text"
                    placeholder="variant_id（如 hiking）"
                  />
                  <input v-model="variantDrafts[ch.id]!.name" type="text" placeholder="服裝名稱（如 登山服）" />
                  <input
                    v-model="variantDrafts[ch.id]!.look"
                    type="text"
                    placeholder="英文服裝描述（如 olive jacket, backpack）"
                    class="grow"
                  />
                  <button class="btn-secondary" type="button" @click="handleAddVariant(ch)">新增變種</button>
                </div>
              </div>
            </template>
          </div>
        </div>
      </div>

      <!-- VIEW 3: Page Editor -->
      <div v-else class="editor-view">
        <!-- Page Switcher Bar -->
        <div class="page-switcher">
          <div class="page-pills">
            <button
              v-for="pg in pages"
              :key="pg.id"
              type="button"
              class="page-pill"
              :class="{ active: pg.id === activePageId }"
              @click="selectPage(pg.id)"
            >
              <span>P{{ pg.pageIndex }} · {{ pg.title }}</span>
              <span v-if="pg.latestJobStatus" class="mini-status" :class="pg.latestJobStatus.toLowerCase()">
                {{ pg.latestJobStatus }}
              </span>
            </button>
          </div>
          <div class="page-switcher-actions">
            <button class="btn-primary" type="button" @click="handleCreatePage">+ 新增頁面</button>
            <button
              v-if="activePageId"
              class="btn-danger-ghost"
              type="button"
              @click="handleDeletePage(activePageId)"
            >
              刪除本頁
            </button>
          </div>
        </div>

        <div v-if="!activePage" class="empty-hint">
          目前專案尚無頁面。請點擊「+ 新增頁面」或「匯入 Excel (.xlsx)」。
        </div>

        <template v-else>
          <!-- Editor Toolbar -->
          <div class="editor-toolbar">
            <div class="toolbar-group">
              <button class="btn-secondary" type="button" @click="addItem('panel')">+ Panel</button>
              <button class="btn-secondary" type="button" @click="addItem('character')">+ Character</button>
              <button class="btn-secondary" type="button" @click="addItem('bubble')">+ Bubble</button>
              <button class="btn-ghost" type="button" :disabled="!selectedItem" @click="duplicateSelectedItem">
                複製
              </button>
              <button class="btn-danger-ghost" type="button" :disabled="!selectedItem" @click="deleteSelectedItem">
                刪除元素
              </button>
              <label v-if="latestVersionUrl" class="bg-toggle">
                <input v-model="showBgOverlay" type="checkbox" />
                <span>疊加最新成品圖</span>
              </label>
            </div>

            <div class="toolbar-group">
              <button class="btn-ghost" type="button" :disabled="savingPage" @click="handleSavePage(false)">
                {{ savingPage ? '儲存中...' : dirty ? '儲存頁面 *' : '已儲存' }}
              </button>
              <button class="btn-secondary" type="button" @click="handleCompilePreview">編譯預覽</button>
              <button class="btn-primary" type="button" @click="handleGenerate">生成</button>
            </div>
          </div>

          <!-- Active Job Status Banner -->
          <div v-if="activeJob" class="job-banner" :class="activeJob.status.toLowerCase()">
            <div>
              <strong>任務 #{{ activeJob.id }}：</strong>
              <span v-if="activeJob.status === 'QUEUED'">排隊中（等待 Colab Worker 領取）</span>
              <span v-else-if="activeJob.status === 'RUNNING'">
                生成中（Worker：{{ activeJob.workerId || 'colab' }}，心跳 {{ formatTime(activeJob.heartbeatAt) }}）
              </span>
              <span v-else-if="activeJob.status === 'DONE'">生成完成（Seed: {{ activeJob.seed }}）</span>
              <span v-else>失敗：{{ activeJob.errorMessage || '未知錯誤' }}</span>
            </div>
            <button
              v-if="activeJob.status === 'DONE' && activeJob.latestVersion"
              class="btn-ghost"
              type="button"
              @click="lightboxVersion = activeJob.latestVersion"
            >
              檢視大圖
            </button>
          </div>

          <!-- Validation Errors / Compile Preview -->
          <div v-if="compileErrorMessage" class="compile-error-box">
            <strong>{{ compileErrorMessage }}</strong>
            <ul v-if="compileIssues.length > 0">
              <li v-for="(issue, i) in compileIssues" :key="i">
                <code>{{ issue.itemId }}.{{ issue.field }}</code>：{{ issue.reason }}
              </li>
            </ul>
          </div>

          <div v-if="compilePreviewText !== null" class="compile-preview-box">
            <div class="compile-preview-head">
              <strong>編譯後 Prompt 預覽（唯讀）</strong>
              <button class="btn-ghost" type="button" @click="compilePreviewText = null">收合</button>
            </div>
            <textarea :value="compilePreviewText" readonly rows="8"></textarea>
          </div>

          <!-- Main Split: Left Canvas + Right Inspector -->
          <div class="editor-grid">
            <div class="canvas-column">
              <MangaCanvasEditor
                :canvas-width="layout.size[0]"
                :canvas-height="layout.size[1]"
                :items="layout.items"
                :selected-id="selectedItemId"
                :background-image-url="latestVersionUrl"
                :show-background="showBgOverlay"
                @select="selectedItemId = $event"
                @update-bbox="onUpdateBbox"
              />
            </div>

            <aside class="inspector-column">
              <!-- Selected Item Panel -->
              <div class="panel-card">
                <h3>
                  <template v-if="selectedItem">
                    元素屬性：<code>{{ selectedItem.id }}</code>（{{ selectedItem.type }}）
                  </template>
                  <template v-else>元素屬性（請點選畫布上的框）</template>
                </h3>

                <template v-if="selectedItem">
                  <label class="field">
                    <span>元素 ID</span>
                    <input v-model="selectedItem.id" type="text" @input="dirty = true" />
                  </label>

                  <div class="bbox-grid">
                    <label class="field">
                      <span>x1</span>
                      <input
                        :value="selectedItem.bbox[0]"
                        type="number"
                        step="1"
                        @input="onBboxInput(0, ($event.target as HTMLInputElement).value)"
                      />
                    </label>
                    <label class="field">
                      <span>y1</span>
                      <input
                        :value="selectedItem.bbox[1]"
                        type="number"
                        step="1"
                        @input="onBboxInput(1, ($event.target as HTMLInputElement).value)"
                      />
                    </label>
                    <label class="field">
                      <span>x2</span>
                      <input
                        :value="selectedItem.bbox[2]"
                        type="number"
                        step="1"
                        @input="onBboxInput(2, ($event.target as HTMLInputElement).value)"
                      />
                    </label>
                    <label class="field">
                      <span>y2</span>
                      <input
                        :value="selectedItem.bbox[3]"
                        type="number"
                        step="1"
                        @input="onBboxInput(3, ($event.target as HTMLInputElement).value)"
                      />
                    </label>
                  </div>

                  <template v-if="selectedItem.type === 'character'">
                    <label class="field">
                      <span>角色 (ref)</span>
                      <select
                        v-model="selectedItem.ref"
                        @change="
                          () => {
                            if (selectedItem) selectedItem.variant = ''
                            dirty = true
                          }
                        "
                      >
                        <option value="">-- 請選擇角色 --</option>
                        <option v-for="c in characters" :key="c.id" :value="c.charId">
                          {{ c.name }} ({{ c.charId }})
                        </option>
                      </select>
                    </label>

                    <label class="field">
                      <span>服裝變種 (variant)</span>
                      <select v-model="selectedItem.variant" @change="dirty = true">
                        <option value="">預設外貌</option>
                        <option
                          v-for="v in selectedCharacterObj?.variants ?? []"
                          :key="v.id"
                          :value="v.variantId"
                        >
                          {{ v.name }} ({{ v.variantId }})
                        </option>
                      </select>
                    </label>
                  </template>

                  <template v-if="selectedItem.type === 'bubble'">
                    <label class="field">
                      <span>對白框類型 (kind)</span>
                      <select v-model="selectedItem.kind" @change="dirty = true">
                        <option value="speech">speech（一般對白）</option>
                        <option value="thought">thought（內心獨白）</option>
                        <option value="shout">shout（喊叫）</option>
                        <option value="narration">narration（旁白）</option>
                      </select>
                    </label>

                    <label class="field">
                      <span>台詞 (text)</span>
                      <textarea
                        v-model="selectedItem.text"
                        rows="3"
                        placeholder="輸入中文台詞（編譯時將自動轉為直書氣泡格式）"
                        @input="dirty = true"
                      ></textarea>
                    </label>
                  </template>

                  <label class="field">
                    <span>畫面描述 (desc)</span>
                    <textarea
                      v-model="selectedItem.desc"
                      rows="3"
                      placeholder="英文或中英混合的分鏡/動作/鏡頭描述"
                      @input="dirty = true"
                    ></textarea>
                  </label>
                </template>
                <p v-else class="muted-copy">
                  在左側畫布點選任一 panel、character 或 bubble，即可拖曳位置、拖角縮放，並在此編輯細節。
                </p>
              </div>

              <!-- Page Settings -->
              <div class="panel-card">
                <h3>頁面設定</h3>
                <label class="field">
                  <span>頁面標題</span>
                  <input v-model="pageTitle" type="text" @input="dirty = true" />
                </label>
                <label class="field">
                  <span>整體場景描述 (scene)</span>
                  <textarea
                    v-model="layout.scene"
                    rows="3"
                    placeholder="描述這一頁的整體氛圍、光影、地點與節奏"
                  ></textarea>
                </label>

                <div class="cast-header">
                  <span>本頁登場角色 (cast)</span>
                  <button class="btn-ghost" type="button" @click="addCastEntry">+ 加入</button>
                </div>
                <div v-for="(entry, idx) in layout.cast" :key="idx" class="cast-row">
                  <select v-model="entry.ref" @change="dirty = true">
                    <option value="">角色</option>
                    <option v-for="c in characters" :key="c.id" :value="c.charId">
                      {{ c.name }} ({{ c.charId }})
                    </option>
                  </select>
                  <select v-model="entry.variant" @change="dirty = true">
                    <option value="">預設</option>
                    <option
                      v-for="v in characters.find((c) => c.charId === entry.ref)?.variants ?? []"
                      :key="v.id"
                      :value="v.variantId"
                    >
                      {{ v.name }}
                    </option>
                  </select>
                  <button class="btn-danger-ghost" type="button" @click="removeCastEntry(idx)">×</button>
                </div>
              </div>
            </aside>
          </div>

          <!-- Version Strip -->
          <section class="versions-section panel-card">
            <div class="versions-head">
              <h3>成品版本列（{{ versions.length }}）</h3>
              <button class="btn-ghost" type="button" @click="activePageId && loadVersions(activePageId)">
                重新整理
              </button>
            </div>

            <div v-if="versions.length === 0" class="muted-copy">
              尚無生成版本。按下「生成」後，Colab Worker 完成時會自動回傳成品圖並出現在這裡。
            </div>
            <div v-else class="version-strip">
              <button
                v-for="ver in versions"
                :key="ver.id"
                type="button"
                class="version-thumb"
                @click="lightboxVersion = ver"
              >
                <img :src="ver.imageUrl" :alt="`版本 #${ver.id}`" />
                <div class="version-meta">
                  <span>#{{ ver.id }}</span>
                  <small>Seed {{ ver.seed }}</small>
                </div>
              </button>
            </div>
          </section>
        </template>
      </div>
    </section>

    <!-- Lightbox Modal for Version Detail -->
    <div v-if="lightboxVersion" class="modal-backdrop" @click.self="lightboxVersion = null">
      <div class="modal-dialog">
        <div class="modal-head">
          <h3>版本 #{{ lightboxVersion.id }} · Seed {{ lightboxVersion.seed }}</h3>
          <button class="btn-ghost" type="button" @click="lightboxVersion = null">關閉</button>
        </div>
        <div class="modal-body">
          <div class="modal-image-wrap">
            <img :src="lightboxVersion.imageUrl" :alt="`版本 #${lightboxVersion.id}`" />
          </div>
          <div class="modal-meta">
            <p class="muted-copy">建立時間：{{ formatTime(lightboxVersion.createdAt) }}</p>
            <label class="field">
              <span>當時使用的完整 Prompt</span>
              <textarea :value="lightboxVersion.promptText" readonly rows="12"></textarea>
            </label>
            <a :href="lightboxVersion.imageUrl" target="_blank" rel="noopener noreferrer" class="btn-secondary">
              在新分頁開啟原圖 ↗
            </a>
          </div>
        </div>
      </div>
    </div>
  </article>
</template>

<style scoped>
.manga-studio {
  width: min(1360px, calc(100% - 2rem));
  margin: 0 auto;
  padding: 1.25rem 0 3rem;
}

.studio-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  margin-bottom: 1.25rem;
}

.studio-header h1 {
  margin: 0.2rem 0 0;
  font-size: clamp(1.4rem, 2.8vw, 2rem);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}

.link-back {
  background: transparent;
  border: 0;
  padding: 0;
  color: var(--color-accent);
  cursor: pointer;
  font-size: 0.95rem;
}

.sep {
  color: var(--color-text-muted);
}

.project-badge {
  font-size: 0.78rem;
  padding: 0.2rem 0.55rem;
  border: 1px solid var(--color-border);
  background: var(--color-background-soft);
  color: var(--color-text-muted);
  font-weight: 400;
}

.worker-light {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.55rem 0.85rem;
  border: 1px solid var(--color-border);
  background: var(--color-background-soft);
}

.status-dot {
  width: 11px;
  height: 11px;
  border-radius: 50%;
  background: #c25b5b;
  box-shadow: 0 0 8px rgba(194, 91, 91, 0.7);
  flex-shrink: 0;
}

.worker-light.online .status-dot {
  background: #52c480;
  box-shadow: 0 0 10px rgba(82, 196, 128, 0.8);
}

.worker-info {
  display: flex;
  flex-direction: column;
  line-height: 1.3;
  font-size: 0.82rem;
}

.worker-info small {
  color: var(--color-text-muted);
  font-size: 0.74rem;
}

.notice-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 0.65rem 0.9rem;
  margin-bottom: 1rem;
  border: 1px solid var(--color-border);
  font-size: 0.9rem;
}

.notice-bar.ok {
  border-color: rgba(82, 196, 128, 0.45);
  background: rgba(82, 196, 128, 0.08);
  color: #b7f0cc;
}

.notice-bar.err {
  border-color: rgba(224, 102, 102, 0.55);
  background: rgba(224, 102, 102, 0.1);
  color: #f8bcbc;
}

.notice-close {
  background: transparent;
  border: 0;
  color: inherit;
  cursor: pointer;
  font-size: 1.1rem;
}

.create-project-card,
.panel-card {
  border: 1px solid var(--color-border);
  background: var(--color-background-soft);
  padding: 1.1rem 1.2rem;
}

.create-project-card h2,
.panel-card h2,
.panel-card h3 {
  margin: 0 0 0.8rem;
  font-size: 1.05rem;
}

.form-row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
  align-items: flex-end;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  font-size: 0.82rem;
  color: var(--color-text-muted);
  margin-bottom: 0.65rem;
}

.field.grow {
  flex: 1 1 220px;
}

.field input,
.field select,
.field textarea,
.variant-add-row input,
.cast-row select {
  width: 100%;
  padding: 0.48rem 0.65rem;
  border: 1px solid var(--color-border);
  background: var(--color-background);
  color: var(--color-heading);
  font-family: inherit;
  font-size: 0.88rem;
}

.field textarea {
  resize: vertical;
  line-height: 1.45;
}

.project-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(17.5rem, 1fr));
  gap: 1rem;
  margin-top: 1.25rem;
}

.project-card {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  padding: 1.15rem;
  border: 1px solid var(--color-border);
  background: var(--color-background-soft);
}

.project-card-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 0.5rem;
}

.project-card h3 {
  margin: 0;
  font-size: 1.1rem;
}

.project-meta {
  margin: 0;
  font-size: 0.82rem;
  color: var(--color-text-muted);
}

.project-actions {
  display: flex;
  justify-content: space-between;
  margin-top: 0.6rem;
}

.pill {
  font-size: 0.72rem;
  padding: 0.15rem 0.45rem;
  border: 1px solid rgba(196, 146, 74, 0.45);
  color: var(--color-accent);
}

.workspace-tabs {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
  border-bottom: 1px solid var(--color-border);
  padding-bottom: 0.75rem;
  margin-bottom: 1rem;
}

.tab-btn {
  padding: 0.45rem 0.95rem;
  border: 1px solid var(--color-border);
  background: var(--color-background-soft);
  color: var(--color-text);
  cursor: pointer;
}

.tab-btn.active {
  border-color: var(--color-accent);
  color: var(--color-accent);
  background: rgba(196, 146, 74, 0.1);
}

.tab-spacer {
  flex: 1;
}

.hidden-input {
  display: none;
}

.char-form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.65rem;
}

.span-2 {
  grid-column: span 2;
}

.char-list {
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
  margin-top: 1rem;
}

.char-head {
  display: flex;
  justify-content: space-between;
  gap: 1rem;
  align-items: flex-start;
}

.code-tag {
  font-family: 'JetBrains Mono', ui-monospace, monospace;
  font-size: 0.76rem;
  padding: 0.1rem 0.4rem;
  background: var(--color-background-mute);
  color: var(--color-accent);
  margin-left: 0.35rem;
}

.char-look {
  margin: 0.35rem 0 0;
  font-size: 0.86rem;
  font-family: 'JetBrains Mono', ui-monospace, monospace;
}

.char-note {
  margin: 0.25rem 0 0;
  font-size: 0.82rem;
  color: var(--color-text-muted);
}

.variants-box {
  margin-top: 0.9rem;
  padding-top: 0.75rem;
  border-top: 1px solid var(--color-border);
}

.variants-box h4 {
  margin: 0 0 0.5rem;
  font-size: 0.86rem;
  color: var(--color-text-muted);
}

.variant-list {
  list-style: none;
  padding: 0;
  margin: 0 0 0.65rem;
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}

.variant-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.6rem;
  padding: 0.4rem 0.55rem;
  background: var(--color-background);
  border: 1px solid var(--color-border);
  font-size: 0.84rem;
}

.variant-look {
  margin-left: 0.5rem;
  color: var(--color-text-muted);
  font-family: 'JetBrains Mono', ui-monospace, monospace;
  font-size: 0.8rem;
}

.variant-add-row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.variant-add-row input {
  flex: 1 1 140px;
}

.variant-add-row input.grow {
  flex: 2 1 240px;
}

.page-switcher {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 0.65rem;
  margin-bottom: 0.85rem;
}

.page-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.page-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.35rem 0.7rem;
  border: 1px solid var(--color-border);
  background: var(--color-background-soft);
  color: var(--color-text);
  font-size: 0.84rem;
  cursor: pointer;
}

.page-pill.active {
  border-color: var(--color-accent);
  color: var(--color-heading);
  background: rgba(196, 146, 74, 0.14);
}

.mini-status {
  font-size: 0.68rem;
  padding: 0.08rem 0.3rem;
  border-radius: 2px;
  text-transform: uppercase;
}

.mini-status.queued {
  background: rgba(229, 185, 107, 0.22);
  color: #e5b96b;
}

.mini-status.running {
  background: rgba(122, 178, 255, 0.22);
  color: #9ec5ff;
}

.mini-status.done {
  background: rgba(82, 196, 128, 0.22);
  color: #8ee2b6;
}

.mini-status.failed {
  background: rgba(224, 102, 102, 0.22);
  color: #f8bcbc;
}

.page-switcher-actions {
  display: flex;
  gap: 0.5rem;
}

.editor-toolbar {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 0.6rem;
  padding: 0.65rem 0.85rem;
  border: 1px solid var(--color-border);
  background: var(--color-background-soft);
  margin-bottom: 0.85rem;
}

.toolbar-group {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.45rem;
}

.bg-toggle {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  font-size: 0.82rem;
  color: var(--color-text-muted);
  margin-left: 0.4rem;
}

.job-banner {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.75rem;
  padding: 0.65rem 0.9rem;
  margin-bottom: 0.85rem;
  border: 1px solid var(--color-border);
  font-size: 0.88rem;
}

.job-banner.queued {
  border-color: rgba(229, 185, 107, 0.5);
  background: rgba(229, 185, 107, 0.08);
}

.job-banner.running {
  border-color: rgba(122, 178, 255, 0.55);
  background: rgba(122, 178, 255, 0.08);
}

.job-banner.done {
  border-color: rgba(82, 196, 128, 0.5);
  background: rgba(82, 196, 128, 0.08);
}

.job-banner.failed {
  border-color: rgba(224, 102, 102, 0.55);
  background: rgba(224, 102, 102, 0.08);
}

.compile-error-box {
  padding: 0.75rem 0.95rem;
  margin-bottom: 0.85rem;
  border: 1px solid rgba(224, 102, 102, 0.55);
  background: rgba(224, 102, 102, 0.1);
  color: #f8bcbc;
  font-size: 0.86rem;
}

.compile-error-box ul {
  margin: 0.4rem 0 0 1.2rem;
  padding: 0;
}

.compile-preview-box {
  padding: 0.8rem 0.95rem;
  margin-bottom: 0.85rem;
  border: 1px solid rgba(196, 146, 74, 0.45);
  background: var(--color-background-soft);
}

.compile-preview-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 0.5rem;
}

.compile-preview-box textarea {
  width: 100%;
  padding: 0.6rem;
  background: var(--color-background);
  border: 1px solid var(--color-border);
  color: var(--color-heading);
  font-family: 'JetBrains Mono', ui-monospace, monospace;
  font-size: 0.8rem;
  line-height: 1.45;
}

.editor-grid {
  display: grid;
  grid-template-columns: minmax(320px, 1.15fr) minmax(300px, 0.85fr);
  gap: 1rem;
  align-items: start;
}

.inspector-column {
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
}

.bbox-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 0.45rem;
}

.cast-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin: 0.5rem 0 0.4rem;
  font-size: 0.82rem;
  color: var(--color-text-muted);
}

.cast-row {
  display: grid;
  grid-template-columns: 1fr 1fr auto;
  gap: 0.4rem;
  margin-bottom: 0.4rem;
}

.versions-section {
  margin-top: 1rem;
}

.versions-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 0.65rem;
}

.versions-head h3 {
  margin: 0;
}

.version-strip {
  display: flex;
  gap: 0.75rem;
  overflow-x: auto;
  padding-bottom: 0.35rem;
}

.version-thumb {
  flex: 0 0 120px;
  padding: 0;
  border: 1px solid var(--color-border);
  background: var(--color-background);
  color: inherit;
  cursor: pointer;
  overflow: hidden;
  text-align: left;
}

.version-thumb:hover {
  border-color: var(--color-accent);
}

.version-thumb img {
  display: block;
  width: 120px;
  height: 154px;
  object-fit: cover;
}

.version-meta {
  display: flex;
  justify-content: space-between;
  padding: 0.25rem 0.4rem;
  font-size: 0.72rem;
  color: var(--color-text-muted);
}

.modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 50;
  background: rgba(0, 0, 0, 0.78);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1.25rem;
}

.modal-dialog {
  width: min(980px, 100%);
  max-height: 90vh;
  overflow: auto;
  border: 1px solid rgba(196, 146, 74, 0.45);
  background: var(--color-background-soft);
  padding: 1rem 1.2rem;
}

.modal-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 0.85rem;
}

.modal-body {
  display: grid;
  grid-template-columns: minmax(260px, 1.1fr) minmax(260px, 0.9fr);
  gap: 1rem;
}

.modal-image-wrap img {
  width: 100%;
  height: auto;
  display: block;
  border: 1px solid var(--color-border);
}

.modal-meta {
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
}

.row-actions {
  display: flex;
  gap: 0.45rem;
}

.btn-primary,
.btn-secondary,
.btn-ghost,
.btn-danger-ghost {
  padding: 0.42rem 0.82rem;
  font-size: 0.85rem;
  cursor: pointer;
  border: 1px solid transparent;
  transition: background-color 140ms ease, border-color 140ms ease;
}

.btn-primary {
  background: var(--color-accent);
  color: #121212;
  font-weight: 600;
}

.btn-primary:hover:not(:disabled) {
  background: var(--color-accent-hover);
}

.btn-secondary {
  background: var(--color-background-mute);
  border-color: rgba(196, 146, 74, 0.45);
  color: var(--color-heading);
}

.btn-secondary:hover:not(:disabled) {
  border-color: var(--color-accent);
}

.btn-ghost {
  background: transparent;
  border-color: var(--color-border);
  color: var(--color-text);
}

.btn-ghost:hover:not(:disabled) {
  border-color: var(--color-border-hover);
  color: var(--color-heading);
}

.btn-danger-ghost {
  background: transparent;
  border-color: rgba(224, 102, 102, 0.35);
  color: #f09a9a;
}

.btn-danger-ghost:hover:not(:disabled) {
  border-color: rgba(224, 102, 102, 0.75);
  background: rgba(224, 102, 102, 0.12);
}

button:disabled {
  opacity: 0.48;
  cursor: not-allowed;
}

.empty-hint,
.muted-copy {
  color: var(--color-text-muted);
  font-size: 0.88rem;
}

.empty-hint {
  padding: 2rem;
  text-align: center;
  border: 1px dashed var(--color-border);
  margin-top: 1rem;
}

@media (max-width: 900px) {
  .editor-grid,
  .modal-body {
    grid-template-columns: 1fr;
  }

  .char-form-grid {
    grid-template-columns: 1fr;
  }

  .span-2 {
    grid-column: span 1;
  }
}
</style>
