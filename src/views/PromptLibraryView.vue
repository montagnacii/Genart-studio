<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import markCrest from '@/assets/mark-crest.png'
import {
  ARTIST_CATEGORY_COLORS,
  artistCategoryColor,
  createArtistCategory,
  createCharacterCategory,
  deleteArtistCategory,
  deleteCharacterCategory,
  listArtistLibrary,
  listArtists,
  listCharacterCategories,
  listCharacterFacets,
  listCharacters,
  listModifiers,
  listPresets,
  lookupArtistMarks,
  lookupCharacterMarks,
  toggleArtistCategory,
  toggleArtistFavorite,
  toggleArtistTested,
  toggleCharacterCategory,
  updateArtistCategory,
  updateCharacterCategory,
  type ArtistCategory,
  type LensTag,
  type ModifierGroup,
  type ModifierTag,
  type PromptArtist,
  type PromptCharacter,
  type DrawSlot,
  type FacetGroup,
  type PromptPreset,
} from '@/api/promptLibraryApi'
import ArtistCompareModal from '@/components/prompt/ArtistCompareModal.vue'
import LibraryThumb from '@/components/prompt/LibraryThumb.vue'
import MultiCharacterStageModal, {
  type StageDepth,
  type StageHorizontal,
  type StagedCharacter,
} from '@/components/prompt/MultiCharacterStageModal.vue'
import SavedMaterialsModal, {
  type PickedSummaryItem,
  type SavedCategoryTab,
  type SavedFolderChip,
  type SavedMaterialItem,
} from '@/components/prompt/SavedMaterialsModal.vue'
import PromptDrawPanel from '@/components/prompt/PromptDrawPanel.vue'
import TagCategoryView from '@/components/prompt/TagCategoryView.vue'
import WorksPager from '@/components/safebooru/WorksPager.vue'
import { useAuth } from '@/composables/useAuth'
import { CATALOG_DRAWER, CATALOG_LABEL, CATALOG_TYPES, isCatalogType, type CatalogType } from '@/lib/catalogTypes'
import { writeBasketPrompt } from '@/lib/pixaiStudioMemory'
import { resolveThumbnailUrl } from '@/lib/resolveThumbnailUrl'

type SectionId = 'artists' | 'characters' | 'modifiers' | 'draw' | 'presets' | CatalogType

type PickedArtist = {
  tag: string
  name: string
  weight: number
  thumbnailUrl: string | null
  muted?: boolean
}

type PickedCharacter = {
  tag: string
  name: string
  weight: number
  thumbnailUrl: string | null
  muted?: boolean
}

type PickedModifier = {
  category: string
  tagEn: string
  labelZh: string
  weight: number
  thumbnailUrl?: string | null
  muted?: boolean
}

type PromptBundle = {
  id: string
  name: string
  tags: string[]
  thumb: string | null
  kind: DrawerKind
  weight?: number
  muted?: boolean
}

const CATEGORY_LABEL: Record<string, string> = {
  pose: '姿勢',
  composition: '構圖',
  background: '背景',
  clothing: '服裝',
  camera: '鏡頭',
  expression: '表情',
  style: '畫面風格',
  persona: '人物',
  appearance: '外表',
  body: '身體',
  accessory: '配件',
}

const FACET_KIND: Record<string, string> = {
  copyright: 'SERIES',
  hair_color: 'HAIR',
  eye_color: 'EYE',
}

const DRAWER_ORDER = [
  'camera',
  'style',
  'persona',
  'expression',
  'appearance',
  'body',
  'pose',
  'background',
  'clothing',
  'accessory',
] as const
type DrawerKind = 'artists' | 'characters' | 'composition' | (typeof DRAWER_ORDER)[number]
type DrawerView = 'all' | DrawerKind
const KIND_LABEL: Record<DrawerKind, string> = {
  artists: '畫師',
  characters: '角色',
  camera: CATALOG_LABEL.camera,
  style: CATALOG_LABEL.style,
  persona: CATALOG_LABEL.persona,
  expression: CATALOG_LABEL.expression,
  appearance: CATALOG_LABEL.appearance,
  body: CATALOG_LABEL.body,
  pose: CATALOG_LABEL.pose,
  background: CATALOG_LABEL.scenery,
  clothing: CATALOG_LABEL.clothing,
  accessory: CATALOG_LABEL.accessory,
  composition: '構圖',
}
const DRAW_SLOT_CATEGORY: Record<string, DrawerKind> = {
  character_count: 'composition',
  camera_framing: 'camera',
  camera_angle: 'camera',
  camera_gaze: 'camera',
  pose_main: 'pose',
  expression: 'expression',
  clothing_outfit: 'clothing',
  scenery_place: 'background',
  lighting_atmo: 'composition',
  art_style: 'style',
  theme_prop: 'composition',
}
const SYNTAX_MODES = [
  { id: 'plain', label: '一般詞組' },
  { id: 'illustrious', label: 'Illustrious' },
  { id: 'novelai', label: 'NovelAI' },
  { id: 'anima', label: 'Anima' },
] as const
type SyntaxMode = (typeof SYNTAX_MODES)[number]['id']
const pageSizes = [25, 50, 100] as const
const artistSorts = ['posts-max', 'posts-min', 'name-az', 'name-za', 'random'] as const
type ArtistSort = (typeof artistSorts)[number]
const CHARACTER_FAVORITE_KEY = 'genart.prompt.characterFavorites'
const LENS_FAVORITE_KEY = 'genart.prompt.lensFavorites'
const LENS_CATEGORY_KEY = 'genart.prompt.lensCategories'
const LENS_LINK_KEY = 'genart.prompt.lensCategoryLinks'
const STYLE_FAVORITE_KEY = 'genart.prompt.styleFavorites'
const STYLE_CATEGORY_KEY = 'genart.prompt.styleCategories'
const STYLE_LINK_KEY = 'genart.prompt.styleCategoryLinks'
const RECENT_COPY_KEY = 'genart.prompt.recentCopies'

const { isLoggedIn, isAdmin, token, user, openLogin, logout } = useAuth()
const router = useRouter()
const STUDIO_TARGET_KEY = 'genart.prompt.targetStudio'
const studioTarget = ref<'pixai' | 'comfyui'>(
  localStorage.getItem(STUDIO_TARGET_KEY) === 'comfyui' ? 'comfyui' : 'pixai',
)
const pendingStudioJump = ref<'pixai' | 'comfyui' | null>(null)

function selectStudioTarget(next: 'pixai' | 'comfyui') {
  studioTarget.value = next
  pendingStudioJump.value = null
  localStorage.setItem(STUDIO_TARGET_KEY, next)
}

function sendPromptToStudio() {
  if (!promptText.value.trim()) return
  writeBasketPrompt(promptText.value)
  pendingStudioJump.value = studioTarget.value
}

function confirmStudioJump() {
  const target = pendingStudioJump.value ?? studioTarget.value
  pendingStudioJump.value = null
  void router.push({
    path: target === 'comfyui' ? '/admin/comfyui' : '/admin/pixai',
    query: { from: 'basket' },
  })
}

function dismissStudioJump() {
  pendingStudioJump.value = null
}

const SECTION_KEY = 'genart.prompt.section'
function loadSection(): SectionId {
  try {
    const raw = sessionStorage.getItem(SECTION_KEY)
    if (
      raw === 'artists'
      || raw === 'characters'
      || raw === 'modifiers'
      || raw === 'draw'
      || raw === 'presets'
      || (raw !== null && isCatalogType(raw))
    ) {
      return raw
    }
  } catch {
    /* ignore */
  }
  return 'artists'
}

const section = ref<SectionId>(loadSection())
watch(section, (value) => {
  sessionStorage.setItem(SECTION_KEY, value)
})
const catalogSection = computed(() => (isCatalogType(section.value) ? section.value : null))
const catalogSelectedTagEns = computed(() => {
  if (!catalogSection.value) {
    return [] as string[]
  }
  const drawer = CATALOG_DRAWER[catalogSection.value]
  return pickedModifiers.value.filter((item) => item.category === drawer).map((item) => item.tagEn)
})
const query = ref('')
const catalogQuery = ref('')
const artistChip = ref('')
const seriesFilter = ref('')
const filterOpen = ref(false)
const catalogView = ref<{
  groupFilter: string
  folders: { id: number; name: string; color: string }[]
  selectFilter: (next: string, fromLibrary?: boolean) => void
} | null>(null)
const railOpen = ref(true)
const narrowScreen = ref(false)
const accountOpen = ref(false)
const avatarFailed = ref(false)
const avatarSrc = computed(() => (avatarFailed.value ? '' : resolveThumbnailUrl(user.value?.avatarUrl)))
watch(() => user.value?.avatarUrl, () => {
  avatarFailed.value = false
})
const NARROW_MAX = 767
let wasNarrow = false
const drawerOpen = ref(false)
const drawerKind = ref<DrawerView>('all')
const syntaxMode = ref<SyntaxMode>('plain')
const syntaxIndex = computed(() => Math.max(0, SYNTAX_MODES.findIndex((mode) => mode.id === syntaxMode.value)))
const kindStrip = ref<HTMLElement | null>(null)
const pickStrip = ref<HTMLElement | null>(null)
const stripEdges = ref({
  kindLeft: false,
  kindRight: false,
  pickLeft: false,
  pickRight: false,
})
const pickedBundles = ref<PromptBundle[]>([])
const recentCopies = ref<PromptBundle[]>(readRecentCopies())
const pickPreview = ref<{ src: string; top: number; right: number } | null>(null)
const materialTab = ref<'recent' | 'saved'>('recent')
const recentClearOpen = ref(false)
const savedModalOpen = ref(false)
const savedModalTick = ref(0)
const savedLoading = ref(false)
const savedArtists = ref<PromptArtist[]>([])
const settingsOpen = ref(false)
const status = ref('')
const error = ref('')
const loading = ref(false)
const weightStep = ref(Number(localStorage.getItem('genart.prompt.step') || '0.05'))
const pageSize = ref<(typeof pageSizes)[number]>(25)
const artistSort = ref<ArtistSort>('posts-max')
const artistSeed = ref(1)
const page = ref(1)
const totalPages = ref(0)
const totalElements = ref(0)
const pageTop = ref<HTMLElement | null>(null)

const artists = ref<PromptArtist[]>([])
const artistCategories = ref<ArtistCategory[]>([])
const characterCategories = ref<ArtistCategory[]>([])
const characterGroupId = ref('')
const menuKind = ref<'artist' | 'character' | 'lens' | 'style'>('artist')
const manageTarget = ref<'artist' | 'character' | 'lens' | 'style'>('artist')
const favoriteCount = ref(0)
const testedCount = ref(0)
const marks = ref<Record<string, { favorite: boolean; categoryIds: number[]; tested: boolean }>>({})
const characterMarks = ref<Record<string, { categoryIds: number[] }>>({})
const menuTag = ref<string | null>(null)
const menuPos = ref({ top: 0, left: 0 })
const manageOpen = ref(false)
const categoryName = ref('')
const categoryColor = ref(artistCategoryColor(0))
const categoryBusy = ref(false)
const characters = ref<PromptCharacter[]>([])
const favoriteCharacters = ref<PromptCharacter[]>(readFavoriteCharacters())
const favoriteLenses = ref<LensTag[]>(readFavoriteLenses())
const lensCategories = ref<ArtistCategory[]>(readLensCategories())
const lensLinks = ref<{ categoryId: number; tagEn: string }[]>(readLensLinks())
const favoriteStyles = ref<LensTag[]>(readFavoriteStyles())
const styleCategories = ref<ArtistCategory[]>(readStyleCategories())
const styleLinks = ref<{ categoryId: number; tagEn: string }[]>(readStyleLinks())
const facetGroups = ref<FacetGroup[]>([])
const selectedFacets = ref<Record<string, string[]>>({
  copyright: [],
  hair_color: [],
  eye_color: [],
})
const openFacets = ref<Record<string, boolean>>({
  copyright: true,
  hair_color: false,
  eye_color: false,
  groups: false,
})
const copyrightQuery = ref('')
const modifierGroups = ref<ModifierGroup[]>([])
const lensGroups = ref<{ group: string; tags: LensTag[] }[]>([])
const lensHiddenCount = ref(0)
const lensCatalogTotal = ref(0)
const lensProtect = ref(localStorage.getItem('genart.prompt.lensProtect') !== 'off')
const lensConsentOpen = ref(false)
const styleGroups = ref<{ group: string; tags: LensTag[] }[]>([])
const styleHiddenCount = ref(0)
const styleCatalogTotal = ref(0)
const styleProtect = ref(localStorage.getItem('genart.prompt.styleProtect') !== 'off')
const styleConsentOpen = ref(false)
const presets = ref<PromptPreset[]>([])

const pickedArtists = ref<PickedArtist[]>([])
const pickedCharacters = ref<PickedCharacter[]>([])
const phraseOrders = ref<Record<string, string[]>>({})
const selectedKey = ref('')
const dragKey = ref('')
const dragPoint = ref({ x: 0, y: 0 })
const dragCaret = ref<{ x: number; y: number; h: number } | null>(null)
const dragInsert = ref(-1)
const tuneAnchor = ref(24)
const tagLine = ref<HTMLElement | null>(null)
const pickedModifiers = ref<PickedModifier[]>([])

const artistFiltersOpen = ref(true)
const chips = computed((): { id: string; label: string; color?: string; count?: string }[] => {
  if (section.value === 'artists') {
    const items: { id: string; label: string; color?: string; count?: string }[] = [{ id: '', label: '全部' }]
    if (isLoggedIn.value) {
      items.push({
        id: 'fav',
        label: '我的收藏',
        count: favoriteCount.value ? String(favoriteCount.value) : undefined,
      })
      for (const category of artistCategories.value) {
        items.push({
          id: `cat:${category.id}`,
          label: category.name,
          count: String(category.artistCount),
          color: category.color,
        })
      }
    }
    items.push({
      id: 'tested',
      label: '已測試過',
      count: testedCount.value ? String(testedCount.value) : undefined,
    })
    return items
  }
  if (section.value === 'characters') {
    return [{ id: '', label: '全部' }]
  }
  if (section.value === 'modifiers') {
    return [
      { id: '', label: '全部' },
      ...modifierGroups.value.map((group) => ({
        id: group.category,
        label: CATEGORY_LABEL[group.category] ?? group.category,
      })),
    ]
  }
  if (section.value === 'camera') {
    return [
      {
        id: '',
        label: '全部',
        count: String(lensCatalogTotal.value),
      },
      ...lensGroups.value.map((group) => ({
        id: group.group,
        label: group.group,
        count: String(group.tags.length),
      })),
    ]
  }
  if (section.value === 'style') {
    return [
      {
        id: '',
        label: '全部',
        count: String(styleCatalogTotal.value),
      },
      ...styleGroups.value.map((group) => ({
        id: group.group,
        label: group.group,
        count: String(group.tags.length),
      })),
    ]
  }
  return [{ id: '', label: '已儲存' }]
})

const visibleModifiers = computed(() => {
  const needle = query.value.trim().toLowerCase()
  return modifierGroups.value
    .filter((group) => !seriesFilter.value || group.category === seriesFilter.value)
    .map((group) => ({
      ...group,
      tags: group.tags.filter((tag) => {
        if (!needle) {
          return true
        }
        return `${tag.tagEn} ${tag.labelZh}`.toLowerCase().includes(needle)
      }),
    }))
    .filter((group) => group.tags.length)
})

const visiblePresets = computed(() => {
  const needle = query.value.trim().toLowerCase()
  if (!needle) {
    return presets.value
  }
  return presets.value.filter((item) => item.presetName.toLowerCase().includes(needle))
})

const flatModifiers = computed(() =>
  visibleModifiers.value.flatMap((group) => group.tags.map((tag) => ({ category: group.category, tag }))),
)

const visibleLens = computed(() => {
  const needle = query.value.trim().toLowerCase()
  return lensGroups.value
    .filter((group) => !seriesFilter.value || group.group === seriesFilter.value)
    .flatMap((group) => group.tags)
    .filter((tag) => {
      if (!needle) {
        return true
      }
      return `${tag.tagEn} ${tag.labelZh}`.toLowerCase().includes(needle)
    })
})

const visibleStyles = computed(() => {
  const needle = query.value.trim().toLowerCase()
  return styleGroups.value
    .filter((group) => !seriesFilter.value || group.group === seriesFilter.value)
    .flatMap((group) => group.tags)
    .filter((tag) => {
      if (!needle) {
        return true
      }
      return `${tag.tagEn} ${tag.labelZh}`.toLowerCase().includes(needle)
    })
})

const pagedLens = computed(() => {
  const start = (page.value - 1) * pageSize.value
  return visibleLens.value.slice(start, start + pageSize.value)
})

const pagedStyles = computed(() => {
  const start = (page.value - 1) * pageSize.value
  return visibleStyles.value.slice(start, start + pageSize.value)
})

const pagedModifiers = computed(() => {
  const start = (page.value - 1) * pageSize.value
  return flatModifiers.value.slice(start, start + pageSize.value)
})

const catalogEmpty = computed(() => {
  if (loading.value || error.value) {
    return false
  }
  if (section.value === 'artists') {
    return artists.value.length === 0
  }
  if (section.value === 'characters') {
    return characters.value.length === 0
  }
  if (section.value === 'camera') {
    return visibleLens.value.length === 0
  }
  if (section.value === 'style') {
    return visibleStyles.value.length === 0
  }
  return false
})

const emptyCatalogText = computed(() => {
  if (section.value === 'camera') {
    if (!query.value.trim() && lensProtect.value && lensHiddenCount.value > 0) {
      return '保護模式已開，限制級內容不會顯示。'
    }
    return '沒有符合的鏡頭詞。'
  }
  if (section.value === 'style') {
    if (!query.value.trim() && styleProtect.value && styleHiddenCount.value > 0) {
      return '保護模式已開，限制級內容不會顯示。'
    }
    return '沒有符合的畫面風格詞。'
  }
  if (section.value === 'characters') {
    if (characterGroupId.value === 'fav') {
      return '還沒有收藏的角色。在卡片上按 ♡ 就能加入這裡。'
    }
    if (characterGroupId.value) {
      return '這個群組還沒有角色。點卡片上的資料夾就能加入。'
    }
    return '沒有符合的角色。'
  }
  if (artistChip.value === 'fav') {
    return '還沒有收藏的畫師。在卡片上按 ♡ 就能加入這裡。'
  }
  if (artistChip.value === 'tested') {
    return '還沒有標成已測試的畫師。在群組選單裡勾選「已測試過」就能加入這裡。'
  }
  if (artistChip.value.startsWith('cat:')) {
    return '這個群組還沒有繪師。點卡片上的圓點就能加入。'
  }
  return '沒有符合的畫師。'
})

const pagedPresets = computed(() => {
  const start = (page.value - 1) * pageSize.value
  return visiblePresets.value.slice(start, start + pageSize.value)
})

const promptKindsInOrder: DrawerKind[] = ['artists', 'characters', ...DRAWER_ORDER, 'composition']

const drawerStagePos = ref<Record<string, { horizontal: StageHorizontal; depth: StageDepth }>>({})

function normalizeStageToken(raw: string) {
  return raw.replaceAll('_', ' ').replace(/\s+/g, ' ').trim()
}

function dedupeStageTokens(list: string[]) {
  const seen = new Set<string>()
  const out: string[] = []
  for (const raw of list) {
    const clean = normalizeStageToken(raw)
    if (!clean) continue
    const key = clean.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(clean)
  }
  return out
}

function stagePrefixText(horizontal: StageHorizontal, depth: StageDepth) {
  const h = horizontal === 'left'
    ? 'On the left'
    : horizontal === 'right'
      ? 'On the right'
      : 'In the center'
  if (depth === 'foreground') return `${h} in the foreground,`
  if (depth === 'background') return `${h} in the background,`
  return `${h},`
}

function stageBadgeText(horizontal: StageHorizontal, depth: StageDepth) {
  const h = horizontal === 'left' ? '左' : horizontal === 'right' ? '右' : '中'
  if (depth === 'foreground') return `${h}前`
  if (depth === 'background') return `${h}後`
  return h
}

function extractCharacterTagFromKey(key: string) {
  if (key.startsWith('character:')) {
    return key.slice('character:'.length)
  }
  if (key.startsWith('bundle:character:')) {
    return key.slice('bundle:character:'.length).replace(/:(trigger|all)$/, '')
  }
  return ''
}

function findCharacterMeta(tag: string) {
  if (!tag) return null
  return (
    characters.value.find((c) => c.tag === tag)
    ?? favoriteCharacters.value.find((c) => c.tag === tag)
    ?? stagedCharacters.value.find((s) => s.character.tag === tag)?.character
    ?? null
  )
}

const drawerCharacterItems = computed(() =>
  orderedPhrases().filter(
    (item) => item.group === 'characters' && !item.muted && item.key !== 'bundle:multi-character-stage',
  ),
)

const drawerMultiStageActive = computed(() => drawerCharacterItems.value.length >= 2)

function drawerCharPosition(key: string, index: number, total: number): { horizontal: StageHorizontal; depth: StageDepth } {
  const saved = drawerStagePos.value[key]
  if (saved) return saved
  const charTag = extractCharacterTagFromKey(key)
  if (charTag) {
    const staged = stagedCharacters.value.find((s) => s.character.tag === charTag)
    if (staged) {
      return { horizontal: staged.horizontal, depth: staged.depth }
    }
  }
  const defaults = defaultHorizontals(total)
  return {
    horizontal: defaults[index] ?? 'right',
    depth: 'normal',
  }
}

function setDrawerCharPosition(key: string, patch: { horizontal?: StageHorizontal; depth?: StageDepth }) {
  const idx = drawerCharacterItems.value.findIndex((item) => item.key === key)
  const current = drawerCharPosition(key, idx >= 0 ? idx : 0, Math.max(drawerCharacterItems.value.length, 2))
  const next = {
    horizontal: patch.horizontal ?? current.horizontal,
    depth: patch.depth ?? current.depth,
  }
  drawerStagePos.value = { ...drawerStagePos.value, [key]: next }
  const charTag = extractCharacterTagFromKey(key)
  if (charTag && stagedCharacters.value.some((s) => s.character.tag === charTag)) {
    updateStagePosition(charTag, next)
  }
}

const drawerStageSummary = computed(() => {
  const items = drawerCharacterItems.value
  if (items.length < 2) {
    return { headerLine: '', byKey: {} as Record<string, string>, badgeByKey: {} as Record<string, string> }
  }

  let girls = 0
  let boys = 0
  const seriesList: string[] = []
  for (const item of items) {
    const lowerTokens = item.tokens.map((t) => normalizeStageToken(t).toLowerCase())
    if (lowerTokens.includes('1boy') || lowerTokens.includes('boy')) {
      boys += 1
    } else {
      girls += 1
    }
    const charTag = extractCharacterTagFromKey(item.key)
    const meta = findCharacterMeta(charTag)
    if (meta?.seriesTag) {
      seriesList.push(meta.seriesTag)
    } else if (item.tokens.length >= 2) {
      const maybeSeries = normalizeStageToken(item.tokens[1] ?? '')
      if (maybeSeries && !/^1(girl|boy)$/.test(maybeSeries.toLowerCase())) {
        // Only hoist if it looks like a copyright/series token right after character name
        const firstLower = normalizeStageToken(item.tokens[0] ?? '').toLowerCase()
        if (charTag && firstLower === normalizeStageToken(charTag).toLowerCase()) {
          seriesList.push(maybeSeries)
        }
      }
    }
  }

  const countParts: string[] = []
  if (girls > 0) countParts.push(girls === 1 ? '1girl' : `${girls}girls`)
  if (boys > 0) countParts.push(boys === 1 ? '1boy' : `${boys}boys`)
  const uniqueSeries = dedupeStageTokens(seriesList)
  const seriesKeySet = new Set(uniqueSeries.map((s) => s.toLowerCase()))
  const headerLine = `${dedupeStageTokens([...countParts, ...uniqueSeries]).join(', ')}.`

  const byKey: Record<string, string> = {}
  const badgeByKey: Record<string, string> = {}
  items.forEach((item, index) => {
    const pos = drawerCharPosition(item.key, index, items.length)
    const prefix = stagePrefixText(pos.horizontal, pos.depth)
    const filtered = dedupeStageTokens(item.tokens).filter(
      (token, tokenIdx) => !(tokenIdx > 0 && seriesKeySet.has(token.toLowerCase())),
    )
    const formatted = filtered.map((tag) => formatTag(tag, item.weight, item.group, syntaxMode.value))
    byKey[item.key] = `${prefix} ${formatted.join(', ')}.`
    badgeByKey[item.key] = stageBadgeText(pos.horizontal, pos.depth)
  })

  return { headerLine, byKey, badgeByKey }
})

function phraseDisplayText(phrase: { key: string; weight: number; tokens: string[]; group: DrawerKind; muted?: boolean }) {
  if (drawerMultiStageActive.value && !phrase.muted && drawerStageSummary.value.byKey[phrase.key]) {
    return drawerStageSummary.value.byKey[phrase.key]!
  }
  return phrasePreview(phrase)
}

const promptText = computed(() => {
  const all = orderedPhrases()
  if (!drawerMultiStageActive.value) {
    return all.flatMap(phraseTokens).join(', ')
  }
  const stage = drawerStageSummary.value
  const beforeTokens: string[] = []
  const charParagraphs: string[] = []
  const afterTokens: string[] = []
  let seenChar = false

  for (const item of all) {
    if (item.muted) continue
    if (item.group === 'characters' && stage.byKey[item.key]) {
      seenChar = true
      charParagraphs.push(stage.byKey[item.key]!)
      continue
    }
    const tokens = phraseTokens(item)
    if (!seenChar) {
      beforeTokens.push(...tokens)
    } else {
      afterTokens.push(...tokens)
    }
  }

  const blocks: string[] = []
  if (beforeTokens.length) {
    blocks.push(beforeTokens.join(', '))
  }
  if (stage.headerLine) {
    blocks.push(stage.headerLine)
  }
  blocks.push(...charParagraphs)
  if (afterTokens.length) {
    blocks.push(afterTokens.join(', '))
  }
  return blocks.join('\n\n')
})
watch(promptText, (text, previous) => {
  if (!text && previous === undefined) {
    return
  }
  writeBasketPrompt(text)
}, { immediate: true })

const drawCharacterEntries = computed(() =>
  phrasesFor('characters')
    .filter((item) => !item.muted)
    .map((item) => ({
      tag: item.key,
      name: item.label,
      tags: item.tokens,
    })),
)

const promptKinds = computed(() => {
  const kinds = [
    {
      id: 'artists' as const,
      label: KIND_LABEL.artists,
      count: pickedArtists.value.length + pickedBundles.value.filter((item) => item.kind === 'artists').length,
    },
    {
      id: 'characters' as const,
      label: KIND_LABEL.characters,
      count: pickedCharacters.value.length + pickedBundles.value.filter((item) => item.kind === 'characters').length,
    },
    ...DRAWER_ORDER.map((category) => ({
      id: category,
      label: KIND_LABEL[category],
      count: pickedModifiers.value.filter((item) => item.category === category).length
        + pickedBundles.value.filter((item) => item.kind === category).length,
    })),
  ]
  return [
    { id: 'all' as const, label: '全部', count: kinds.reduce((sum, kind) => sum + kind.count, 0) },
    ...kinds,
  ]
})

function phrasesFor(kind: DrawerKind) {
  const bundles = pickedBundles.value
    .filter((item) => item.kind === kind)
    .map((item) => ({
      key: `bundle:${item.id}`,
      label: item.name,
      thumb: item.thumb,
      count: Math.max(item.tags.length, 1),
      weight: item.weight ?? 1,
      muted: item.muted ?? false,
      tokens: item.tags,
      detail: item.tags.join(', '),
    }))
  let items
  if (kind === 'artists') {
    items = [
      ...pickedArtists.value.map((artist) => ({
        key: `artist:${artist.tag}`,
        label: artist.name,
        thumb: artistAltUrl(artist.tag) || null,
        count: 1,
        weight: artist.weight,
        muted: artist.muted ?? false,
        tokens: [artist.tag],
        detail: artist.tag.replaceAll('_', ' '),
      })),
      ...bundles,
    ]
  } else if (kind === 'characters') {
    items = [
      ...pickedCharacters.value.map((character) => ({
        key: `character:${character.tag}`,
        label: character.name,
        thumb: characterDisplaySrc(character) || character.thumbnailUrl,
        count: 1,
        weight: character.weight,
        muted: character.muted ?? false,
        tokens: [character.tag],
        detail: character.tag.replaceAll('_', ' '),
      })),
      ...bundles,
    ]
  } else {
    items = [
      ...pickedModifiers.value
        .filter((item) => item.category === kind)
        .map((item) => ({
          key: `modifier:${item.tagEn}`,
          label: item.thumbnailUrl ? item.tagEn.replaceAll('_', ' ') : (item.labelZh || item.tagEn),
          thumb: item.thumbnailUrl ?? null,
          count: Math.max(splitPromptTags(item.tagEn).length, 1),
          weight: item.weight,
          muted: item.muted ?? false,
          tokens: splitPromptTags(item.tagEn),
          detail: item.thumbnailUrl ? item.labelZh : item.tagEn,
        })),
      ...bundles,
    ]
  }
  const order = phraseOrders.value[kind] ?? []
  const ranked = new Map(items.map((item) => [item.key, item]))
  const sorted = []
  for (const key of order) {
    const item = ranked.get(key)
    if (!item) {
      continue
    }
    sorted.push(item)
    ranked.delete(key)
  }
  sorted.push(...ranked.values())
  return sorted.map((item) => ({ ...item, kindLabel: KIND_LABEL[kind], group: kind }))
}

function orderedPhrases() {
  const knownKinds = new Set<string>(promptKindsInOrder)
  const items = promptKindsInOrder.flatMap((kind) => phrasesFor(kind))
  for (const mod of pickedModifiers.value) {
    if (!knownKinds.has(mod.category)) {
      items.push({
        key: `modifier:${mod.tagEn}`,
        label: mod.thumbnailUrl ? mod.tagEn.replaceAll('_', ' ') : (mod.labelZh || mod.tagEn),
        thumb: mod.thumbnailUrl ?? null,
        count: 1,
        weight: mod.weight,
        muted: mod.muted ?? false,
        tokens: [mod.tagEn],
        detail: mod.thumbnailUrl ? mod.labelZh : mod.tagEn,
        kindLabel: '標籤',
        group: 'composition' as DrawerKind,
      })
    }
  }
  for (const bundle of pickedBundles.value) {
    if (!knownKinds.has(bundle.kind)) {
      items.push({
        key: `bundle:${bundle.id}`,
        label: bundle.name,
        thumb: bundle.thumb,
        count: Math.max(bundle.tags.length, 1),
        weight: bundle.weight ?? 1,
        muted: bundle.muted ?? false,
        tokens: bundle.tags,
        detail: bundle.tags.join(', '),
        kindLabel: '組合',
        group: 'composition' as DrawerKind,
      })
    }
  }
  const order = phraseOrders.value.all ?? []
  if (!order.length) {
    return items
  }
  const ranked = new Map(items.map((item) => [item.key, item]))
  const sorted = []
  for (const key of order) {
    const item = ranked.get(key)
    if (!item) {
      continue
    }
    sorted.push(item)
    ranked.delete(key)
  }
  sorted.push(...ranked.values())
  return sorted
}

function isUnitWeight(weight: number) {
  return Math.abs(weight - 1) < 0.001
}

function roundWeight(weight: number) {
  return Math.round(weight * 100) / 100
}

function formatTag(tag: string, weight: number, group: DrawerKind, mode: SyntaxMode) {
  if (mode === 'plain') {
    return tag.replaceAll('_', ' ')
  }
  if (mode === 'illustrious') {
    const body = tag.replaceAll('(', '\\(').replaceAll(')', '\\)')
    return isUnitWeight(weight) ? body : `(${body}:${roundWeight(weight)})`
  }
  if (mode === 'novelai') {
    const spaced = tag.replaceAll('_', ' ')
    const body = group === 'artists' ? `artist:${spaced}` : spaced
    return isUnitWeight(weight) ? body : `${roundWeight(weight)}::${body}::`
  }
  const spaced = tag.replaceAll('_', ' ').replaceAll('(', '\\(').replaceAll(')', '\\)')
  const body = group === 'artists' ? `@${spaced}` : spaced
  return isUnitWeight(weight) ? body : `(${body}:${roundWeight(weight)})`
}

function phraseTokens(phrase: { weight: number; tokens: string[]; muted?: boolean; group: DrawerKind }) {
  if (phrase.muted) {
    return []
  }
  return phrase.tokens.filter(Boolean).map((tag) => formatTag(tag, phrase.weight, phrase.group, syntaxMode.value))
}

function phrasePreview(phrase: { weight: number; tokens: string[]; group: DrawerKind }) {
  return phrase.tokens.filter(Boolean).map((tag) => formatTag(tag, phrase.weight, phrase.group, syntaxMode.value)).join(', ')
}

const activePhrases = computed(() =>
  drawerKind.value === 'all' ? orderedPhrases() : phrasesFor(drawerKind.value),
)
const selectedPhrase = computed(() => activePhrases.value.find((item) => item.key === selectedKey.value) ?? null)
const dragPhrase = computed(() => activePhrases.value.find((item) => item.key === dragKey.value) ?? null)
const editingTagIndex = ref<number | null>(null)
const editingTagDraft = ref('')
const addTagDraft = ref('')

watch(selectedKey, () => {
  editingTagIndex.value = null
  editingTagDraft.value = ''
  addTagDraft.value = ''
})

function replaceOrderKey(oldKey: string, newKey: string) {
  if (oldKey === newKey) return
  const nextOrders: Record<string, string[]> = {}
  for (const [k, list] of Object.entries(phraseOrders.value)) {
    nextOrders[k] = list.map((entry) => (entry === oldKey ? newKey : entry))
  }
  phraseOrders.value = nextOrders as typeof phraseOrders.value
}

function updatePhraseTags(key: string, nextTags: string[]) {
  const cleaned = nextTags.map((t) => t.trim()).filter(Boolean)
  if (!cleaned.length) {
    removeDrawerItem(key)
    return
  }
  if (key.startsWith('bundle:')) {
    const id = key.slice('bundle:'.length)
    pickedBundles.value = pickedBundles.value.map((item) =>
      item.id === id ? { ...item, tags: cleaned } : item,
    )
    return
  }
  if (key.startsWith('modifier:')) {
    const oldTagEn = key.slice('modifier:'.length)
    const nextTagEn = cleaned.join(', ')
    const newKey = `modifier:${nextTagEn}`
    pickedModifiers.value = pickedModifiers.value.map((item) => {
      if (item.tagEn !== oldTagEn || (drawerKind.value !== 'all' && item.category !== drawerKind.value)) {
        return item
      }
      return { ...item, tagEn: nextTagEn }
    })
    replaceOrderKey(key, newKey)
    if (selectedKey.value === key) {
      selectedKey.value = newKey
    }
    return
  }
  if (key.startsWith('character:')) {
    const oldTag = key.slice('character:'.length)
    const nextTag = cleaned.join(', ')
    const newKey = `character:${nextTag}`
    pickedCharacters.value = pickedCharacters.value.map((item) =>
      item.tag === oldTag ? { ...item, tag: nextTag } : item,
    )
    replaceOrderKey(key, newKey)
    if (selectedKey.value === key) {
      selectedKey.value = newKey
    }
    return
  }
  if (key.startsWith('artist:')) {
    const oldTag = key.slice('artist:'.length)
    const nextTag = cleaned.join(', ')
    const newKey = `artist:${nextTag}`
    pickedArtists.value = pickedArtists.value.map((item) =>
      item.tag === oldTag ? { ...item, tag: nextTag } : item,
    )
    replaceOrderKey(key, newKey)
    if (selectedKey.value === key) {
      selectedKey.value = newKey
    }
  }
}

function removeSingleTagFromPhrase(phrase: { key: string; tokens: string[] }, index: number) {
  editingTagIndex.value = null
  const next = phrase.tokens.filter((_, i) => i !== index)
  updatePhraseTags(phrase.key, next)
}

function startEditSingleTag(index: number, current: string) {
  editingTagIndex.value = index
  editingTagDraft.value = current.replaceAll('_', ' ')
}

function cancelEditSingleTag() {
  editingTagIndex.value = null
  editingTagDraft.value = ''
}

function commitEditSingleTag(phrase: { key: string; tokens: string[] }, index: number) {
  if (editingTagIndex.value !== index) return
  const parts = splitPromptTags(editingTagDraft.value)
  editingTagIndex.value = null
  editingTagDraft.value = ''
  const next = [...phrase.tokens]
  if (!parts.length) {
    next.splice(index, 1)
  } else {
    next.splice(index, 1, ...parts)
  }
  updatePhraseTags(phrase.key, next)
}

function addSingleTagsToPhrase(phrase: { key: string; tokens: string[] }) {
  const parts = splitPromptTags(addTagDraft.value)
  if (!parts.length) return
  addTagDraft.value = ''
  updatePhraseTags(phrase.key, [...phrase.tokens, ...parts])
}

const phraseEmpty = computed(() => {
  if (drawerKind.value === 'all') {
    return '尚未加入提示詞'
  }
  if (drawerKind.value === 'artists') {
    return '尚未加入畫師'
  }
  if (drawerKind.value === 'characters') {
    return '尚未加入角色'
  }
  return '尚未加入'
})

const reusableCopies = computed(() => recentCopies.value.filter(isReusableCopy))

const addedMaterials = computed(() => {
  const live = orderedPhrases().map((item) => ({
    id: `live:${item.key}`,
    name: item.label,
    thumb: item.thumb,
    joined: true,
  }))
  const liveKeys = new Set(orderedPhrases().map((item) => item.key))
  const history = reusableCopies.value
    .filter((item) => !liveKeys.has(item.id) && !liveKeys.has(`bundle:${item.id}`) && !liveKeys.has(item.id.replace(/:(trigger|all)$/, '')))
    .map((item) => ({
      id: item.id,
      name: item.name,
      thumb: artistCopyThumb(item.id, item.thumb),
      joined: false,
    }))
  return [...live, ...history]
})

const canClearRecent = computed(() => materialTab.value === 'recent' && addedMaterials.value.length > 0)

function readCatalogSaved<T>(kind: 'Favorites' | 'Folders' | 'Links', type: CatalogType): T[] {
  try {
    const key = `genart.prompt.catalog.${kind}.${type}.${user.value?.id ?? 'guest'}`
    const raw = JSON.parse(localStorage.getItem(key) || '[]') as T[]
    return Array.isArray(raw) ? raw : []
  } catch {
    return []
  }
}

const savedModalData = computed(() => {
  void savedModalTick.value
  const items: SavedMaterialItem[] = []
  const folders: SavedFolderChip[] = []
  const counts: Record<string, number> = {
    artists: 0,
    characters: 0,
  }

  for (const artist of savedArtists.value) {
    const folderIds = markOf(artist.tag).categoryIds ?? []
    items.push({
      id: `fav-artist:${artist.tag}`,
      categoryId: 'artists',
      categoryLabel: '畫師',
      name: artist.name,
      subtitle: artist.tag,
      thumb: artistAltUrl(artist.tag, artist.thumbnailUrl) || artist.thumbnailUrl || null,
      joined: artistSelected(artist.tag) || pickedBundles.value.some((item) => item.id === `artist:${artist.tag}`),
      folderIds,
    })
    counts.artists = (counts.artists ?? 0) + 1
  }
  for (const cat of artistCategories.value) {
    const count = items.filter((i) => i.categoryId === 'artists' && i.folderIds.includes(cat.id)).length
    folders.push({ id: cat.id, categoryId: 'artists', name: cat.name, color: cat.color, count })
  }

  for (const character of favoriteCharacters.value) {
    const folderIds = characterMarks.value[character.tag]?.categoryIds ?? []
    items.push({
      id: `fav-character:${character.tag}`,
      categoryId: 'characters',
      categoryLabel: '角色',
      name: character.name,
      subtitle: character.seriesName || character.tag,
      thumb: characterDisplaySrc(character) || character.thumbnailUrl || null,
      joined: characterJoined(character.tag),
      folderIds,
    })
    counts.characters = (counts.characters ?? 0) + 1
  }
  for (const cat of characterCategories.value) {
    const count = items.filter((i) => i.categoryId === 'characters' && i.folderIds.includes(cat.id)).length
    folders.push({ id: cat.id, categoryId: 'characters', name: cat.name, color: cat.color, count })
  }

  for (const type of CATALOG_TYPES) {
    const favs = readCatalogSaved<LensTag>('Favorites', type)
    const typeFolders = readCatalogSaved<ArtistCategory>('Folders', type)
    const typeLinks = readCatalogSaved<{ categoryId: number; tagEn: string }>('Links', type)
    const drawer = CATALOG_DRAWER[type]
    const seen = new Set<string>()

    const pushTag = (tag: LensTag, legacyLens = false) => {
      if (!tag?.tagEn || seen.has(tag.tagEn)) return
      seen.add(tag.tagEn)
      const folderIds = typeLinks.filter((l) => l.tagEn === tag.tagEn).map((l) => l.categoryId)
      const joined = pickedModifiers.value.some((m) => m.category === drawer && m.tagEn === tag.tagEn)
        || pickedBundles.value.some((b) => b.id === `modifier:${tag.tagEn}`)
      items.push({
        id: legacyLens ? `fav-lens:${tag.tagEn}` : `fav-cat:${type}:${tag.tagEn}`,
        categoryId: type,
        categoryLabel: CATALOG_LABEL[type],
        name: tag.labelZh || tag.tagEn.replaceAll('_', ' '),
        subtitle: tag.tagEn.replaceAll('_', ' '),
        thumb: tag.previewUrl || null,
        joined,
        folderIds,
      })
      counts[type] = (counts[type] ?? 0) + 1
    }

    for (const tag of favs) {
      pushTag(tag, false)
    }
    if (type === 'camera') {
      for (const tag of favoriteLenses.value) {
        pushTag(tag, true)
      }
    }
    for (const folder of typeFolders) {
      const count = items.filter((i) => i.categoryId === type && i.folderIds.includes(folder.id)).length
      folders.push({ id: folder.id, categoryId: type, name: folder.name, color: folder.color, count })
    }
  }

  const tabs: SavedCategoryTab[] = [
    { id: 'artists', label: '畫師', count: counts.artists ?? 0 },
    { id: 'characters', label: '角色', count: counts.characters ?? 0 },
    ...CATALOG_TYPES
      .filter((type) => (counts[type] ?? 0) > 0)
      .map((type) => ({ id: type, label: CATALOG_LABEL[type], count: counts[type] ?? 0 })),
  ]

  return { items, tabs, folders }
})

const savedPickedSummary = computed<PickedSummaryItem[]>(() =>
  orderedPhrases().map((item) => ({
    key: item.key,
    label: item.label,
    kindLabel: item.kindLabel,
    thumb: item.thumb,
    muted: item.muted,
  })),
)

function openSavedModal() {
  materialTab.value = 'saved'
  savedModalTick.value += 1
  savedModalOpen.value = true
  savedLoading.value = true
  void loadSavedArtists().finally(() => {
    savedLoading.value = false
  })
}

function onSavedModalSelect(item: SavedMaterialItem, event?: Event) {
  if (item.id.startsWith('fav-artist:')) {
    const tag = item.id.slice('fav-artist:'.length)
    const artist = savedArtists.value.find((a) => a.tag === tag)
    if (!artist) return
    if (pickedBundles.value.some((b) => b.id === `artist:${tag}`)) {
      pickedBundles.value = pickedBundles.value.filter((b) => b.id !== `artist:${tag}`)
      releaseBadge()
      return
    }
    toggleArtist(artist, event)
    return
  }
  if (item.id.startsWith('fav-character:')) {
    const tag = item.id.slice('fav-character:'.length)
    const character = favoriteCharacters.value.find((c) => c.tag === tag)
    if (!character) return
    if (characterJoined(tag)) {
      clearCharacterAdds(tag)
      releaseBadge()
      return
    }
    chooseCharacter(character, event)
    return
  }
  if (item.id.startsWith('fav-lens:')) {
    const tagEn = item.id.slice('fav-lens:'.length)
    const tag = favoriteLenses.value.find((t) => t.tagEn === tagEn)
    if (!tag) return
    if (pickedBundles.value.some((b) => b.id === `modifier:${tagEn}`)) {
      pickedBundles.value = pickedBundles.value.filter((b) => b.id !== `modifier:${tagEn}`)
      releaseBadge()
      return
    }
    toggleLens(tag, event)
    return
  }
  if (item.id.startsWith('fav-cat:')) {
    const rest = item.id.slice('fav-cat:'.length)
    const sep = rest.indexOf(':')
    if (sep <= 0) return
    const type = rest.slice(0, sep) as CatalogType
    const tagEn = rest.slice(sep + 1)
    if (!isCatalogType(type)) return
    const drawer = CATALOG_DRAWER[type]
    if (pickedModifiers.value.some((m) => m.category === drawer && m.tagEn === tagEn)) {
      pickedModifiers.value = pickedModifiers.value.filter((m) => !(m.category === drawer && m.tagEn === tagEn))
      releaseBadge()
      return
    }
    pickedModifiers.value = [
      ...pickedModifiers.value,
      {
        category: drawer,
        tagEn,
        labelZh: item.name,
        weight: 1,
        thumbnailUrl: item.thumb,
      },
    ]
    drawerKind.value = 'all'
    flyToPrompt(event)
    return
  }
  useMaterial(item.id, event)
}

async function onSavedModalRemoveFavorite(item: SavedMaterialItem) {
  if (item.id.startsWith('fav-cat:')) {
    const rest = item.id.slice('fav-cat:'.length)
    const sep = rest.indexOf(':')
    if (sep <= 0) return
    const type = rest.slice(0, sep) as CatalogType
    const tagEn = rest.slice(sep + 1)
    if (!isCatalogType(type)) return
    const key = `genart.prompt.catalog.Favorites.${type}.${user.value?.id ?? 'guest'}`
    const next = readCatalogSaved<LensTag>('Favorites', type).filter((t) => t.tagEn !== tagEn)
    localStorage.setItem(key, JSON.stringify(next))
    savedModalTick.value += 1
    return
  }
  await removeMaterial(item.id)
}

const materialChips = computed(() => {
  if (materialTab.value === 'recent') {
    return addedMaterials.value
  }
  return savedModalData.value.items.map((item) => ({
    id: item.id,
    name: item.name,
    thumb: item.thumb,
    joined: item.joined,
  }))
})

let searchTimer = 0

watch([drawerOpen, () => activePhrases.value.length, () => promptKinds.value.length], () => {
  void nextTick(syncStrips)
}, { immediate: true })

watch(selectedKey, () => {
  void nextTick(syncTuneAnchor)
})

watch([drawerOpen, materialTab], () => {
  if (drawerOpen.value && materialTab.value === 'saved') {
    void loadSavedArtists()
  }
})

watch(query, () => {
  window.clearTimeout(searchTimer)
  searchTimer = window.setTimeout(() => {
    page.value = 1
    if (section.value === 'artists' || section.value === 'characters') {
      void reload()
    }
  }, 280)
})

watch(() => user.value?.id ?? 'guest', () => {
  favoriteCharacters.value = readFavoriteCharacters()
  favoriteLenses.value = readFavoriteLenses()
  lensCategories.value = readLensCategories()
  lensLinks.value = readLensLinks()
  favoriteStyles.value = readFavoriteStyles()
  styleCategories.value = readStyleCategories()
  styleLinks.value = readStyleLinks()
  marks.value = {}
  menuTag.value = null
  if (!isLoggedIn.value && (artistChip.value === 'fav' || artistChip.value === 'tested' || artistChip.value.startsWith('cat:'))) {
    artistChip.value = ''
    page.value = 1
  }
  void loadLibrary()
  void reload()
})

watch(section, () => {
  filterOpen.value = false
  catalogQuery.value = ''
  if (narrowScreen.value) {
    railOpen.value = false
  }
  page.value = 1
  if (section.value === 'artists') {
    seriesFilter.value = ''
  }
  if (section.value !== 'characters') {
    selectedFacets.value = { copyright: [], hair_color: [], eye_color: [] }
    copyrightQuery.value = ''
  }
  if (section.value !== 'characters' && section.value !== 'modifiers') {
    seriesFilter.value = ''
  }
  if (section.value === 'characters') {
    void loadFacets()
  }
  void reload()
})

watch([flatModifiers, visibleLens, visibleStyles, visiblePresets, section, pageSize], () => {
  if (section.value !== 'modifiers' && section.value !== 'presets' && section.value !== 'camera' && section.value !== 'style') {
    return
  }
  const total = section.value === 'modifiers'
    ? flatModifiers.value.length
    : section.value === 'camera'
      ? visibleLens.value.length
      : section.value === 'style'
        ? visibleStyles.value.length
        : visiblePresets.value.length
  totalElements.value = total
  totalPages.value = total === 0 ? 0 : Math.ceil(total / pageSize.value)
  if (totalPages.value > 0 && page.value > totalPages.value) {
    page.value = totalPages.value
  }
})

function stepPreview(direction: number) {
  if (previewLens.value) {
    const list = section.value === 'style' ? pagedStyles.value : pagedLens.value
    if (!list.length) {
      return
    }
    const current = previewLens.value
    const index = list.findIndex((item) => item.group === current.group && item.tagEn === current.tagEn)
    const start = index < 0 ? 0 : index
    previewLens.value = list[(start + direction + list.length) % list.length] ?? null
    return
  }
  const character = previewCharacter.value
  const artist = previewArtist.value
  const list = character ? characters.value : artist ? artists.value : []
  const currentTag = character?.tag ?? artist?.tag
  if (!currentTag || list.length === 0) {
    return
  }
  const index = list.findIndex((item) => item.tag === currentTag)
  const start = index < 0 ? 0 : index
  const next = list[(start + direction + list.length) % list.length]
  if (character) {
    previewCharacter.value = next as PromptCharacter
  } else {
    previewArtist.value = next as PromptArtist
  }
}

function onPreviewKey(event: KeyboardEvent) {
  if (!previewCharacter.value && !previewArtist.value && !previewLens.value) {
    return
  }
  if (event.key === 'Escape') {
    previewCharacter.value = null
    previewArtist.value = null
    previewLens.value = null
    return
  }
  if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    event.preventDefault()
    stepPreview(event.key === 'ArrowLeft' ? -1 : 1)
  }
}

onMounted(() => {
  window.addEventListener('keydown', onPreviewKey)
  wasNarrow = window.innerWidth <= NARROW_MAX
  narrowScreen.value = wasNarrow
  railOpen.value = !wasNarrow
  window.addEventListener('resize', syncNarrowScreen)
  void loadArtistAltPreviews()
  void reload().finally(() => {
    void loadLibrary()
  })
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onPreviewKey)
  window.removeEventListener('resize', syncNarrowScreen)
  window.clearTimeout(promptCopyTimer)
  window.clearTimeout(slipTimer)
})

function markOf(tag: string) {
  return marks.value[tag] ?? { favorite: false, categoryIds: [] as number[], tested: false }
}

function primaryColor(tag: string) {
  const id = markOf(tag).categoryIds[0]
  return artistCategories.value.find((item) => item.id === id)?.color ?? ''
}

function characterFavoriteKey() {
  return `${CHARACTER_FAVORITE_KEY}.${user.value?.id ?? 'guest'}`
}

function readFavoriteCharacters(): PromptCharacter[] {
  try {
    const raw = JSON.parse(localStorage.getItem(characterFavoriteKey()) || '[]') as PromptCharacter[]
    return Array.isArray(raw) ? raw.filter((item) => item?.tag) : []
  } catch {
    return []
  }
}

function persistFavoriteCharacters() {
  localStorage.setItem(characterFavoriteKey(), JSON.stringify(favoriteCharacters.value))
}

function lensStoreKey(base: string) {
  return `${base}.${user.value?.id ?? 'guest'}`
}

function readStoredList<T>(key: string, keep: (item: T) => boolean): T[] {
  try {
    const raw = JSON.parse(localStorage.getItem(key) || '[]') as T[]
    return Array.isArray(raw) ? raw.filter(keep) : []
  } catch {
    return []
  }
}

function readFavoriteLenses(): LensTag[] {
  return readStoredList<LensTag>(lensStoreKey(LENS_FAVORITE_KEY), (item) => Boolean(item?.tagEn))
}

function readLensCategories(): ArtistCategory[] {
  return readStoredList<ArtistCategory>(lensStoreKey(LENS_CATEGORY_KEY), (item) => Boolean(item?.id && item?.name))
}

function readLensLinks() {
  return readStoredList<{ categoryId: number; tagEn: string }>(
    lensStoreKey(LENS_LINK_KEY),
    (item) => Boolean(item?.categoryId && item?.tagEn),
  )
}

function persistLensLibrary() {
  localStorage.setItem(lensStoreKey(LENS_FAVORITE_KEY), JSON.stringify(favoriteLenses.value))
  localStorage.setItem(lensStoreKey(LENS_CATEGORY_KEY), JSON.stringify(lensCategories.value))
  localStorage.setItem(lensStoreKey(LENS_LINK_KEY), JSON.stringify(lensLinks.value))
}

function readFavoriteStyles(): LensTag[] {
  return readStoredList<LensTag>(lensStoreKey(STYLE_FAVORITE_KEY), (item) => Boolean(item?.tagEn))
}

function readStyleCategories(): ArtistCategory[] {
  return readStoredList<ArtistCategory>(lensStoreKey(STYLE_CATEGORY_KEY), (item) => Boolean(item?.id && item?.name))
}

function readStyleLinks() {
  return readStoredList<{ categoryId: number; tagEn: string }>(
    lensStoreKey(STYLE_LINK_KEY),
    (item) => Boolean(item?.categoryId && item?.tagEn),
  )
}

function persistStyleLibrary() {
  localStorage.setItem(lensStoreKey(STYLE_FAVORITE_KEY), JSON.stringify(favoriteStyles.value))
  localStorage.setItem(lensStoreKey(STYLE_CATEGORY_KEY), JSON.stringify(styleCategories.value))
  localStorage.setItem(lensStoreKey(STYLE_LINK_KEY), JSON.stringify(styleLinks.value))
}

function styleFavorite(tagEn: string) {
  return favoriteStyles.value.some((item) => item.tagEn === tagEn)
}

function styleColor(tagEn: string) {
  const link = styleLinks.value.find((item) => item.tagEn === tagEn)
  return styleCategories.value.find((item) => item.id === link?.categoryId)?.color ?? ''
}

function recountStyleCategories() {
  styleCategories.value = styleCategories.value.map((category) => ({
    ...category,
    artistCount: styleLinks.value.filter((item) => item.categoryId === category.id).length,
  }))
}

function toggleStyleFavorite(tag: LensTag) {
  if (!token.value) {
    openLogin()
    return
  }
  favoriteStyles.value = styleFavorite(tag.tagEn)
    ? favoriteStyles.value.filter((item) => item.tagEn !== tag.tagEn)
    : [tag, ...favoriteStyles.value]
  persistStyleLibrary()
}

function openStyleFolder(tag: LensTag, event: MouseEvent) {
  if (!token.value) {
    openLogin()
    return
  }
  if (menuTag.value === tag.tagEn && menuKind.value === 'style') {
    menuTag.value = null
    return
  }
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
  menuPos.value = {
    top: rect.bottom + 8,
    left: Math.max(8, Math.min(rect.right - 220, window.innerWidth - 228)),
  }
  menuKind.value = 'style'
  menuTag.value = tag.tagEn
}

function toggleStyleCategory(categoryId: number) {
  if (!menuTag.value) {
    return
  }
  const tagEn = menuTag.value
  const exists = styleLinks.value.some((item) => item.categoryId === categoryId && item.tagEn === tagEn)
  styleLinks.value = exists
    ? styleLinks.value.filter((item) => !(item.categoryId === categoryId && item.tagEn === tagEn))
    : [...styleLinks.value, { categoryId, tagEn }]
  recountStyleCategories()
  persistStyleLibrary()
}

function lensFavorite(tagEn: string) {
  return favoriteLenses.value.some((item) => item.tagEn === tagEn)
}

function lensColor(tagEn: string) {
  const link = lensLinks.value.find((item) => item.tagEn === tagEn)
  return lensCategories.value.find((item) => item.id === link?.categoryId)?.color ?? ''
}

function recountLensCategories() {
  lensCategories.value = lensCategories.value.map((category) => ({
    ...category,
    artistCount: lensLinks.value.filter((item) => item.categoryId === category.id).length,
  }))
}

function toggleLensFavorite(tag: LensTag) {
  if (!token.value) {
    openLogin()
    return
  }
  favoriteLenses.value = lensFavorite(tag.tagEn)
    ? favoriteLenses.value.filter((item) => item.tagEn !== tag.tagEn)
    : [tag, ...favoriteLenses.value]
  persistLensLibrary()
}

function openLensFolder(tag: LensTag, event: MouseEvent) {
  if (!token.value) {
    openLogin()
    return
  }
  if (menuTag.value === tag.tagEn && menuKind.value === 'lens') {
    menuTag.value = null
    return
  }
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
  menuPos.value = {
    top: rect.bottom + 8,
    left: Math.max(8, Math.min(rect.right - 220, window.innerWidth - 228)),
  }
  menuKind.value = 'lens'
  menuTag.value = tag.tagEn
}

function toggleLensCategory(categoryId: number) {
  if (!menuTag.value) {
    return
  }
  const tagEn = menuTag.value
  const exists = lensLinks.value.some((item) => item.categoryId === categoryId && item.tagEn === tagEn)
  lensLinks.value = exists
    ? lensLinks.value.filter((item) => !(item.categoryId === categoryId && item.tagEn === tagEn))
    : [...lensLinks.value, { categoryId, tagEn }]
  recountLensCategories()
  persistLensLibrary()
}

function menuCategories() {
  if (menuKind.value === 'artist') {
    return artistCategories.value
  }
  if (menuKind.value === 'character') {
    return characterCategories.value
  }
  if (menuKind.value === 'style') {
    return styleCategories.value
  }
  return lensCategories.value
}

function menuCategoryOn(id: number) {
  if (!menuTag.value) {
    return false
  }
  if (menuKind.value === 'artist') {
    return markOf(menuTag.value).categoryIds.includes(id)
  }
  if (menuKind.value === 'character') {
    return characterMarkOf(menuTag.value).categoryIds.includes(id)
  }
  if (menuKind.value === 'style') {
    return styleLinks.value.some((item) => item.categoryId === id && item.tagEn === menuTag.value)
  }
  return lensLinks.value.some((item) => item.categoryId === id && item.tagEn === menuTag.value)
}

function onMenuCategory(id: number) {
  if (menuKind.value === 'artist') {
    void onToggleCategory(id)
    return
  }
  if (menuKind.value === 'character') {
    void onToggleCharacterCategory(id)
    return
  }
  if (menuKind.value === 'style') {
    toggleStyleCategory(id)
    return
  }
  toggleLensCategory(id)
}

function isCharacterFavorite(tag: string) {
  return favoriteCharacters.value.some((item) => item.tag === tag)
}

function toggleCharacterFavorite(character: PromptCharacter) {
  favoriteCharacters.value = isCharacterFavorite(character.tag)
    ? favoriteCharacters.value.filter((item) => item.tag !== character.tag)
    : [character, ...favoriteCharacters.value]
  persistFavoriteCharacters()
  if (section.value === 'characters' && characterGroupId.value === 'fav') {
    void reload()
  }
}

async function loadLibrary() {
  if (!token.value) {
    artistCategories.value = []
    characterCategories.value = []
    characterGroupId.value = ''
    favoriteCount.value = 0
    testedCount.value = 0
    return
  }
  try {
    const library = await listArtistLibrary(token.value)
    artistCategories.value = library.categories
    favoriteCount.value = library.favoriteCount
    testedCount.value = library.testedCount
    characterCategories.value = await listCharacterCategories(token.value)
    if (
      characterGroupId.value
      && characterGroupId.value !== 'fav'
      && !characterCategories.value.some((item) => String(item.id) === characterGroupId.value)
    ) {
      characterGroupId.value = ''
    }
    if (artistChip.value.startsWith('cat:')) {
      const id = Number(artistChip.value.slice(4))
      if (!library.categories.some((item) => item.id === id)) {
        artistChip.value = ''
        void reload()
      }
    }
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '讀取群組失敗'
  }
}

async function refreshMarks() {
  if (!token.value || !artists.value.length) {
    marks.value = {}
    return
  }
  const slugs = artists.value.map((item) => item.tag)
  const rows = []
  for (let index = 0; index < slugs.length; index += 80) {
    rows.push(...await lookupArtistMarks(token.value, slugs.slice(index, index + 80)))
  }
  const next: Record<string, { favorite: boolean; categoryIds: number[]; tested: boolean }> = {}
  for (const row of rows) {
    next[row.artistSlug] = { favorite: row.favorite, categoryIds: row.categoryIds, tested: row.tested }
  }
  marks.value = next
}

function rememberMark(mark: { artistSlug: string; favorite: boolean; categoryIds: number[]; tested: boolean }) {
  marks.value = {
    ...marks.value,
    [mark.artistSlug]: { favorite: mark.favorite, categoryIds: mark.categoryIds, tested: mark.tested },
  }
}

async function onFavorite(artist: PromptArtist) {
  if (!token.value) {
    openLogin()
    return
  }
  rememberMark(await toggleArtistFavorite(token.value, artist.tag))
  await loadLibrary()
  if (artistChip.value === 'fav') {
    void reload()
  }
}

function openFolder(artist: PromptArtist, event: MouseEvent) {
  if (!token.value) {
    openLogin()
    return
  }
  if (menuTag.value === artist.tag && menuKind.value === 'artist') {
    menuTag.value = null
    return
  }
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
  menuPos.value = {
    top: rect.bottom + 8,
    left: Math.max(8, Math.min(rect.right - 220, window.innerWidth - 228)),
  }
  menuKind.value = 'artist'
  menuTag.value = artist.tag
}

function openCharacterFolder(character: PromptCharacter, event: MouseEvent) {
  if (!token.value) {
    openLogin()
    return
  }
  if (menuTag.value === character.tag && menuKind.value === 'character') {
    menuTag.value = null
    return
  }
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
  menuPos.value = {
    top: rect.bottom + 8,
    left: Math.max(8, Math.min(rect.right - 220, window.innerWidth - 228)),
  }
  menuKind.value = 'character'
  menuTag.value = character.tag
}

function characterMarkOf(tag: string) {
  return characterMarks.value[tag] ?? { categoryIds: [] as number[] }
}

function characterColor(tag: string) {
  const id = characterMarkOf(tag).categoryIds[0]
  return characterCategories.value.find((item) => item.id === id)?.color ?? ''
}

async function refreshCharacterMarks() {
  if (!token.value || !characters.value.length) {
    characterMarks.value = {}
    return
  }
  const tags = characters.value.map((item) => item.tag)
  const rows: { characterTag: string; categoryIds: number[] }[] = []
  for (let index = 0; index < tags.length; index += 80) {
    rows.push(...await lookupCharacterMarks(token.value, tags.slice(index, index + 80)))
  }
  const next: Record<string, { categoryIds: number[] }> = {}
  for (const row of rows) {
    next[row.characterTag] = { categoryIds: row.categoryIds }
  }
  characterMarks.value = next
}

function setCharacterGroup(value: string) {
  if (value && !token.value) {
    openLogin()
    return
  }
  const next = characterGroupId.value === value ? '' : value
  characterGroupId.value = next
  page.value = 1
  void reload()
}

async function onToggleCharacterCategory(categoryId: number) {
  if (!token.value || !menuTag.value) {
    openLogin()
    return
  }
  const tag = menuTag.value
  const mark = await toggleCharacterCategory(token.value, categoryId, tag)
  characterMarks.value = {
    ...characterMarks.value,
    [tag]: { categoryIds: mark.categoryIds },
  }
  await loadLibrary()
  if (characterGroupId.value && characterGroupId.value !== 'fav' && !mark.categoryIds.includes(Number(characterGroupId.value))) {
    const next = characters.value.filter((item) => item.tag !== tag)
    characters.value = next
    totalElements.value = Math.max(0, totalElements.value - 1)
    totalPages.value = totalElements.value === 0 ? 0 : Math.ceil(totalElements.value / pageSize.value)
    if (menuTag.value === tag) {
      menuTag.value = null
    }
  }
}

async function onToggleCategory(categoryId: number) {
  if (!token.value || !menuTag.value) {
    return
  }
  rememberMark(await toggleArtistCategory(token.value, categoryId, menuTag.value))
  await loadLibrary()
  if (artistChip.value === `cat:${categoryId}`) {
    void reload()
  }
}

function dropArtistFromView(tag: string) {
  const next = artists.value.filter((item) => item.tag !== tag)
  if (next.length === artists.value.length) {
    return
  }
  artists.value = next
  totalElements.value = Math.max(0, totalElements.value - 1)
  totalPages.value = totalElements.value === 0 ? 0 : Math.ceil(totalElements.value / pageSize.value)
  if (menuTag.value === tag) {
    menuTag.value = null
  }
  if (!artists.value.length && page.value > 1) {
    page.value -= 1
    void reload()
  }
}

async function onToggleTested() {
  if (!token.value || !menuTag.value) {
    openLogin()
    return
  }
  const tag = menuTag.value
  const previous = markOf(tag).tested
  const mark = await toggleArtistTested(token.value, tag)
  rememberMark(mark)
  if (mark.tested !== previous) {
    testedCount.value = Math.max(0, testedCount.value + (mark.tested ? 1 : -1))
  }
  const hideFromMain = artistChip.value === '' && mark.tested
  const hideFromTested = artistChip.value === 'tested' && !mark.tested
  if (hideFromMain || hideFromTested) {
    dropArtistFromView(tag)
  }
}

async function addCategory() {
  if (categoryBusy.value) {
    return
  }
  if (manageTarget.value === 'lens' || manageTarget.value === 'style') {
    const name = categoryName.value.trim()
    if (!name) {
      return
    }
    if (manageTarget.value === 'style') {
      styleCategories.value = [
        ...styleCategories.value,
        {
          id: Date.now(),
          name,
          color: categoryColor.value,
          sortOrder: styleCategories.value.length,
          artistCount: 0,
        },
      ]
      categoryName.value = ''
      categoryColor.value = artistCategoryColor(styleCategories.value.length)
      persistStyleLibrary()
      return
    }
    lensCategories.value = [
      ...lensCategories.value,
      {
        id: Date.now(),
        name,
        color: categoryColor.value,
        sortOrder: lensCategories.value.length,
        artistCount: 0,
      },
    ]
    categoryName.value = ''
    categoryColor.value = artistCategoryColor(lensCategories.value.length)
    persistLensLibrary()
    return
  }
  if (!token.value) {
    return
  }
  categoryBusy.value = true
  try {
    await (manageTarget.value === 'character'
      ? createCharacterCategory(token.value, { name: categoryName.value, color: categoryColor.value })
      : createArtistCategory(token.value, { name: categoryName.value, color: categoryColor.value }))
    categoryName.value = ''
    const count = manageTarget.value === 'character' ? characterCategories.value.length : artistCategories.value.length
    categoryColor.value = artistCategoryColor(count)
    await loadLibrary()
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '新增群組失敗'
  } finally {
    categoryBusy.value = false
  }
}

async function renameCategory(category: ArtistCategory, name: string) {
  if (name.trim() === category.name) {
    return
  }
  if (manageTarget.value === 'lens') {
    lensCategories.value = lensCategories.value.map((item) => (
      item.id === category.id ? { ...item, name: name.trim() } : item
    ))
    persistLensLibrary()
    return
  }
  if (manageTarget.value === 'style') {
    styleCategories.value = styleCategories.value.map((item) => (
      item.id === category.id ? { ...item, name: name.trim() } : item
    ))
    persistStyleLibrary()
    return
  }
  if (!token.value) {
    return
  }
  await (manageTarget.value === 'character'
    ? updateCharacterCategory(token.value, category.id, { name })
    : updateArtistCategory(token.value, category.id, { name }))
  await loadLibrary()
}

async function recolorCategory(category: ArtistCategory, color: string) {
  if (color === category.color) {
    return
  }
  if (manageTarget.value === 'lens') {
    lensCategories.value = lensCategories.value.map((item) => (
      item.id === category.id ? { ...item, color } : item
    ))
    persistLensLibrary()
    return
  }
  if (manageTarget.value === 'style') {
    styleCategories.value = styleCategories.value.map((item) => (
      item.id === category.id ? { ...item, color } : item
    ))
    persistStyleLibrary()
    return
  }
  if (!token.value) {
    return
  }
  await (manageTarget.value === 'character'
    ? updateCharacterCategory(token.value, category.id, { color })
    : updateArtistCategory(token.value, category.id, { color }))
  await loadLibrary()
}

async function removeCategory(category: ArtistCategory) {
  if (manageTarget.value === 'lens') {
    lensCategories.value = lensCategories.value.filter((item) => item.id !== category.id)
    lensLinks.value = lensLinks.value.filter((item) => item.categoryId !== category.id)
    persistLensLibrary()
    return
  }
  if (manageTarget.value === 'style') {
    styleCategories.value = styleCategories.value.filter((item) => item.id !== category.id)
    styleLinks.value = styleLinks.value.filter((item) => item.categoryId !== category.id)
    persistStyleLibrary()
    return
  }
  if (!token.value) {
    return
  }
  await (manageTarget.value === 'character'
    ? deleteCharacterCategory(token.value, category.id)
    : deleteArtistCategory(token.value, category.id))
  if (manageTarget.value === 'character' && characterGroupId.value === String(category.id)) {
    characterGroupId.value = ''
    page.value = 1
    void reload()
  }
  await loadLibrary()
}

function artistSelected(tag: string) {
  return pickedArtists.value.some((item) => item.tag === tag)
}

function modifierSelected(tag: ModifierTag) {
  return pickedModifiers.value.some((item) => item.category === tag.category && item.tagEn === tag.tagEn)
}

const shownCount = ref(0)
const badgeBump = ref(false)

function promptTotal() {
  return pickedArtists.value.length
    + pickedCharacters.value.length
    + pickedModifiers.value.length
    + pickedBundles.value.length
}

function landBadge() {
  const next = promptTotal()
  const grew = next > shownCount.value
  shownCount.value = next
  if (!grew) {
    return
  }
  badgeBump.value = false
  requestAnimationFrame(() => {
    badgeBump.value = true
  })
}

function releaseBadge() {
  shownCount.value = promptTotal()
}

function flyToPrompt(event?: Event) {
  const target = document.querySelector<HTMLElement>('.fab-icon.gold')
  const current = event?.currentTarget
  if (!target || !(current instanceof HTMLElement) || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    landBadge()
    return
  }
  const card = current.closest('article, figure')
  const img = card?.querySelector('img') ?? null
  const from = (img ?? current).getBoundingClientRect()
  const to = target.getBoundingClientRect()
  const ghost = img ? document.createElement('img') : document.createElement('div')
  if (ghost instanceof HTMLImageElement && img) {
    ghost.src = img.currentSrc || img.src
    ghost.alt = ''
  } else {
    ghost.textContent = (current.textContent || '').trim().slice(0, 8)
  }
  Object.assign(ghost.style, {
    position: 'fixed',
    zIndex: '80',
    left: `${from.left}px`,
    top: `${from.top}px`,
    width: `${Math.max(from.width, 36)}px`,
    height: `${Math.max(from.height, 36)}px`,
    objectFit: 'cover',
    objectPosition: 'top center',
    borderRadius: '10px',
    pointerEvents: 'none',
    display: 'grid',
    placeItems: 'center',
    background: '#fffdf8',
    color: '#1e2420',
    font: '600 12px "Microsoft JhengHei", sans-serif',
    boxShadow: '0 12px 24px rgba(30, 36, 32, 0.18)',
  })
  document.body.appendChild(ghost)
  const dx = to.left + to.width / 2 - (from.left + from.width / 2)
  const dy = to.top + to.height / 2 - (from.top + from.height / 2)
  const animation = ghost.animate([
    { transform: 'translate(0px, 0px) scale(1)', opacity: 1 },
    { transform: `translate(${dx * 0.42}px, ${Math.min(dy, 0) - 140}px) scale(0.55)`, opacity: 1, offset: 0.55 },
    { transform: `translate(${dx}px, ${dy}px) scale(0.16)`, opacity: 0.2 },
  ], { duration: 640, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'forwards' })
  animation.onfinish = () => {
    ghost.remove()
    landBadge()
  }
}

function toggleArtist(artist: PromptArtist, event?: Event) {
  if (artistSelected(artist.tag)) {
    pickedArtists.value = pickedArtists.value.filter((item) => item.tag !== artist.tag)
    releaseBadge()
    return
  }
  pickedArtists.value = [...pickedArtists.value, {
    tag: artist.tag,
    name: artist.name,
    weight: 1,
    thumbnailUrl: artistAltUrl(artist.tag) || null,
  }]
  drawerKind.value = 'all'
  flyToPrompt(event)
  rememberCopy({
    id: `artist:${artist.tag}`,
    name: artist.name,
    tags: [artist.tag.replaceAll('_', ' ')],
    thumb: artistAltUrl(artist.tag) || null,
    kind: 'artists',
  })
}

function stepWeight(weight: number, direction: number) {
  const next = Math.min(2.5, Math.max(0.1, weight + direction * weightStep.value))
  return Math.round(next * 100) / 100
}

function writePhraseWeight(key: string, weight: number) {
  const next = Math.round(Math.min(2.5, Math.max(0.1, weight)) * 100) / 100
  if (key.startsWith('artist:')) {
    const tag = key.slice('artist:'.length)
    pickedArtists.value = pickedArtists.value.map((item) => (item.tag === tag ? { ...item, weight: next } : item))
    return
  }
  if (key.startsWith('character:')) {
    const tag = key.slice('character:'.length)
    pickedCharacters.value = pickedCharacters.value.map((item) => (item.tag === tag ? { ...item, weight: next } : item))
    return
  }
  if (key.startsWith('modifier:')) {
    const tagEn = key.slice('modifier:'.length)
    pickedModifiers.value = pickedModifiers.value.map((item) => {
      if (item.tagEn !== tagEn || (drawerKind.value !== 'all' && item.category !== drawerKind.value)) {
        return item
      }
      return { ...item, weight: next }
    })
    return
  }
  if (key.startsWith('bundle:')) {
    const id = key.slice('bundle:'.length)
    pickedBundles.value = pickedBundles.value.map((item) => (item.id === id ? { ...item, weight: next } : item))
  }
}

function nudgePhrase(key: string, direction: number) {
  const current = activePhrases.value.find((item) => item.key === key)
  if (!current) {
    return
  }
  writePhraseWeight(key, stepWeight(current.weight, direction))
}

function clearPhraseWeight(key: string) {
  writePhraseWeight(key, 1)
}

function setPhraseMuted(key: string, muted: boolean) {
  if (key.startsWith('artist:')) {
    const tag = key.slice('artist:'.length)
    pickedArtists.value = pickedArtists.value.map((item) => (item.tag === tag ? { ...item, muted } : item))
    return
  }
  if (key.startsWith('character:')) {
    const tag = key.slice('character:'.length)
    pickedCharacters.value = pickedCharacters.value.map((item) => (item.tag === tag ? { ...item, muted } : item))
    return
  }
  if (key.startsWith('modifier:')) {
    const tagEn = key.slice('modifier:'.length)
    pickedModifiers.value = pickedModifiers.value.map((item) => {
      if (item.tagEn !== tagEn || (drawerKind.value !== 'all' && item.category !== drawerKind.value)) {
        return item
      }
      return { ...item, muted }
    })
    return
  }
  if (key.startsWith('bundle:')) {
    const id = key.slice('bundle:'.length)
    pickedBundles.value = pickedBundles.value.map((item) => (item.id === id ? { ...item, muted } : item))
  }
}

function formatWeight(weight: number) {
  const rounded = Math.round(weight * 100) / 100
  const text = Number.isInteger(rounded) ? rounded.toFixed(1) : String(rounded)
  return `×${text}`
}

function syncTuneAnchor() {
  const line = tagLine.value
  const phrase = selectedPhrase.value
  if (!line || !phrase) {
    return
  }
  const token = line.querySelector<HTMLElement>(`[data-key="${CSS.escape(phrase.key)}"]`)
  if (!token) {
    return
  }
  const lineRect = line.getBoundingClientRect()
  const rect = token.getBoundingClientRect()
  const center = rect.left - lineRect.left + rect.width / 2
  tuneAnchor.value = Math.min(line.clientWidth - 18, Math.max(18, center))
}

function placePhrase(fromKey: string, insertAt: number) {
  const keys = activePhrases.value.map((item) => item.key)
  const from = keys.indexOf(fromKey)
  if (from < 0) {
    return
  }
  let to = insertAt
  if (from < to) {
    to -= 1
  }
  to = Math.max(0, Math.min(keys.length - 1, to))
  if (to === from) {
    return
  }
  const next = [...keys]
  const [moved] = next.splice(from, 1)
  if (!moved) {
    return
  }
  next.splice(to, 0, moved)
  const nextOrders = { ...phraseOrders.value, [drawerKind.value]: next }
  if (drawerKind.value !== 'all') {
    delete nextOrders.all
  }
  phraseOrders.value = nextOrders
}

function flipChildren(container: HTMLElement | null) {
  if (!container) {
    return () => {}
  }
  const before = new Map(
    [...container.querySelectorAll<HTMLElement>('[data-key]')].map((node) => [
      node.dataset.key,
      node.getBoundingClientRect(),
    ]),
  )
  return () => {
    void nextTick(() => {
      for (const node of container.querySelectorAll<HTMLElement>('[data-key]')) {
        const prev = before.get(node.dataset.key)
        if (!prev) {
          continue
        }
        const next = node.getBoundingClientRect()
        const dx = prev.left - next.left
        const dy = prev.top - next.top
        if (Math.abs(dx) < 1 && Math.abs(dy) < 1) {
          continue
        }
        node.style.transition = 'none'
        node.style.transform = `translate(${dx}px, ${dy}px)`
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            node.style.transition = 'transform 280ms cubic-bezier(0.22, 1, 0.36, 1)'
            node.style.transform = ''
            const clear = () => {
              node.style.transition = ''
              node.removeEventListener('transitionend', clear)
            }
            node.addEventListener('transitionend', clear)
          })
        })
      }
    })
  }
}

function measureInsert(clientX: number, clientY: number) {
  const line = tagLine.value
  if (!line) {
    return
  }
  const nodes = [...line.querySelectorAll<HTMLElement>('.tag-token')]
  if (!nodes.length) {
    return
  }
  const gaps: { index: number; x: number; y: number; h: number }[] = []
  nodes.forEach((node, index) => {
    const rect = node.getBoundingClientRect()
    gaps.push({ index, x: rect.left, y: rect.top, h: rect.height })
    if (index === nodes.length - 1) {
      gaps.push({ index: index + 1, x: rect.right, y: rect.top, h: rect.height })
    }
  })
  let best = gaps[0]
  let bestScore = Number.POSITIVE_INFINITY
  for (const gap of gaps) {
    const score = Math.abs(gap.y + gap.h / 2 - clientY) * 3 + Math.abs(gap.x - clientX)
    if (score < bestScore) {
      best = gap
      bestScore = score
    }
  }
  if (!best) {
    return
  }
  const lineRect = line.getBoundingClientRect()
  dragInsert.value = best.index
  dragCaret.value = {
    x: best.x - lineRect.left,
    y: best.y - lineRect.top,
    h: Math.min(best.h, 22),
  }
}

function onPhrasePointerDown(event: PointerEvent, key: string) {
  if (event.button !== 0) {
    return
  }
  const startX = event.clientX
  const startY = event.clientY
  let dragging = false
  const move = (ev: PointerEvent) => {
    if (!dragging && Math.hypot(ev.clientX - startX, ev.clientY - startY) < 5) {
      return
    }
    dragging = true
    dragKey.value = key
    dragPoint.value = { x: ev.clientX, y: ev.clientY }
    measureInsert(ev.clientX, ev.clientY)
  }
  const up = () => {
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', up)
    if (dragging && dragInsert.value >= 0) {
      const playLine = flipChildren(tagLine.value)
      const playPicks = flipChildren(pickStrip.value)
      placePhrase(key, dragInsert.value)
      playLine()
      playPicks()
      selectedKey.value = key
      void nextTick(syncTuneAnchor)
    } else if (!dragging) {
      selectedKey.value = selectedKey.value === key ? '' : key
      void nextTick(syncTuneAnchor)
    }
    dragKey.value = ''
    dragCaret.value = null
    dragInsert.value = -1
  }
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', up)
}

function onPhraseBoxPointerDown(event: PointerEvent) {
  const target = event.target as HTMLElement
  if (target.closest('.tag-token, .tune, .strip-arrow, button')) {
    return
  }
  const figure = target.closest('figure')
  const key = figure?.getAttribute('data-key')
  if (key) {
    selectedKey.value = selectedKey.value === key ? '' : key
    void nextTick(syncTuneAnchor)
    return
  }
  selectedKey.value = ''
}

function characterSelected(tag: string) {
  return pickedCharacters.value.some((item) => item.tag === tag)
}

function characterModeOn(tag: string, mode: 'prompt' | 'trigger' | 'all') {
  if (mode === 'prompt') {
    return characterSelected(tag)
  }
  return pickedBundles.value.some((item) => item.id === `character:${tag}:${mode}`)
}

function characterJoined(tag: string) {
  return characterModeOn(tag, 'prompt') || characterModeOn(tag, 'trigger') || characterModeOn(tag, 'all')
}

function characterButtonLabel(tag: string, mode: 'prompt' | 'trigger' | 'all', idle: string) {
  if (characterModeOn(tag, mode)) {
    return '✓ 已加入'
  }
  if (mode !== 'prompt' && copiedKey.value === `${tag}:${mode}-fail`) {
    return '複製失敗'
  }
  return idle
}

function clearCharacterAdds(tag: string) {
  pickedCharacters.value = pickedCharacters.value.filter((item) => item.tag !== tag)
  pickedBundles.value = pickedBundles.value.filter(
    (item) => item.id !== `character:${tag}:trigger` && item.id !== `character:${tag}:all`,
  )
}

function chooseCharacter(character: PromptCharacter, event?: Event) {
  copiedKey.value = ''
  if (characterModeOn(character.tag, 'prompt')) {
    clearCharacterAdds(character.tag)
    releaseBadge()
    return
  }
  clearCharacterAdds(character.tag)
  pickedCharacters.value = [...pickedCharacters.value, {
    tag: character.tag,
    name: character.name,
    weight: 1,
    thumbnailUrl: characterDisplaySrc(character) || character.thumbnailUrl,
  }]
  drawerKind.value = 'all'
  flyToPrompt(event)
  rememberCopy({
    id: `character:${character.tag}`,
    name: character.name,
    tags: [character.tag.replaceAll('_', ' ')],
    thumb: characterDisplaySrc(character) || character.thumbnailUrl,
    kind: 'characters',
  })
}

const IDENTITY_TAGS = new Set([
  '1girl', '2girls', '3girls', '4girls', '5girls', '6+girls',
  '1boy', '2boys', '3boys', '4boys', '5boys', '6+boys',
  '1other', '2others', '3others',
  'multiple girls', 'multiple boys', 'multiple others',
  'solo', 'solo focus', 'no humans',
])
const HAIR_ACCESSORY = /hairband|hair ribbon|hair ornament|hair bow|hairclip|hair clip|hair flower|hairpin|hair stick|hair bobbles|hair scrunchie|hair bell/
const BODY_TRAIT = /\b(tail|tails|ears|ear|horn|horns|wing|wings|fang|fangs|pupil|pupils|skin|heterochromia|ahoge|bangs|sidelocks|twintails|ponytail|braid|braids|hime cut|bob cut)\b/

function tagKind(tag: string, character: PromptCharacter) {
  const value = tag.toLowerCase()
  const name = character.name.toLowerCase()
  const series = (character.seriesName || '').toLowerCase()
  if (IDENTITY_TAGS.has(value) || value === name || value === series || value === character.tag.replaceAll('_', ' ')) {
    return 'identity'
  }
  if (HAIR_ACCESSORY.test(value)) {
    return 'outfit'
  }
  if (value.includes('hair') || value.endsWith('eyes') || value.endsWith('eye') || BODY_TRAIT.test(value)) {
    return 'trait'
  }
  return 'outfit'
}

const copiedKey = ref('')
const previewCharacter = ref<PromptCharacter | null>(null)
const previewArtist = ref<PromptArtist | null>(null)
const previewLens = ref<LensTag | null>(null)
const COMPARE_ARTISTS_MAX = 4
const compareArtists = ref<PromptArtist[]>([])
const compareOpen = ref(false)

function compareIndex(tag: string) {
  const index = compareArtists.value.findIndex((item) => item.tag === tag)
  return index >= 0 ? index + 1 : 0
}

function toggleCompareArtist(artist: PromptArtist) {
  const exists = compareArtists.value.some((item) => item.tag === artist.tag)
  if (exists) {
    compareArtists.value = compareArtists.value.filter((item) => item.tag !== artist.tag)
    if (compareArtists.value.length === 0) {
      compareOpen.value = false
    }
    return
  }
  if (compareArtists.value.length >= COMPARE_ARTISTS_MAX) {
    status.value = `最多同時比較 ${COMPARE_ARTISTS_MAX} 位畫師`
    return
  }
  compareArtists.value = [...compareArtists.value, artist]
  status.value = ''
}

function removeCompareArtist(tag: string) {
  compareArtists.value = compareArtists.value.filter((item) => item.tag !== tag)
  if (compareArtists.value.length === 0) {
    compareOpen.value = false
  }
}

function clearCompareArtists() {
  compareArtists.value = []
  compareOpen.value = false
}

function openCompareModal() {
  if (compareArtists.value.length === 0) {
    status.value = '請先在畫師卡片上點選「比較」按鈕（最多 4 位）'
    return
  }
  compareOpen.value = true
}

function addAllCompareArtists() {
  for (const artist of compareArtists.value) {
    if (!artistSelected(artist.tag)) {
      toggleArtist(artist)
    }
  }
}

const STAGE_CHARACTERS_MAX = 3
const stagedCharacters = ref<StagedCharacter[]>([])
const stageOpen = ref(false)

function stageIndex(tag: string) {
  const index = stagedCharacters.value.findIndex((item) => item.character.tag === tag)
  return index >= 0 ? index + 1 : 0
}

function defaultHorizontals(count: number): StageHorizontal[] {
  if (count === 2) return ['left', 'right']
  if (count >= 3) return ['left', 'center', 'right']
  return ['center']
}

function toggleStageCharacter(character: PromptCharacter) {
  const exists = stagedCharacters.value.some((item) => item.character.tag === character.tag)
  if (exists) {
    const next = stagedCharacters.value.filter((item) => item.character.tag !== character.tag)
    stagedCharacters.value = next
    if (next.length === 0) {
      stageOpen.value = false
    }
    return
  }
  if (stagedCharacters.value.length >= STAGE_CHARACTERS_MAX) {
    status.value = `最多同時選取 ${STAGE_CHARACTERS_MAX} 位角色`
    return
  }
  const nextCount = stagedCharacters.value.length + 1
  const presets = defaultHorizontals(nextCount)
  const next = [
    ...stagedCharacters.value.map((item, idx) => ({
      ...item,
      horizontal: presets[idx] ?? item.horizontal,
    })),
    {
      character,
      horizontal: presets[nextCount - 1] ?? 'right',
      depth: 'normal' as StageDepth,
    },
  ]
  stagedCharacters.value = next
  status.value = ''
}

function removeStageCharacter(tag: string) {
  const next = stagedCharacters.value.filter((item) => item.character.tag !== tag)
  stagedCharacters.value = next
  if (next.length === 0) {
    stageOpen.value = false
  }
}

function clearStageCharacters() {
  stagedCharacters.value = []
  stageOpen.value = false
}

function updateStagePosition(tag: string, patch: { horizontal?: StageHorizontal; depth?: StageDepth }) {
  stagedCharacters.value = stagedCharacters.value.map((item) =>
    item.character.tag === tag
      ? {
          ...item,
          horizontal: patch.horizontal ?? item.horizontal,
          depth: patch.depth ?? item.depth,
        }
      : item,
  )
}

function swapStageCharacters(indexA: number, indexB: number) {
  const list = [...stagedCharacters.value]
  const a = list[indexA]
  const b = list[indexB]
  if (!a || !b) {
    return
  }
  list[indexA] = { ...a, character: b.character }
  list[indexB] = { ...b, character: a.character }
  stagedCharacters.value = list
}

function openStageModal() {
  if (stagedCharacters.value.length === 0) {
    status.value = '請先在角色卡片上點選「站位」按鈕（可選 1～3 位）'
    return
  }
  stageOpen.value = true
}

function applyStagePromptToBasket(assembled: string) {
  const first = stagedCharacters.value[0]?.character
  const names = stagedCharacters.value.map((item) => item.character.name).join(' × ')
  const bundle: PromptBundle = {
    id: 'multi-character-stage',
    name: stagedCharacters.value.length >= 2 ? `多角色站位：${names}` : (first?.name || '角色'),
    tags: [assembled],
    thumb: first ? (characterDisplaySrc(first) || first.thumbnailUrl) : null,
    kind: 'characters',
  }
  pickedCharacters.value = []
  pickedBundles.value = [
    ...pickedBundles.value.filter((item) => item.id !== 'multi-character-stage'),
    bundle,
  ]
  rememberCopy(bundle)
  drawerKind.value = 'all'
  stageOpen.value = false
  drawerOpen.value = true
  landBadge()
}
const artistAltFiles = ref<Record<string, string>>({})
const artistAltFailed = ref<Record<string, boolean>>({})
const detectedR2Base = ref('')
let copyTimer = 0

async function writeClipboard(text: string) {
  try {
    await navigator.clipboard.writeText(text)
  } catch {
    const area = document.createElement('textarea')
    area.value = text
    area.setAttribute('readonly', '')
    area.style.position = 'fixed'
    area.style.left = '-9999px'
    document.body.appendChild(area)
    area.select()
    const copied = document.execCommand('copy')
    area.remove()
    if (!copied) {
      throw new Error('copy failed')
    }
  }
}

function isReusableCopy(item: PromptBundle) {
  return !item.id.startsWith('prompt:')
}

function readRecentCopies(): PromptBundle[] {
  try {
    const raw = JSON.parse(localStorage.getItem(RECENT_COPY_KEY) || '[]') as PromptBundle[]
    if (!Array.isArray(raw)) {
      return []
    }
    const reusable = raw.filter((item) => item?.id && item.name && Array.isArray(item.tags) && isReusableCopy(item))
    if (reusable.length !== raw.length) {
      localStorage.setItem(RECENT_COPY_KEY, JSON.stringify(reusable.slice(0, 24)))
    }
    return reusable
  } catch {
    return []
  }
}

function splitPromptTags(text: string) {
  return text.split(/[,，]/).map((part) => part.trim()).filter(Boolean)
}

function persistRecentCopies() {
  localStorage.setItem(RECENT_COPY_KEY, JSON.stringify(recentCopies.value.slice(0, 24)))
}

function askClearRecent() {
  if (!canClearRecent.value) {
    return
  }
  recentClearOpen.value = true
}

function clearRecentCopies() {
  const liveKeys = addedMaterials.value
    .filter((item) => item.id.startsWith('live:'))
    .map((item) => item.id.slice('live:'.length))
  for (const key of liveKeys) {
    removeDrawerItem(key)
  }
  recentCopies.value = []
  persistRecentCopies()
  recentClearOpen.value = false
}

function rememberCopy(entry: PromptBundle) {
  recentCopies.value = [entry, ...recentCopies.value.filter((item) => item.id !== entry.id && isReusableCopy(item))].slice(0, 24)
  persistRecentCopies()
}

function phraseCountLabel(count: number) {
  return count > 1 ? `合併 ${count} 項` : '1 項'
}

function onStripWheel(event: WheelEvent) {
  const el = event.currentTarget as HTMLElement
  el.scrollLeft += event.deltaY + event.deltaX
  hidePickPreview()
  syncStrips()
}

function onPickScroll() {
  hidePickPreview()
  syncStrips()
}

function stripEnds(el: HTMLElement | null) {
  if (!el) {
    return { left: false, right: false }
  }
  const max = el.scrollWidth - el.clientWidth
  return { left: el.scrollLeft > 2, right: max - el.scrollLeft > 2 }
}

function syncStrips() {
  const kind = stripEnds(kindStrip.value)
  const pick = stripEnds(pickStrip.value)
  stripEdges.value = {
    kindLeft: kind.left,
    kindRight: kind.right,
    pickLeft: pick.left,
    pickRight: pick.right,
  }
}

function nudgeStrip(el: HTMLElement | null, direction: number) {
  el?.scrollBy({ left: direction * 148, behavior: 'smooth' })
}

function addBundle(item: PromptBundle, event?: Event) {
  if (!pickedBundles.value.some((bundle) => bundle.id === item.id)) {
    pickedBundles.value = [...pickedBundles.value, item]
    drawerKind.value = 'all'
    flyToPrompt(event)
  }
}

async function loadSavedArtists() {
  if (!token.value) {
    savedArtists.value = []
    return
  }
  try {
    const page = await listArtists({ page: 1, size: 48, saved: true, token: token.value })
    savedArtists.value = page.content
  } catch {
    savedArtists.value = []
  }
}

function showPickPreview(event: MouseEvent, thumb: string | null) {
  if (dragKey.value || !hasThumbnail(thumb)) {
    pickPreview.value = null
    return
  }
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
  const height = 220 * (445 / 297)
  const half = height / 2
  const centered = rect.top + rect.height / 2
  pickPreview.value = {
    src: thumbSrc(thumb),
    top: Math.min(window.innerHeight - 12 - half, Math.max(12 + half, centered)),
    right: window.innerWidth - rect.left + 14,
  }
}

function hidePickPreview() {
  pickPreview.value = null
}

async function removeMaterial(id: string) {
  if (id.startsWith('live:')) {
    const key = id.slice('live:'.length)
    removeDrawerItem(key)
    recentCopies.value = recentCopies.value.filter(
      (item) => item.id !== key && item.id !== `${key}:trigger` && item.id !== `${key}:all`,
    )
    persistRecentCopies()
    return
  }
  if (id.startsWith('fav-artist:')) {
    const tag = id.slice('fav-artist:'.length)
    if (!token.value) {
      openLogin()
      return
    }
    try {
      rememberMark(await toggleArtistFavorite(token.value, tag))
      savedArtists.value = savedArtists.value.filter((item) => item.tag !== tag)
      await loadLibrary()
      if (artistChip.value === 'fav') {
        void reload()
      }
    } catch {
      error.value = '無法移除收藏'
    }
    return
  }
  if (id.startsWith('fav-character:')) {
    const tag = id.slice('fav-character:'.length)
    const character = favoriteCharacters.value.find((item) => item.tag === tag)
    if (character) {
      toggleCharacterFavorite(character)
    }
    return
  }
  if (id.startsWith('fav-lens:')) {
    const tagEn = id.slice('fav-lens:'.length)
    const tag = favoriteLenses.value.find((item) => item.tagEn === tagEn)
    if (tag) {
      toggleLensFavorite(tag)
    }
    return
  }
  recentCopies.value = recentCopies.value.filter((item) => item.id !== id && isReusableCopy(item))
  persistRecentCopies()
}

function useMaterial(id: string, event?: Event) {
  if (id.startsWith('live:')) {
    selectedKey.value = id.slice('live:'.length)
    return
  }
  if (id.startsWith('fav-artist:')) {
    const artist = savedArtists.value.find((item) => `fav-artist:${item.tag}` === id)
    if (!artist) {
      return
    }
    if (artistSelected(artist.tag)) {
      selectedKey.value = `artist:${artist.tag}`
    } else if (pickedBundles.value.some((item) => item.id === `artist:${artist.tag}`)) {
      selectedKey.value = `bundle:artist:${artist.tag}`
    } else {
      toggleArtist(artist, event)
    }
    return
  }
  if (id.startsWith('fav-character:')) {
    const character = favoriteCharacters.value.find((item) => `fav-character:${item.tag}` === id)
    if (!character) {
      return
    }
    if (characterSelected(character.tag)) {
      selectedKey.value = `character:${character.tag}`
    } else {
      const joinedBundle = pickedBundles.value.find(
        (item) => item.id === `character:${character.tag}:trigger` || item.id === `character:${character.tag}:all`,
      )
      if (joinedBundle) {
        selectedKey.value = `bundle:${joinedBundle.id}`
      } else {
        chooseCharacter(character, event)
      }
    }
    return
  }
  if (id.startsWith('fav-lens:')) {
    const tag = favoriteLenses.value.find((item) => `fav-lens:${item.tagEn}` === id)
    if (!tag) {
      return
    }
    if (lensSelected(tag)) {
      selectedKey.value = `modifier:${tag.tagEn}`
    } else if (pickedBundles.value.some((item) => item.id === `modifier:${tag.tagEn}`)) {
      selectedKey.value = `bundle:modifier:${tag.tagEn}`
    } else {
      toggleLens(tag, event)
    }
    return
  }
  const recent = recentCopies.value.find((item) => item.id === id)
  if (recent) {
    addBundle(recent, event)
  }
}
function hasThumbnail(url: string | null | undefined) {
  if (!url || !url.trim()) {
    return false
  }
  return !/\/thumbs\/(?:\.webp)?$/.test(url)
}

function thumbSrc(url: string | null | undefined) {
  return resolveThumbnailUrl(url)
}

async function loadArtistAltPreviews() {
  try {
    const response = await fetch('/artist-alt-previews.json')
    if (!response.ok) {
      return
    }
    const data = (await response.json()) as Record<string, string>
    if (data && typeof data === 'object') {
      artistAltFiles.value = data
    }
  } catch {
    artistAltFiles.value = {}
  }
}

function artistAltFile(tag: string) {
  return artistAltFiles.value[tag] ?? ''
}

function extractR2Base(url: string | null | undefined): string {
  if (!url) {
    return ''
  }
  const match = url.trim().match(/^(https?:\/\/.+?)\/(?:artists|characters)\/thumbs\//i)
  return match?.[1]?.replace(/\/+$/, '') ?? ''
}

function resolveArtistR2Base(hintUrl?: string | null): string {
  const envBase = (import.meta.env.VITE_THUMBS_PUBLIC_BASE_URL ?? '').trim().replace(/\/+$/, '')
  if (envBase) {
    return envBase
  }
  const fromHint = extractR2Base(hintUrl)
  if (fromHint) {
    if (!detectedR2Base.value) {
      detectedR2Base.value = fromHint
    }
    return fromHint
  }
  if (detectedR2Base.value) {
    return detectedR2Base.value
  }
  for (const item of artists.value) {
    const found = extractR2Base(item.thumbnailUrl)
    if (found) {
      detectedR2Base.value = found
      return found
    }
  }
  for (const item of characters.value) {
    const found = extractR2Base(item.thumbnailUrl)
    if (found) {
      detectedR2Base.value = found
      return found
    }
  }
  return ''
}

function artistAltUrl(tag: string, fallbackThumbUrl?: string | null) {
  const file = artistAltFile(tag)
  if (!file) {
    return ''
  }
  const encoded = encodeURIComponent(file)
  const envBase = (import.meta.env.VITE_THUMBS_PUBLIC_BASE_URL ?? '').trim().replace(/\/+$/, '')
  if (envBase) {
    return `${envBase}/artists/alt-previews/${encoded}`
  }
  if (!import.meta.env.DEV) {
    const r2Base = resolveArtistR2Base(fallbackThumbUrl)
    if (r2Base) {
      return `${r2Base}/artists/alt-previews/${encoded}`
    }
  }
  return resolveThumbnailUrl(
    `/api/public/prompt-library/thumbs/artists/alt-previews/${encoded}`,
  )
}

function markArtistAltFailed(tag: string) {
  if (!tag || artistAltFailed.value[tag]) {
    return
  }
  artistAltFailed.value = { ...artistAltFailed.value, [tag]: true }
}

function artistDisplaySrc(artist: PromptArtist) {
  if (!artistAltFailed.value[artist.tag]) {
    const alt = artistAltUrl(artist.tag, artist.thumbnailUrl)
    if (alt) {
      return alt
    }
  }
  return thumbSrc(artist.thumbnailUrl)
}

function artistCopyThumb(id: string, thumb: string | null | undefined) {
  if (id.startsWith('artist:')) {
    return artistAltUrl(id.slice('artist:'.length)) || null
  }
  return thumb ?? null
}

function characterDisplaySrc(character: { tag: string; thumbnailUrl?: string | null }) {
  return hasThumbnail(character.thumbnailUrl) ? thumbSrc(character.thumbnailUrl) : ''
}

function artistPromptText(artist: PromptArtist) {
  return artist.tag.replaceAll('_', ' ')
}

async function copyArtistPrompt(artist: PromptArtist) {
  try {
    await writeClipboard(artistPromptText(artist))
    rememberCopy({
      id: `artist:${artist.tag}`,
      name: artist.name,
      tags: [artistPromptText(artist)],
      thumb: artistAltUrl(artist.tag) || null,
      kind: 'artists',
    })
    copiedKey.value = `${artist.tag}:artist`
  } catch {
    copiedKey.value = `${artist.tag}:artist-fail`
  }
  window.clearTimeout(copyTimer)
  copyTimer = window.setTimeout(() => {
    copiedKey.value = ''
  }, 1400)
}

function openArtistPreview(artist: PromptArtist) {
  previewCharacter.value = null
  previewLens.value = null
  previewArtist.value = artist
}

function lensPromptText(tag: LensTag) {
  return tag.tagEn.replaceAll('_', ' ')
}

async function copyLensPrompt(tag: LensTag) {
  const key = `${tag.group}:${tag.tagEn}`
  try {
    await writeClipboard(lensPromptText(tag))
    rememberCopy({
      id: `modifier:${tag.tagEn}`,
      name: lensPromptText(tag),
      tags: [tag.tagEn],
      thumb: tag.previewUrl,
      kind: 'camera',
    })
    copiedKey.value = `${key}:lens`
  } catch {
    copiedKey.value = `${key}:lens-fail`
  }
  window.clearTimeout(copyTimer)
  copyTimer = window.setTimeout(() => {
    copiedKey.value = ''
  }, 1400)
}

function openLensPreview(tag: LensTag) {
  previewCharacter.value = null
  previewArtist.value = null
  previewLens.value = tag
}

async function copyCharacterText(character: PromptCharacter, mode: 'trigger' | 'all', event?: Event) {
  const trigger = character.trigger?.trim() || character.tag.replaceAll('_', ' ')
  const text = mode === 'trigger' ? trigger : [trigger, ...(character.tags ?? [])].filter(Boolean).join(', ')
  const entry: PromptBundle = {
    id: `character:${character.tag}:${mode}`,
    name: character.name,
    tags: splitPromptTags(text),
    thumb: characterDisplaySrc(character) || character.thumbnailUrl,
    kind: 'characters',
  }
  copiedKey.value = ''
  if (characterModeOn(character.tag, mode)) {
    clearCharacterAdds(character.tag)
    releaseBadge()
  } else {
    clearCharacterAdds(character.tag)
    addBundle(entry, event)
  }
  try {
    await writeClipboard(text)
    copiedKey.value = `${character.tag}:${mode}`
  } catch {
    copiedKey.value = `${character.tag}:${mode}-fail`
  }
  rememberCopy(entry)
  window.clearTimeout(copyTimer)
  copyTimer = window.setTimeout(() => {
    copiedKey.value = ''
  }, 1400)
}

function lensSelected(tag: LensTag) {
  return pickedModifiers.value.some((item) => item.category === 'camera' && item.tagEn === tag.tagEn)
}

function toggleLens(tag: LensTag, event?: Event) {
  if (lensSelected(tag)) {
    pickedModifiers.value = pickedModifiers.value.filter(
      (item) => !(item.category === 'camera' && item.tagEn === tag.tagEn),
    )
    releaseBadge()
    return
  }
  pickedModifiers.value = [
    ...pickedModifiers.value,
    {
      category: 'camera',
      tagEn: tag.tagEn,
      labelZh: tag.labelZh,
      weight: 1,
      thumbnailUrl: tag.previewUrl,
    },
  ]
  drawerKind.value = 'all'
  flyToPrompt(event)
  rememberCopy({
    id: `modifier:${tag.tagEn}`,
    name: tag.tagEn.replaceAll('_', ' '),
    tags: [tag.tagEn],
    thumb: tag.previewUrl,
    kind: 'camera',
  })
}

function styleSelected(tag: LensTag) {
  return pickedModifiers.value.some((item) => item.category === 'style' && item.tagEn === tag.tagEn)
}

function toggleStyle(tag: LensTag, event?: Event) {
  if (styleSelected(tag)) {
    pickedModifiers.value = pickedModifiers.value.filter(
      (item) => !(item.category === 'style' && item.tagEn === tag.tagEn),
    )
    releaseBadge()
    return
  }
  pickedModifiers.value = [
    ...pickedModifiers.value,
    {
      category: 'style',
      tagEn: tag.tagEn,
      labelZh: tag.labelZh,
      weight: 1,
      thumbnailUrl: tag.previewUrl,
    },
  ]
  drawerKind.value = 'all'
  flyToPrompt(event)
  rememberCopy({
    id: `modifier:${tag.tagEn}`,
    name: tag.tagEn.replaceAll('_', ' '),
    tags: [tag.tagEn],
    thumb: tag.previewUrl,
    kind: 'style',
  })
}

async function copyStylePrompt(tag: LensTag) {
  const key = `${tag.group}:${tag.tagEn}`
  try {
    await writeClipboard(lensPromptText(tag))
    rememberCopy({
      id: `modifier:${tag.tagEn}`,
      name: lensPromptText(tag),
      tags: [tag.tagEn],
      thumb: tag.previewUrl,
      kind: 'style',
    })
    copiedKey.value = `${key}:style`
  } catch {
    copiedKey.value = `${key}:style-fail`
  }
  window.clearTimeout(copyTimer)
  copyTimer = window.setTimeout(() => {
    copiedKey.value = ''
  }, 1400)
}

function requestStyleProtectChange() {
  if (styleProtect.value) {
    styleConsentOpen.value = true
    return
  }
  styleProtect.value = true
  localStorage.setItem('genart.prompt.styleProtect', 'on')
  page.value = 1
  void reload()
}

function agreeStyleReveal() {
  styleProtect.value = false
  styleConsentOpen.value = false
  localStorage.setItem('genart.prompt.styleProtect', 'off')
  page.value = 1
  void reload()
}

function requestLensProtectChange() {
  if (lensProtect.value) {
    lensConsentOpen.value = true
    return
  }
  lensProtect.value = true
  localStorage.setItem('genart.prompt.lensProtect', 'on')
  page.value = 1
  void reload()
}

function agreeLensReveal() {
  lensProtect.value = false
  lensConsentOpen.value = false
  localStorage.setItem('genart.prompt.lensProtect', 'off')
  page.value = 1
  void reload()
}

function toggleModifier(tag: ModifierTag, event?: Event) {
  if (modifierSelected(tag)) {
    pickedModifiers.value = pickedModifiers.value.filter(
      (item) => !(item.category === tag.category && item.tagEn === tag.tagEn),
    )
    releaseBadge()
    return
  }
  pickedModifiers.value = [
    ...pickedModifiers.value,
    { category: tag.category, tagEn: tag.tagEn, labelZh: tag.labelZh, weight: 1 },
  ]
  drawerKind.value = 'all'
  flyToPrompt(event)
  rememberCopy({
    id: `modifier:${tag.tagEn}`,
    name: tag.labelZh || tag.tagEn,
    tags: [tag.tagEn],
    thumb: null,
    kind: tag.category as DrawerKind,
  })
}

function removeDrawerItem(key: string) {
  if (selectedKey.value === key) {
    selectedKey.value = ''
  }
  if (key.startsWith('bundle:')) {
    const id = key.slice('bundle:'.length)
    pickedBundles.value = pickedBundles.value.filter((item) => item.id !== id)
    releaseBadge()
    return
  }
  if (key.startsWith('artist:')) {
    const tag = key.slice('artist:'.length)
    pickedArtists.value = pickedArtists.value.filter((item) => item.tag !== tag)
    releaseBadge()
    return
  }
  if (key.startsWith('character:')) {
    const tag = key.slice('character:'.length)
    pickedCharacters.value = pickedCharacters.value.filter((item) => item.tag !== tag)
    releaseBadge()
    return
  }
  if (key.startsWith('modifier:')) {
    const tagEn = key.slice('modifier:'.length)
    pickedModifiers.value = pickedModifiers.value.filter((item) => {
      if (item.tagEn !== tagEn) {
        return true
      }
      return drawerKind.value !== 'all' && item.category !== drawerKind.value
    })
    releaseBadge()
  }
}

function nudgeModifier(tagEn: string, category: string, direction: number) {
  pickedModifiers.value = pickedModifiers.value.map((item) => {
    if (item.tagEn !== tagEn || item.category !== category) {
      return item
    }
    const next = Math.min(2.5, Math.max(0.1, item.weight + direction * weightStep.value))
    return { ...item, weight: Math.round(next * 100) / 100 }
  })
}

function selectChip(id: string) {
  if ((id === 'fav' || id === 'tested' || id.startsWith('cat:')) && !isLoggedIn.value) {
    openLogin()
    return
  }
  if (section.value === 'artists') {
    artistChip.value = id
  } else if (section.value === 'characters' && id === '') {
    clearFacets()
    return
  } else {
    seriesFilter.value = id
  }
  page.value = 1
  if (narrowScreen.value && section.value === 'artists') {
    railOpen.value = false
  }
  // Lens and style catalogues are already loaded in full. Filter them locally so
  // changing a subgroup cannot refetch or overwrite the fixed "全部" total.
  if (section.value !== 'camera' && section.value !== 'style') {
    void reload()
  }
}

function syncNarrowScreen() {
  const narrow = window.innerWidth <= NARROW_MAX
  narrowScreen.value = narrow
  if (narrow && !wasNarrow) {
    railOpen.value = false
    filterOpen.value = false
  }
  if (!narrow) {
    railOpen.value = true
  }
  wasNarrow = narrow
}

function toggleLibraryFilters() {
  if (narrowScreen.value) {
    railOpen.value = !railOpen.value
    filterOpen.value = false
    return
  }
  filterOpen.value = !filterOpen.value
}

function pickCharacterGroup(value: string) {
  setCharacterGroup(value)
  filterOpen.value = false
}

function pickCatalogLibraryFilter(next: string) {
  const current = catalogView.value?.groupFilter ?? ''
  catalogView.value?.selectFilter(current === next ? '' : next, true)
  filterOpen.value = false
}

function selectedOf(groupId: string) {
  return selectedFacets.value[groupId] ?? []
}

function formatCount(count: number) {
  if (count < 1000) {
    return String(count)
  }
  const scaled = count / 1000
  const digits = scaled >= 10 ? 0 : 1
  return `${scaled.toFixed(digits).replace(/\.0$/, '')}K`
}

function facetOptions(group: FacetGroup) {
  const selected = new Set(selectedOf(group.id))
  const needle = group.id === 'copyright' ? copyrightQuery.value.trim().toLowerCase() : ''
  return group.options
    .filter((option) => {
      const matches = !needle || `${option.label} ${option.value}`.toLowerCase().includes(needle)
      if (!matches) {
        return false
      }
      if (group.id !== 'copyright' || needle || selected.has(option.value)) {
        return true
      }
      return option.count >= 10
    })
    .slice()
    .sort((left, right) => {
      const rank = Number(selected.has(right.value)) - Number(selected.has(left.value))
      if (rank !== 0) {
        return rank
      }
      return right.count - left.count || left.label.localeCompare(right.label)
    })
}

const activeFacetChips = computed(() => {
  const chosen: { groupId: string; value: string; kind: string; label: string }[] = []
  for (const group of facetGroups.value) {
    const selected = new Set(selectedOf(group.id))
    for (const option of group.options) {
      if (!selected.has(option.value)) {
        continue
      }
      chosen.push({
        groupId: group.id,
        value: option.value,
        kind: FACET_KIND[group.id] ?? group.label.toUpperCase(),
        label: option.label,
      })
    }
  }
  return chosen
})

function toggleFacet(groupId: string, value: string) {
  const current = selectedOf(groupId)
  selectedFacets.value = {
    ...selectedFacets.value,
    [groupId]: current.includes(value) ? current.filter((item) => item !== value) : [...current, value],
  }
  page.value = 1
  void reload()
}

function removeFacet(groupId: string, value: string) {
  selectedFacets.value = {
    ...selectedFacets.value,
    [groupId]: selectedOf(groupId).filter((item) => item !== value),
  }
  page.value = 1
  void reload()
}

function clearFacets() {
  selectedFacets.value = { copyright: [], hair_color: [], eye_color: [] }
  copyrightQuery.value = ''
  page.value = 1
  void reload()
}

function toggleFacetGroup(groupId: string) {
  openFacets.value = { ...openFacets.value, [groupId]: !openFacets.value[groupId] }
}

async function loadFacets() {
  if (facetGroups.value.length) {
    return
  }
  try {
    facetGroups.value = await listCharacterFacets()
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '讀取分類失敗'
  }
}

function chipActive(id: string) {
  if (section.value === 'artists') {
    return artistChip.value === id
  }
  return seriesFilter.value === id
}

function applyServerPage(result: { content: PromptArtist[] | PromptCharacter[]; currentPage: number; totalPages: number; totalElements: number }, kind: 'artists' | 'characters') {
  if (kind === 'artists') {
    artists.value = result.content as PromptArtist[]
  } else {
    characters.value = result.content as PromptCharacter[]
  }
  page.value = result.currentPage
  totalPages.value = result.totalPages
  totalElements.value = result.totalElements
}

async function reload() {
  error.value = ''
  if (section.value === 'draw' || isCatalogType(section.value)) {
    loading.value = false
    return
  }
  loading.value = true
  try {
    if (section.value === 'artists') {
      const chip = artistChip.value
      const categoryId = chip.startsWith('cat:') ? Number(chip.slice(4)) : undefined
      applyServerPage(
        await listArtists({
          q: query.value,
          page: page.value,
          size: pageSize.value,
          token: token.value ?? undefined,
          categoryId,
          saved: chip === 'fav',
          tested: chip === 'tested',
          sort: artistSort.value,
          seed: artistSeed.value,
        }),
        'artists',
      )
      if (token.value) {
        void refreshMarks()
      } else {
        marks.value = {}
      }
    } else if (section.value === 'characters') {
      if (characterGroupId.value === 'fav') {
        const needle = query.value.trim().toLowerCase()
        const seriesSelected = new Set(selectedOf('copyright').map((v) => v.toLowerCase()))
        const hairSelected = selectedOf('hair_color').map((v) => v.toLowerCase().replaceAll('_', ' '))
        const eyeSelected = selectedOf('eye_color').map((v) => v.toLowerCase().replaceAll('_', ' '))
        const filtered = favoriteCharacters.value.filter((item) => {
          if (needle) {
            const haystack = [
              item.tag,
              item.name,
              item.seriesName,
              item.seriesTag,
              item.trigger,
              ...(item.tags ?? []),
            ]
              .join(' ')
              .toLowerCase()
            if (!haystack.includes(needle)) {
              return false
            }
          }
          if (seriesSelected.size > 0 && !seriesSelected.has((item.seriesTag || '').toLowerCase())) {
            return false
          }
          const normalizedTags = (item.tags ?? []).map((t) => t.toLowerCase().replaceAll('_', ' '))
          if (hairSelected.length > 0 && !hairSelected.some((h) => normalizedTags.includes(h))) {
            return false
          }
          if (eyeSelected.length > 0 && !eyeSelected.some((e) => normalizedTags.includes(e))) {
            return false
          }
          return true
        })
        totalElements.value = filtered.length
        totalPages.value = filtered.length === 0 ? 0 : Math.ceil(filtered.length / pageSize.value)
        if (totalPages.value > 0 && page.value > totalPages.value) {
          page.value = totalPages.value
        }
        const start = (page.value - 1) * pageSize.value
        characters.value = filtered.slice(start, start + pageSize.value)
      } else {
        applyServerPage(
          await listCharacters({
            q: query.value,
            series: selectedOf('copyright'),
            hairColors: selectedOf('hair_color'),
            eyeColors: selectedOf('eye_color'),
            categoryId: characterGroupId.value ? Number(characterGroupId.value) : undefined,
            token: token.value ?? undefined,
            page: page.value,
            size: pageSize.value,
          }),
          'characters',
        )
      }
      if (token.value) {
        void refreshCharacterMarks()
      } else {
        characterMarks.value = {}
      }
    } else if (section.value === 'modifiers') {
      modifierGroups.value = await listModifiers()
    } else if (token.value) {
      presets.value = await listPresets(token.value)
    } else {
      presets.value = []
    }
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '讀取失敗'
  } finally {
    loading.value = false
    resetPageScroll()
  }
}

function resetToFirstPage() {
  page.value = 1
  if (!catalogSection.value) {
    void reload()
  }
}

const postsOrder = ref<Extract<ArtistSort, 'posts-max' | 'posts-min'>>('posts-max')
const nameOrder = ref<Extract<ArtistSort, 'name-az' | 'name-za'>>('name-az')

const artistSortMode = computed<'posts' | 'name' | 'random'>(() => {
  if (artistSort.value.startsWith('posts')) {
    return 'posts'
  }
  if (artistSort.value.startsWith('name')) {
    return 'name'
  }
  return 'random'
})

const artistSortOptions = computed(() => {
  if (artistSortMode.value === 'posts') {
    return [
      { id: 'posts-max' as const, label: '熱度高→低' },
      { id: 'posts-min' as const, label: '熱度低→高' },
    ]
  }
  if (artistSortMode.value === 'name') {
    return [
      { id: 'name-az' as const, label: 'A-Z' },
      { id: 'name-za' as const, label: 'Z-A' },
    ]
  }
  return []
})

function setArtistSort(next: ArtistSort) {
  if (next === 'posts-max' || next === 'posts-min') {
    postsOrder.value = next
  } else if (next === 'name-az' || next === 'name-za') {
    nameOrder.value = next
  }
  if (next === 'random') {
    artistSeed.value = Math.floor(Math.random() * 2147483646) + 1
  } else if (artistSort.value === next) {
    return
  }
  artistSort.value = next
  resetToFirstPage()
}

function setArtistSortMode(mode: 'posts' | 'name' | 'random') {
  if (mode === 'posts') {
    setArtistSort(postsOrder.value)
    return
  }
  if (mode === 'name') {
    setArtistSort(nameOrder.value)
    return
  }
  setArtistSort('random')
}

function setPageSize(next: (typeof pageSizes)[number]) {
  if (pageSize.value === next) {
    return
  }
  pageSize.value = next
  resetToFirstPage()
}

function resetPageScroll() {
  pageTop.value?.scrollTo({ top: 0 })
  document.querySelector('.app-shell')?.scrollTo({ top: 0 })
}

function scrollToTop() {
  pageTop.value?.scrollTo({ top: 0, behavior: 'smooth' })
  document.querySelector('.app-shell')?.scrollTo({ top: 0, behavior: 'smooth' })
  window.scrollTo({ top: 0, behavior: 'smooth' })
}

function goToPage(next: number) {
  const last = Math.max(totalPages.value, 1)
  if (next === page.value) {
    return
  }
  if (next < 1 || next > last) {
    status.value = '頁碼超出範圍'
    return
  }
  page.value = next
  if (section.value === 'artists' || section.value === 'characters') {
    void reload()
  }
  resetPageScroll()
}

const promptCopied = ref(false)
const copySlip = ref<{ ok: boolean; text: string; count: number; expanded: boolean } | null>(null)
const copySlipStamp = ref(0)
let promptCopyTimer = 0
let slipTimer = 0
let slipHideAt = 0
let slipPaused = false

function armCopySlip(ms: number) {
  window.clearTimeout(slipTimer)
  slipHideAt = performance.now() + ms
  if (slipPaused) {
    return
  }
  slipTimer = window.setTimeout(() => {
    copySlip.value = null
  }, ms)
}

function showCopySlip(ok: boolean, text: string) {
  copySlipStamp.value += 1
  copySlip.value = {
    ok,
    text,
    count: Array.from(text).length,
    expanded: false,
  }
  armCopySlip(3500)
}

function pauseCopySlip() {
  if (!copySlip.value || slipPaused) {
    return
  }
  slipPaused = true
  window.clearTimeout(slipTimer)
}

function resumeCopySlip() {
  if (!copySlip.value || !slipPaused) {
    return
  }
  slipPaused = false
  armCopySlip(Math.max(0, slipHideAt - performance.now()))
}

function toggleCopySlip() {
  if (!copySlip.value?.ok) {
    return
  }
  copySlip.value = { ...copySlip.value, expanded: !copySlip.value.expanded }
}

function viewSavedCopies() {
  drawerOpen.value = true
  materialTab.value = 'saved'
}

async function copyPrompt() {
  if (!promptText.value) {
    error.value = '尚未加入任何標籤'
    return
  }
  try {
    await navigator.clipboard.writeText(promptText.value)
  } catch {
    showCopySlip(false, '')
    return
  }
  promptCopied.value = true
  window.clearTimeout(promptCopyTimer)
  promptCopyTimer = window.setTimeout(() => {
    promptCopied.value = false
  }, 2000)
  showCopySlip(true, promptText.value)
}

function applyPreset(preset: PromptPreset, event?: Event) {
  const raw = preset.artistTagsJson
  if (Array.isArray(raw)) {
    const nextArtists: PickedArtist[] = []
    for (const item of raw) {
      if (!item || typeof item !== 'object') {
        continue
      }
      const row = item as { tag?: string; weight?: number }
      if (!row.tag) {
        continue
      }
      nextArtists.push({ tag: row.tag, name: row.tag, weight: Number(row.weight ?? 1), thumbnailUrl: null })
    }
    pickedArtists.value = nextArtists
  }
  pickedCharacters.value = preset.characterTag
    ? [{
        name: preset.characterTag,
        tag: preset.characterTag,
        weight: 1,
        thumbnailUrl: null,
      }]
    : []
  const next: PickedModifier[] = []
  const pushList = (rawTags: string | null, category: string) => {
    if (!rawTags) {
      return
    }
    for (const piece of rawTags.split(',')) {
      const token = piece.trim()
      if (!token) {
        continue
      }
      const weightedMatch = token.match(/^\((.+):([0-9.]+)\)$/)
      next.push({
        category,
        tagEn: weightedMatch?.[1] ?? token,
        labelZh: weightedMatch?.[1] ?? token,
        weight: weightedMatch ? Number(weightedMatch[2]) : 1,
      })
    }
  }
  pushList(preset.clothingTags, 'clothing')
  pushList(preset.poseExpressionTags, 'pose')
  pushList(preset.extraTags, 'background')
  pickedModifiers.value = next
  drawerKind.value = 'all'
  flyToPrompt(event)
  status.value = `已載入「${preset.presetName}」`
}

function toggleCatalogTag(tag: LensTag, event?: Event) {
  if (!catalogSection.value) {
    return
  }
  const category = CATALOG_DRAWER[catalogSection.value]
  if (pickedModifiers.value.some((item) => item.category === category && item.tagEn === tag.tagEn)) {
    pickedModifiers.value = pickedModifiers.value.filter(
      (item) => !(item.category === category && item.tagEn === tag.tagEn),
    )
    releaseBadge()
    return
  }
  pickedModifiers.value = [
    ...pickedModifiers.value,
    {
      category,
      tagEn: tag.tagEn,
      labelZh: tag.labelZh,
      weight: 1,
      thumbnailUrl: tag.previewUrl,
    },
  ]
  drawerKind.value = 'all'
  flyToPrompt(event)
}

function applyDrawToBasket(payload: { characterTags: string; slots: DrawSlot[] }) {
  const identity = IDENTITY_TAGS
  for (const piece of payload.characterTags.split(',')) {
    const raw = piece.trim()
    if (!raw) {
      continue
    }
    const tag = raw.replaceAll(' ', '_')
    const spaced = tag.replaceAll('_', ' ')
    if (identity.has(tag) || identity.has(spaced)) {
      if (!pickedModifiers.value.some((item) => item.category === 'composition' && item.tagEn === tag)) {
        pickedModifiers.value = [
          ...pickedModifiers.value,
          { category: 'composition', tagEn: tag, labelZh: spaced, weight: 1 },
        ]
      }
      continue
    }
    if (!pickedCharacters.value.some((item) => item.tag === tag)) {
      pickedCharacters.value = [
        ...pickedCharacters.value,
        { tag, name: spaced, weight: 1, thumbnailUrl: null },
      ]
    }
  }
  for (const slot of payload.slots) {
    const category = DRAW_SLOT_CATEGORY[slot.coreSlot] ?? 'composition'
    if (pickedModifiers.value.some((item) => item.category === category && item.tagEn === slot.tagEn)) {
      continue
    }
    pickedModifiers.value = [
      ...pickedModifiers.value,
      {
        category,
        tagEn: slot.tagEn,
        labelZh: slot.labelZh,
        weight: 1,
      },
    ]
  }
  drawerKind.value = 'all'
  drawerOpen.value = true
  status.value = '已送入右側 Prompt 籃'
}

function browseLibrary() {
  if (section.value === 'draw') {
    section.value = 'artists'
  }
}

function onDrawCopied(text: string) {
  showCopySlip(true, text)
}

function saveStep() {
  const step = Math.min(0.5, Math.max(0.01, weightStep.value))
  weightStep.value = Math.round(step * 100) / 100
  localStorage.setItem('genart.prompt.step', String(weightStep.value))
  settingsOpen.value = false
}

function scrollChips(event: WheelEvent) {
  const element = event.currentTarget as HTMLElement
  const maxScroll = element.scrollWidth - element.clientWidth
  if (maxScroll <= 0) return

  const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY
  if (!delta) return

  event.preventDefault()
  element.scrollLeft += delta
}

</script>

<template>
  <div class="bench" :class="{ 'drawer-open': drawerOpen && section !== 'draw' }">
    <div class="bench-main">
    <header class="mast">
      <div class="nav-row">
        <div class="nav-top">
          <RouterLink class="mark" to="/" aria-label="回館廳">
            <img :src="markCrest" alt="">
          </RouterLink>
          <div class="nav-actions">
            <div class="mode-switch" role="tablist" aria-label="工作模式">
              <button type="button" role="tab" :class="{ on: section !== 'draw' }" :aria-selected="section !== 'draw'" @click="browseLibrary">瀏覽圖庫</button>
              <button type="button" role="tab" :class="{ on: section === 'draw' }" :aria-selected="section === 'draw'" @click="section = 'draw'">構圖抽卡機</button>
            </div>
            <RouterLink class="to-analyze" to="/analyze">解析圖片</RouterLink>
          </div>
          <div class="nav-tools">
            <div class="account">
              <button
                v-if="isLoggedIn"
                type="button"
                class="avatar"
                :aria-label="user?.name || '帳號'"
                @click="accountOpen = !accountOpen"
              >
                <img v-if="avatarSrc" :src="avatarSrc" alt="" @error="avatarFailed = true">
                <template v-else>{{ user?.initials || '我' }}</template>
              </button>
              <button v-else type="button" class="guest" aria-label="訪客" @click="openLogin">訪客</button>
              <div v-if="accountOpen && isLoggedIn" class="menu">
                <p class="account-mail" :title="user?.name">{{ user?.name }}</p>
                <RouterLink class="account-profile-link" to="/profile" @click="accountOpen = false">個人主頁</RouterLink>
                <button type="button" @click="logout(); accountOpen = false">登出</button>
              </div>
            </div>
          </div>
        </div>
        <div class="chips category-chips" role="tablist" aria-label="分類瀏覽" @wheel="scrollChips">
          <button class="primary-chip" type="button" :class="{ on: section === 'artists' }" @click="section = 'artists'">畫師</button>
          <button class="primary-chip" type="button" :class="{ on: section === 'characters' }" @click="section = 'characters'">角色</button>
          <button
            v-for="type in CATALOG_TYPES"
            :key="type"
            type="button"
            class="catalog-chip"
            :class="{ on: section === type }"
            @click="section = type"
          >
            {{ CATALOG_LABEL[type] }}
          </button>
        </div>
      </div>
      <form v-if="section !== 'draw'" class="search" role="search" @submit.prevent="resetToFirstPage">
        <button
          type="button"
          class="rail-toggle"
          :aria-expanded="railOpen"
          :aria-controls="catalogSection ? 'catalog-rail' : 'library-rail'"
          :aria-label="railOpen ? '收合側欄' : '展開側欄'"
          @click="railOpen = !railOpen"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4 7h16M4 12h16M4 17h16" />
          </svg>
        </button>
        <input
          v-if="catalogSection"
          v-model="catalogQuery"
          type="search"
          :placeholder="`搜尋${CATALOG_LABEL[catalogSection]}中英文或別名`"
        />
        <input v-else v-model="query" type="search" placeholder="搜尋畫師 tag、角色名、作品名" />
        <button
          type="button"
          aria-label="篩選"
          :aria-expanded="narrowScreen ? railOpen : filterOpen"
          @click="toggleLibraryFilters"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4 6h16M7 12h10M10 18h4" />
          </svg>
        </button>
        <div v-if="filterOpen" class="filter">
          <template v-if="section === 'artists'">
            <p>篩選</p>
            <button type="button" :class="{ on: chipActive('') }" @click="selectChip(''); filterOpen = false">全部</button>
            <button
              v-if="isLoggedIn"
              type="button"
              :class="{ on: chipActive('fav') }"
              @click="selectChip('fav'); filterOpen = false"
            >
              我的收藏
            </button>
            <button
              type="button"
              :class="{ on: chipActive('tested') }"
              @click="selectChip('tested'); filterOpen = false"
            >
              {{ testedCount ? `已測試過 (${testedCount})` : '已測試過' }}
            </button>
            <button
              v-for="category in isLoggedIn ? artistCategories : []"
              :key="category.id"
              type="button"
              :class="{ on: chipActive(`cat:${category.id}`) }"
              @click="selectChip(`cat:${category.id}`); filterOpen = false"
            >
              {{ category.name }}
            </button>
          </template>
          <template v-else-if="section === 'characters'">
            <p>作品群組</p>
            <button type="button" :class="{ on: characterGroupId === 'fav' }" @click="pickCharacterGroup('fav')">
              {{ favoriteCharacters.length ? `收藏 (${favoriteCharacters.length})` : '收藏' }}
            </button>
            <button
              v-for="category in characterCategories"
              :key="category.id"
              type="button"
              :class="{ on: characterGroupId === String(category.id) }"
              @click="pickCharacterGroup(String(category.id))"
            >
              {{ category.name }}
            </button>
          </template>
          <template v-else-if="catalogSection">
            <p>收藏與群組</p>
            <button
              type="button"
              :class="{ on: catalogView?.groupFilter === 'fav' }"
              @click="pickCatalogLibraryFilter('fav')"
            >
              我的收藏
            </button>
            <button
              v-for="folder in catalogView?.folders ?? []"
              :key="folder.id"
              type="button"
              :class="{ on: catalogView?.groupFilter === `folder:${folder.id}` }"
              @click="pickCatalogLibraryFilter(`folder:${folder.id}`)"
            >
              {{ folder.name }}
            </button>
          </template>
        </div>
      </form>
    </header>

    <div class="workspace" :class="{ 'rail-closed': !railOpen && !catalogSection && section !== 'draw', solo: section === 'draw' || !!catalogSection }">
    <button
      v-if="narrowScreen && railOpen && section !== 'draw'"
      class="rail-backdrop"
      type="button"
      aria-label="關閉篩選"
      @click="railOpen = false"
    ></button>
    <aside v-if="section !== 'draw' && !catalogSection" id="library-rail" class="rail" aria-label="篩選" :inert="!railOpen">
      <div v-if="section === 'characters'" class="rail-filters">
        <section class="facet">
          <button type="button" class="facet-head" @click="toggleFacetGroup('groups')">
            <span>作品群組</span>
            <span class="facet-meta">
              <span v-if="characterGroupId" class="facet-badge">1</span>
              <span>{{ openFacets.groups ? '▴' : '▾' }}</span>
            </span>
          </button>
          <div v-show="openFacets.groups" class="facet-body">
            <div class="facet-list">
              <button type="button" class="facet-option" :class="{ on: characterGroupId === 'fav' }" @click="setCharacterGroup('fav')">
                <span aria-hidden="true" style="display:grid;place-items:center;font-size:14px;line-height:1;">♥</span>
                <span class="facet-name">收藏</span>
                <span v-if="favoriteCharacters.length" class="facet-count">{{ favoriteCharacters.length }}</span>
              </button>
              <button
                v-for="category in characterCategories"
                :key="category.id"
                type="button"
                class="facet-option"
                :class="{ on: characterGroupId === String(category.id) }"
                @click="setCharacterGroup(String(category.id))"
              >
                <i class="chip-dot" :style="{ background: category.color }"></i>
                <span class="facet-name">{{ category.name }}</span>
                <span class="facet-count">{{ category.artistCount }}</span>
              </button>
            </div>
          </div>
        </section>
        <section v-for="group in facetGroups" :key="group.id" class="facet">
          <button type="button" class="facet-head" @click="toggleFacetGroup(group.id)">
            <span>{{ group.label }}</span>
            <span class="facet-meta">
              <span v-if="selectedOf(group.id).length" class="facet-badge">{{ selectedOf(group.id).length }}</span>
              <span>{{ openFacets[group.id] ? '▴' : '▾' }}</span>
            </span>
          </button>
          <div v-show="openFacets[group.id]" class="facet-body">
            <input
              v-if="group.id === 'copyright'"
              v-model="copyrightQuery"
              class="facet-search"
              type="search"
              placeholder="搜尋作品"
            />
            <div class="facet-list">
              <label
                v-for="option in facetOptions(group)"
                :key="option.value"
                class="facet-option"
                :class="{ on: selectedOf(group.id).includes(option.value) }"
              >
                <input
                  type="checkbox"
                  :checked="selectedOf(group.id).includes(option.value)"
                  @change="toggleFacet(group.id, option.value)"
                />
                <span class="facet-name" :title="option.label">{{ option.label }}</span>
                <span class="facet-count">{{ formatCount(option.count) }}</span>
              </label>
            </div>
          </div>
        </section>
      </div>
      <div v-else-if="section === 'camera'" class="rail-filters">
        <section class="facet">
          <button type="button" class="facet-head" @click="artistFiltersOpen = !artistFiltersOpen">
            <span>大分類</span>
            <span>{{ artistFiltersOpen ? '▴' : '▾' }}</span>
          </button>
          <div v-show="artistFiltersOpen" class="facet-body">
            <div class="facet-list">
              <button
                v-for="chip in chips"
                :key="chip.id || 'all'"
                type="button"
                class="facet-option filter-option"
                :class="{ on: chipActive(chip.id) }"
                @click="selectChip(chip.id)"
              >
                <span class="facet-name" style="grid-column: 1 / 3">{{ chip.label }}</span>
                <span v-if="chip.count" class="facet-count">{{ chip.count }}</span>
              </button>
              <button
                type="button"
                class="facet-option filter-option"
                :class="{ on: lensProtect }"
                @click="requestLensProtectChange"
              >
                <span class="facet-name" style="grid-column: 1 / 3">保護模式</span>
                <span class="facet-count">{{ lensProtect ? '開' : '關' }}</span>
              </button>
            </div>
            <p v-if="lensProtect && lensHiddenCount" class="lens-hidden">已隱藏 {{ lensHiddenCount }} 筆限制級</p>
          </div>
        </section>
      </div>
      <div v-else-if="section === 'style'" class="rail-filters">
        <section class="facet">
          <button type="button" class="facet-head" @click="artistFiltersOpen = !artistFiltersOpen">
            <span>大分類</span>
            <span>{{ artistFiltersOpen ? '▴' : '▾' }}</span>
          </button>
          <div v-show="artistFiltersOpen" class="facet-body">
            <div class="facet-list">
              <button
                v-for="chip in chips"
                :key="chip.id || 'all'"
                type="button"
                class="facet-option filter-option"
                :class="{ on: chipActive(chip.id) }"
                @click="selectChip(chip.id)"
              >
                <span class="facet-name" style="grid-column: 1 / 3">{{ chip.label }}</span>
                <span v-if="chip.count" class="facet-count">{{ chip.count }}</span>
              </button>
              <button
                type="button"
                class="facet-option filter-option"
                :class="{ on: styleProtect }"
                @click="requestStyleProtectChange"
              >
                <span class="facet-name" style="grid-column: 1 / 3">保護模式</span>
                <span class="facet-count">{{ styleProtect ? '開' : '關' }}</span>
              </button>
            </div>
            <p v-if="styleProtect && styleHiddenCount" class="lens-hidden">已隱藏 {{ styleHiddenCount }} 筆限制級</p>
          </div>
        </section>
      </div>
      <div v-else-if="section === 'artists'" class="rail-filters">
        <section class="facet">
          <button type="button" class="facet-head" @click="artistFiltersOpen = !artistFiltersOpen">
            <span>篩選</span>
            <span>{{ artistFiltersOpen ? '▴' : '▾' }}</span>
          </button>
          <div v-show="artistFiltersOpen" class="facet-body">
            <div class="facet-list">
              <button
                v-for="chip in chips"
                :key="chip.id || 'all'"
                type="button"
                class="facet-option filter-option"
                :class="{ on: chipActive(chip.id) }"
                @click="selectChip(chip.id)"
              >
                <i v-if="chip.color" class="chip-dot" :style="{ background: chip.color }"></i>
                <span class="facet-name" :style="chip.color ? undefined : { gridColumn: '1 / 3' }">{{ chip.label }}</span>
                <span v-if="chip.count" class="facet-count">{{ chip.count }}</span>
              </button>
            </div>
          </div>
        </section>
      </div>
      <nav v-else aria-label="篩選">
        <button
          v-for="chip in chips"
          :key="chip.id || 'all'"
          type="button"
          :class="{ on: chipActive(chip.id) }"
          @click="selectChip(chip.id)"
        >
          <i v-if="chip.color" class="chip-dot" :style="{ background: chip.color }"></i>
          {{ chip.label }}
        </button>
      </nav>
    </aside>

    <div class="stage">
      <div v-if="(section === 'characters' || section === 'artists') && !catalogEmpty" class="active-filters">
        <template v-if="section === 'artists'">
          <div class="page-tools">
            <button type="button" :class="{ on: artistSortMode === 'posts' }" @click="setArtistSortMode('posts')">排序：熱度</button>
            <button type="button" :class="{ on: artistSortMode === 'name' }" @click="setArtistSortMode('name')">排序：名稱</button>
            <button type="button" :class="{ on: artistSortMode === 'random' }" @click="setArtistSortMode('random')">隨機</button>
          </div>
          <div v-if="artistSortOptions.length" class="page-tools sort-options">
            <button
              v-for="option in artistSortOptions"
              :key="option.id"
              type="button"
              :class="{ on: artistSort === option.id }"
              @click="setArtistSort(option.id)"
            >
              {{ option.label }}
            </button>
          </div>
        </template>
        <template v-if="section === 'characters'">
          <div class="active-chips">
            <button
              v-for="chip in activeFacetChips"
              :key="`${chip.groupId}:${chip.value}`"
              type="button"
              @click="removeFacet(chip.groupId, chip.value)"
            >
              {{ chip.kind }} {{ chip.label }} ✕
            </button>
          </div>
          <button v-if="activeFacetChips.length" type="button" class="clear-all" @click="clearFacets">清除全部 ✕</button>
        </template>
        <strong v-if="!loading">{{ totalElements.toLocaleString() }} {{ section === 'artists' ? '畫師' : '角色' }}</strong>
      </div>

      <p v-if="error" class="banner">
        {{ error }}
        <button type="button" class="retry" @click="reload">重試</button>
      </p>
      <p v-else-if="status" class="banner ok">{{ status }}</p>

      <main
        ref="pageTop"
        class="board"
        :class="{ drawing: section === 'draw', cataloging: !!catalogSection }"
      >
        <div v-show="section === 'draw'" class="draw-host">
          <PromptDrawPanel
            :picked-characters="drawCharacterEntries"
            :syntax-mode="syntaxMode"
            :basket-count="shownCount"
            @update:syntax-mode="syntaxMode = $event"
            @apply="applyDrawToBasket"
            @go-characters="section = 'characters'"
            @open-basket="drawerOpen = true"
            @copied="onDrawCopied"
          />
        </div>
        <div v-if="catalogSection" class="catalog-host">
          <TagCategoryView
            ref="catalogView"
            :category-type="catalogSection"
            :selected-tag-ens="catalogSelectedTagEns"
            :query="catalogQuery"
            :rail-open="railOpen"
            @toggle="toggleCatalogTag"
          />
        </div>
        <template v-else-if="section !== 'draw'">
        <div v-if="!loading && !catalogEmpty" class="pager-row">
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
          <div v-if="section === 'artists'" class="compare-toolbar">
            <button
              type="button"
              class="compare-launch"
              :class="{ ready: compareArtists.length > 0 }"
              @click="openCompareModal"
            >
              比較畫師 ({{ compareArtists.length }}/{{ COMPARE_ARTISTS_MAX }})
            </button>
            <button
              v-if="compareArtists.length > 0"
              type="button"
              class="compare-clear"
              aria-label="清空比較清單"
              @click="clearCompareArtists"
            >
              ×
            </button>
          </div>
          <div v-if="section === 'characters'" class="compare-toolbar">
            <button
              type="button"
              class="compare-launch"
              :class="{ ready: stagedCharacters.length > 0 }"
              @click="openStageModal"
            >
              多角色站位 ({{ stagedCharacters.length }}/{{ STAGE_CHARACTERS_MAX }})
            </button>
            <button
              v-if="stagedCharacters.length > 0"
              type="button"
              class="compare-clear"
              aria-label="清空多角色站位"
              @click="clearStageCharacters"
            >
              ×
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
        <div v-if="loading && (section === 'artists' || section === 'characters')" class="masonry skeleton-grid" aria-hidden="true">
          <article v-for="slot in pageSize" :key="slot" class="card skeleton-card"></article>
        </div>
        <p v-else-if="loading" class="empty">正在讀取圖庫…</p>
        <p v-else-if="catalogEmpty && (section === 'artists' || section === 'characters')" class="empty solo">{{ emptyCatalogText }}</p>

        <div v-else-if="section === 'artists'" class="masonry artists">
          <article
            v-for="artist in artists"
            :key="artist.tag"
            class="card"
            :class="{
              picked: artistSelected(artist.tag),
              comparing: compareIndex(artist.tag) > 0,
              'no-thumb': !artistDisplaySrc(artist),
            }"
          >
            <div class="frame">
              <LibraryThumb
                :src="artistDisplaySrc(artist)"
                :alt="artist.name"
                :subtitle="artist.name"
                @error="markArtistAltFailed(artist.tag)"
              />
              <span v-if="artist.tier" class="tier">T{{ artist.tier }}</span>
              <button class="ov-full edge lower" type="button" aria-label="預覽" @click.stop="openArtistPreview(artist)">
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
                </svg>
              </button>
              <button
                class="compare-toggle"
                type="button"
                :class="{ on: compareIndex(artist.tag) > 0 }"
                :aria-pressed="compareIndex(artist.tag) > 0"
                :aria-label="compareIndex(artist.tag) > 0 ? '取消比較' : '加入比較'"
                :title="compareIndex(artist.tag) > 0 ? '取消比較' : '加入比較（最多 4 位）'"
                @click.stop="toggleCompareArtist(artist)"
              >
                <span v-if="compareIndex(artist.tag) > 0">{{ compareIndex(artist.tag) }}</span>
                <svg v-else viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M7 16l-4-4 4-4M17 8l4 4-4 4M3 12h18" />
                </svg>
              </button>
              <button
                class="love in-frame"
                type="button"
                :aria-pressed="markOf(artist.tag).favorite"
                :aria-label="markOf(artist.tag).favorite ? '取消收藏' : '收藏'"
                @click.stop="onFavorite(artist)"
              >
                {{ markOf(artist.tag).favorite ? '♥' : '♡' }}
              </button>
              <button
                class="folder"
                type="button"
                :aria-label="primaryColor(artist.tag) ? '已分類' : '加入群組'"
                @click.stop="openFolder(artist, $event)"
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    :fill="primaryColor(artist.tag) || '#fff'"
                    d="M10 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-8l-2-2Z"
                  />
                </svg>
              </button>
              <div class="artist-actions">
                <button type="button" @click.stop="toggleArtist(artist, $event)">
                  {{ artistSelected(artist.tag) ? '✓ 已加入' : '加入 Prompt' }}
                </button>
                <button type="button" @click.stop="copyArtistPrompt(artist)">
                  {{ copiedKey === `${artist.tag}:artist` ? '已複製' : copiedKey === `${artist.tag}:artist-fail` ? '複製失敗' : (hasThumbnail(artist.thumbnailUrl) ? '複製 Prompt' : '複製 Trigger') }}
                </button>
              </div>
            </div>
            <div class="meta">
              <div>
                <strong>{{ artist.tag }}</strong>
                <span>{{ artist.name }} · {{ artist.count ?? 0 }}</span>
              </div>
            </div>
          </article>
        </div>

        <div v-else-if="section === 'characters'" class="masonry characters">
          <article
            v-for="character in characters"
            :key="character.tag"
            class="card"
            :class="{
              picked: characterJoined(character.tag),
              comparing: stageIndex(character.tag) > 0,
              'no-thumb': !characterDisplaySrc(character),
            }"
          >
            <div class="frame">
              <LibraryThumb
                :src="characterDisplaySrc(character)"
                :alt="character.name"
                :subtitle="character.name"
              />
              <div class="card-overlay">
                <p class="ov-label">TRIGGER</p>
                <p class="ov-trigger">{{ character.trigger || character.tag.replaceAll('_', ' ') }}</p>
                <p class="ov-label">TAGS · {{ character.tags?.length ?? 0 }}</p>
                <div class="ov-tags">
                  <span
                    v-for="item in character.tags"
                    :key="item"
                    :class="tagKind(item, character)"
                  >{{ item }}</span>
                </div>
                <div class="ov-actions">
                  <button class="act-prompt" type="button" @click.stop="chooseCharacter(character, $event)">
                    {{ characterButtonLabel(character.tag, 'prompt', '加入 Prompt') }}
                  </button>
                  <button class="act-trigger" type="button" @click.stop="copyCharacterText(character, 'trigger', $event)">
                    {{ characterButtonLabel(character.tag, 'trigger', 'Trigger') }}
                  </button>
                  <button class="act-all" type="button" @click.stop="copyCharacterText(character, 'all', $event)">
                    {{ characterButtonLabel(character.tag, 'all', 'Trigger + tags') }}
                  </button>
                </div>
              </div>
              <button
                v-if="isLoggedIn"
                class="love in-frame"
                type="button"
                :aria-pressed="isCharacterFavorite(character.tag)"
                :aria-label="isCharacterFavorite(character.tag) ? '取消收藏' : '收藏'"
                @click.stop="toggleCharacterFavorite(character)"
              >
                {{ isCharacterFavorite(character.tag) ? '♥' : '♡' }}
              </button>
              <button
                class="folder"
                :class="{ solo: !isLoggedIn }"
                type="button"
                :aria-label="characterColor(character.tag) ? '已分類' : '加入群組'"
                @click.stop="openCharacterFolder(character, $event)"
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    :fill="characterColor(character.tag) || '#fff'"
                    d="M10 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-8l-2-2Z"
                  />
                </svg>
              </button>
              <button class="ov-full edge" :class="{ lower: isLoggedIn }" type="button" aria-label="原圖" @click.stop="previewArtist = null; previewLens = null; previewCharacter = character">
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
                </svg>
              </button>
              <button
                class="compare-toggle"
                :class="{ on: stageIndex(character.tag) > 0, compact: !isLoggedIn }"
                type="button"
                :aria-pressed="stageIndex(character.tag) > 0"
                :aria-label="stageIndex(character.tag) > 0 ? '移出多角色站位' : '加入多角色站位'"
                :title="stageIndex(character.tag) > 0 ? '移出多角色站位' : '加入多角色站位（最多 3 位）'"
                @click.stop="toggleStageCharacter(character)"
              >
                <span v-if="stageIndex(character.tag) > 0">{{ stageIndex(character.tag) }}</span>
                <svg v-else viewBox="0 0 24 24" aria-hidden="true">
                  <circle cx="9" cy="8" r="3" />
                  <circle cx="16.5" cy="9" r="2.5" />
                  <path d="M3.5 19a5.5 5.5 0 0 1 11 0M14.5 19a4.5 4.5 0 0 1 6.5-3.5" />
                </svg>
              </button>
            </div>
            <div class="meta cast-meta">
              <div>
                <strong :title="character.tag">{{ character.tag }}</strong>
                <span :title="character.seriesName || character.name">{{ character.seriesName || character.name }}</span>
              </div>
            </div>
          </article>
        </div>

        <div v-else-if="section === 'modifiers'" class="mod-board">
          <div class="pills">
            <button
              v-for="row in pagedModifiers"
              :key="row.tag.id"
              type="button"
              :class="{ on: modifierSelected(row.tag) }"
              @click="toggleModifier(row.tag, $event)"
            >
              <strong>{{ row.tag.labelZh || row.tag.tagEn }}</strong>
              <span>{{ CATEGORY_LABEL[row.category] ?? row.category }} · {{ row.tag.tagEn }}</span>
            </button>
          </div>
          <p v-if="!pagedModifiers.length" class="empty">這個分類目前沒有輔助詞。</p>
        </div>

        <div v-else-if="section === 'style'" class="masonry">
          <article
            v-for="tag in pagedStyles"
            :key="`${tag.group}:${tag.tagEn}`"
            class="card"
            :class="{ picked: styleSelected(tag), 'no-thumb': !hasThumbnail(tag.previewUrl) }"
          >
            <div class="frame">
              <LibraryThumb
                :src="hasThumbnail(tag.previewUrl) ? thumbSrc(tag.previewUrl) : ''"
                :alt="tag.tagEn.replaceAll('_', ' ')"
                :subtitle="tag.labelZh || tag.tagEn.replaceAll('_', ' ')"
              />
              <button class="ov-full edge lower" type="button" aria-label="原圖" @click.stop="openLensPreview(tag)">
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
                </svg>
              </button>
              <button
                class="love in-frame"
                type="button"
                :aria-pressed="styleFavorite(tag.tagEn)"
                :aria-label="styleFavorite(tag.tagEn) ? '取消收藏' : '收藏'"
                @click.stop="toggleStyleFavorite(tag)"
              >
                {{ styleFavorite(tag.tagEn) ? '♥' : '♡' }}
              </button>
              <button
                class="folder"
                type="button"
                :aria-label="styleColor(tag.tagEn) ? '已分類' : '加入群組'"
                @click.stop="openStyleFolder(tag, $event)"
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    :fill="styleColor(tag.tagEn) || '#fff'"
                    d="M10 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-8l-2-2Z"
                  />
                </svg>
              </button>
              <div class="artist-actions">
                <button type="button" @click.stop="toggleStyle(tag, $event)">
                  {{ styleSelected(tag) ? '✓ 已加入' : '加入 Prompt' }}
                </button>
                <button type="button" @click.stop="copyStylePrompt(tag)">
                  {{ copiedKey === `${tag.group}:${tag.tagEn}:style` ? '已複製' : copiedKey === `${tag.group}:${tag.tagEn}:style-fail` ? '複製失敗' : (hasThumbnail(tag.previewUrl) ? '複製 Prompt' : '複製 Trigger') }}
                </button>
              </div>
            </div>
            <div class="meta">
              <div>
                <strong :title="tag.tagEn">{{ tag.tagEn.replaceAll('_', ' ') }}</strong>
                <span>{{ tag.labelZh }}</span>
              </div>
            </div>
          </article>
        </div>

        <div v-else-if="section === 'camera'" class="masonry">
          <article
            v-for="tag in pagedLens"
            :key="`${tag.group}:${tag.tagEn}`"
            class="card"
            :class="{ picked: lensSelected(tag), 'no-thumb': !hasThumbnail(tag.previewUrl) }"
          >
            <div class="frame">
              <LibraryThumb
                :src="hasThumbnail(tag.previewUrl) ? thumbSrc(tag.previewUrl) : ''"
                :alt="tag.tagEn.replaceAll('_', ' ')"
                :subtitle="tag.labelZh || tag.tagEn.replaceAll('_', ' ')"
              />
              <button class="ov-full edge lower" type="button" aria-label="原圖" @click.stop="openLensPreview(tag)">
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
                </svg>
              </button>
              <button
                class="love in-frame"
                type="button"
                :aria-pressed="lensFavorite(tag.tagEn)"
                :aria-label="lensFavorite(tag.tagEn) ? '取消收藏' : '收藏'"
                @click.stop="toggleLensFavorite(tag)"
              >
                {{ lensFavorite(tag.tagEn) ? '♥' : '♡' }}
              </button>
              <button
                class="folder"
                type="button"
                :aria-label="lensColor(tag.tagEn) ? '已分類' : '加入群組'"
                @click.stop="openLensFolder(tag, $event)"
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    :fill="lensColor(tag.tagEn) || '#fff'"
                    d="M10 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-8l-2-2Z"
                  />
                </svg>
              </button>
              <div class="artist-actions">
                <button type="button" @click.stop="toggleLens(tag, $event)">
                  {{ lensSelected(tag) ? '✓ 已加入' : '加入 Prompt' }}
                </button>
                <button type="button" @click.stop="copyLensPrompt(tag)">
                  {{ copiedKey === `${tag.group}:${tag.tagEn}:lens` ? '已複製' : copiedKey === `${tag.group}:${tag.tagEn}:lens-fail` ? '複製失敗' : (hasThumbnail(tag.previewUrl) ? '複製 Prompt' : '複製 Trigger') }}
                </button>
              </div>
            </div>
            <div class="meta">
              <div>
                <strong :title="tag.tagEn">{{ tag.tagEn.replaceAll('_', ' ') }}</strong>
                <span>{{ tag.labelZh }}</span>
              </div>
            </div>
          </article>
        </div>

        <div v-else class="preset-list">
          <p v-if="!isLoggedIn" class="empty">登入後才能讀取已儲存的組合。這裡只能瀏覽與載入，不能新增、修改或刪除。</p>
          <article v-for="preset in pagedPresets" :key="preset.id" class="preset">
            <div>
              <strong>{{ preset.presetName }}</strong>
              <span>{{ preset.characterTag || '未指定角色' }}</span>
            </div>
            <button type="button" @click="applyPreset(preset, $event)">載入</button>
          </article>
        </div>
        <div v-if="!loading && !catalogEmpty" class="pager-row">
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
      </main>
    </div>
    </div>

    <div v-if="!drawerOpen && section !== 'draw'" class="fab-stack">
      <button class="fab-icon" type="button" aria-label="置頂" @click="scrollToTop">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 19V6M6 11l6-6 6 6" />
        </svg>
      </button>
      <button class="fab-icon gold" type="button" :aria-label="shownCount ? `組裝 Prompt，${shownCount} 項` : '組裝 Prompt'" @click="drawerOpen = true">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z" />
          <path d="M12 12l8-4.5M12 12v9M12 12L4 7.5" />
        </svg>
        <em v-if="shownCount" class="fab-badge" :class="{ bump: badgeBump }">{{ shownCount }}</em>
      </button>
    </div>

    <div v-if="menuTag" class="pop-backdrop" @click="menuTag = null">
      <div class="folder-pop" :style="{ top: `${menuPos.top}px`, left: `${menuPos.left}px` }" @click.stop>
        <button
          v-if="menuKind === 'artist'"
          type="button"
          :class="{ on: markOf(menuTag).tested }"
          @click="onToggleTested"
        >
          <i class="tested-dot"></i>
          <span>已測試過</span>
          <em>{{ markOf(menuTag).tested ? '✓' : '' }}</em>
        </button>
        <p v-if="!menuCategories().length" class="pop-empty">還沒有群組</p>
        <button
          v-for="category in menuCategories()"
          :key="category.id"
          type="button"
          :class="{ on: menuCategoryOn(category.id) }"
          @click="onMenuCategory(category.id)"
        >
          <i :style="{ background: category.color }"></i>
          <span>{{ category.name }}</span>
          <em>{{ menuCategoryOn(category.id) ? '✓' : '' }}</em>
        </button>
        <button class="manage" type="button" @click="manageTarget = menuKind; manageOpen = true; menuTag = null">+ 管理群組</button>
      </div>
    </div>

    <div v-if="manageOpen" class="modal-backdrop" @click.self="manageOpen = false">
      <section class="category-modal" role="dialog" aria-labelledby="manage-title">
        <header>
          <h2 id="manage-title">管理群組</h2>
          <button type="button" @click="manageOpen = false">關閉</button>
        </header>
        <form @submit.prevent="addCategory">
          <input v-model="categoryName" maxlength="40" placeholder="新群組名稱" />
          <div class="swatches">
            <button
              v-for="color in ARTIST_CATEGORY_COLORS"
              :key="color"
              type="button"
              :class="{ on: categoryColor === color }"
              :style="{ background: color }"
              :aria-label="color"
              @click="categoryColor = color"
            ></button>
          </div>
          <button class="add" type="submit" :disabled="categoryBusy">新增群組</button>
        </form>
        <ul>
          <li v-for="category in manageTarget === 'character' ? characterCategories : manageTarget === 'lens' ? lensCategories : manageTarget === 'style' ? styleCategories : artistCategories" :key="category.id">
            <input :value="category.name" maxlength="40" @change="renameCategory(category, ($event.target as HTMLInputElement).value)" />
            <div class="swatches">
              <button
                v-for="color in ARTIST_CATEGORY_COLORS"
                :key="color"
                type="button"
                :class="{ on: category.color === color }"
                :style="{ background: color }"
                :aria-label="color"
                @click="recolorCategory(category, color)"
              ></button>
            </div>
            <span>{{ category.artistCount }}</span>
            <button type="button" @click="removeCategory(category)">刪除</button>
          </li>
        </ul>
      </section>
    </div>
    </div>
    <aside
      class="drawer"
      :class="{ open: drawerOpen && section !== 'draw' }"
      :inert="!drawerOpen || section === 'draw'"
      :aria-hidden="!drawerOpen || section === 'draw'"
      aria-label="Prompt 組裝"
    >
      <div class="drawer-pane">
      <header>
        <strong>Prompt</strong>
        <div class="drawer-tools">
          <button type="button" aria-label="Settings" @click="settingsOpen = !settingsOpen">Settings</button>
          <button type="button" @click="drawerOpen = false">收合</button>
        </div>
      </header>
      <div class="h-strip" @mouseenter="syncStrips">
        <button v-show="stripEdges.kindLeft" type="button" class="strip-arrow prev" aria-label="向左" @click="nudgeStrip(kindStrip, -1)">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 6l-6 6 6 6" /></svg>
        </button>
        <div ref="kindStrip" class="kind-tabs" role="tablist" aria-label="提示詞種類" @wheel.prevent="onStripWheel" @scroll="syncStrips">
        <button
          v-for="kind in promptKinds"
          :key="kind.id"
          type="button"
          role="tab"
          :class="{ on: drawerKind === kind.id }"
          :aria-selected="drawerKind === kind.id"
          @click="drawerKind = kind.id"
        >
          {{ kind.label }}
          <em v-if="kind.count">{{ kind.count }}</em>
        </button>
        </div>
        <button v-show="stripEdges.kindRight" type="button" class="strip-arrow next" aria-label="向右" @click="nudgeStrip(kindStrip, 1)">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 6l6 6-6 6" /></svg>
        </button>
      </div>
      <div class="phrase-box" :class="{ sorting: !!dragKey }" @pointerdown="onPhraseBoxPointerDown">
        <p v-if="!activePhrases.length" class="phrase-empty">{{ phraseEmpty }}</p>
        <template v-else>
          <div class="h-strip" @mouseenter="syncStrips">
            <button v-show="stripEdges.pickLeft" type="button" class="strip-arrow prev" aria-label="向左" @click="nudgeStrip(pickStrip, -1)">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 6l-6 6 6 6" /></svg>
            </button>
            <div ref="pickStrip" class="pick-row" @wheel.prevent="onStripWheel" @scroll="onPickScroll">
            <figure
              v-for="item in activePhrases"
              :key="item.key"
              :data-key="item.key"
              :class="{ selected: selectedKey === item.key, dragging: dragKey === item.key, muted: item.muted }"
              @mouseenter="showPickPreview($event, item.thumb)"
              @mouseleave="hidePickPreview"
            >
              <div class="pick-shot">
                <img v-if="hasThumbnail(item.thumb)" :src="thumbSrc(item.thumb)" :alt="item.label" />
                <span v-else>{{ item.label }}</span>
              </div>
              <figcaption>{{ item.label }}</figcaption>
            </figure>
            </div>
            <button v-show="stripEdges.pickRight" type="button" class="strip-arrow next" aria-label="向右" @click="nudgeStrip(pickStrip, 1)">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 6l6 6-6 6" /></svg>
            </button>
          </div>
          <div
            v-if="drawerMultiStageActive && (drawerKind === 'all' || drawerKind === 'characters')"
            class="drawer-stage-banner"
          >
            <span class="drawer-stage-pill">多角色站位</span>
            <code class="drawer-stage-header">{{ drawerStageSummary.headerLine }}</code>
          </div>
          <p ref="tagLine" class="tag-line" :class="{ 'multi-stage': drawerMultiStageActive }">
            <span
              v-for="(item, index) in activePhrases"
              :key="item.key"
              class="tag-token"
              :class="{ selected: selectedKey === item.key, dragging: dragKey === item.key, muted: item.muted }"
              :data-key="item.key"
              @pointerdown="onPhrasePointerDown($event, item.key)"
            >
              <span class="hash-row">
                <span class="hash" :class="`kind-${item.group}`">{{ phraseDisplayText(item) }}<template v-if="index < activePhrases.length - 1 && !(drawerMultiStageActive && drawerStageSummary.byKey[item.key])">, </template></span>
              </span>
              <small :class="`kind-${item.group}`">
                <template v-if="drawerKind === 'all'">{{ item.kindLabel }} · </template>
                <template v-if="drawerMultiStageActive && drawerStageSummary.badgeByKey[item.key]">站位 {{ drawerStageSummary.badgeByKey[item.key] }} · </template>
                {{ phraseCountLabel(item.count) }}
              </small>
            </span>
            <i v-if="dragCaret" class="drag-caret" :style="{ left: `${dragCaret.x}px`, top: `${dragCaret.y}px`, height: `${dragCaret.h}px` }" />
          </p>
          <Transition name="tune">
            <div v-if="selectedPhrase" class="tune" @pointerdown.stop>
              <i class="tune-arrow" :style="{ left: `${tuneAnchor}px` }" />
              <div class="tune-body">
              <div class="tune-main">
                <div class="tune-name">
                  <strong>{{ selectedPhrase.label }}</strong>
                  <span v-if="selectedPhrase.detail && selectedPhrase.detail !== selectedPhrase.label">{{ selectedPhrase.detail }}</span>
                </div>
                <div class="tune-step">
                  <button type="button" aria-label="降低權重" @click="nudgePhrase(selectedPhrase.key, -1)">−</button>
                  <b>{{ formatWeight(selectedPhrase.weight) }}</b>
                  <button type="button" aria-label="提高權重" @click="nudgePhrase(selectedPhrase.key, 1)">+</button>
                </div>
                <button type="button" class="tune-clear" @click="clearPhraseWeight(selectedPhrase.key)">清除權重</button>
              </div>
              <div
                v-if="drawerMultiStageActive && selectedPhrase.group === 'characters' && !selectedPhrase.muted && selectedPhrase.key !== 'bundle:multi-character-stage'"
                class="tune-stage"
              >
                <div class="tune-stage-row">
                  <span>水平</span>
                  <div class="tune-stage-pills">
                    <button
                      v-for="opt in ([['left', '左'], ['center', '中'], ['right', '右']] as const)"
                      :key="opt[0]"
                      type="button"
                      :class="{ on: drawerCharPosition(selectedPhrase.key, Math.max(0, drawerCharacterItems.findIndex((i) => i.key === selectedPhrase?.key)), drawerCharacterItems.length).horizontal === opt[0] }"
                      @click="setDrawerCharPosition(selectedPhrase.key, { horizontal: opt[0] })"
                    >{{ opt[1] }}</button>
                  </div>
                </div>
                <div class="tune-stage-row">
                  <span>景深</span>
                  <div class="tune-stage-pills">
                    <button
                      v-for="opt in ([['foreground', '前'], ['normal', '預設'], ['background', '後']] as const)"
                      :key="opt[0]"
                      type="button"
                      :class="{ on: drawerCharPosition(selectedPhrase.key, Math.max(0, drawerCharacterItems.findIndex((i) => i.key === selectedPhrase?.key)), drawerCharacterItems.length).depth === opt[0] }"
                      @click="setDrawerCharPosition(selectedPhrase.key, { depth: opt[0] })"
                    >{{ opt[1] }}</button>
                  </div>
                </div>
              </div>
              <div class="tune-tags">
                <div class="tune-tags-head">
                  <span>編輯單一 Tag（{{ selectedPhrase.tokens.length }} 項）</span>
                  <small>點字修改 · 點 × 刪減</small>
                </div>
                <div class="tune-tag-chips">
                  <span
                    v-for="(subTag, subIdx) in selectedPhrase.tokens"
                    :key="`${selectedPhrase.key}-tag-${subIdx}`"
                    class="tune-tag-chip"
                    :class="{ editing: editingTagIndex === subIdx }"
                  >
                    <input
                      v-if="editingTagIndex === subIdx"
                      v-model="editingTagDraft"
                      class="tune-tag-edit-input"
                      type="text"
                      autofocus
                      @keydown.enter.prevent="commitEditSingleTag(selectedPhrase, subIdx)"
                      @keydown.escape.prevent="cancelEditSingleTag"
                      @blur="commitEditSingleTag(selectedPhrase, subIdx)"
                    >
                    <template v-else>
                      <button
                        type="button"
                        class="tune-tag-text"
                        title="點擊編輯此 Tag"
                        @click="startEditSingleTag(subIdx, subTag)"
                      >
                        {{ subTag.replaceAll('_', ' ') }}
                      </button>
                      <button
                        type="button"
                        class="tune-tag-del"
                        aria-label="刪除此 Tag"
                        @click="removeSingleTagFromPhrase(selectedPhrase, subIdx)"
                      >
                        ×
                      </button>
                    </template>
                  </span>
                </div>
              </div>
              <div class="tune-actions">
                <button type="button" :class="{ on: selectedPhrase.muted }" :aria-pressed="selectedPhrase.muted" @click="setPhraseMuted(selectedPhrase.key, !selectedPhrase.muted)">禁用</button>
                <button type="button" @click="removeDrawerItem(selectedPhrase.key)">刪除</button>
              </div>
              </div>
            </div>
          </Transition>
        </template>
      </div>
      <section class="materials">
        <div class="materials-head">
          <strong>素材</strong>
          <button type="button" :class="{ on: materialTab === 'recent' }" @click="materialTab = 'recent'">
            最近複製 <em>{{ addedMaterials.length }}</em>
          </button>
          <button type="button" :class="{ on: materialTab === 'saved' }" @click="openSavedModal">
            收藏 <em>{{ savedModalData.items.length }}</em>
          </button>
          <button
            v-if="canClearRecent"
            class="materials-clear"
            type="button"
            @click="askClearRecent"
          >清除</button>
          <button
            v-else-if="materialTab === 'saved'"
            class="materials-clear"
            type="button"
            @click="openSavedModal"
          >開啟收藏庫</button>
        </div>
        <p v-if="!materialChips.length" class="materials-empty">
          {{ materialTab === 'recent' ? '還沒有複製過的提示詞。' : '還沒有收藏。' }}
        </p>
        <div v-else class="material-grid">
          <div v-for="item in materialChips" :key="item.id" class="material-chip" :class="{ joined: item.joined }">
            <button type="button" class="material-main" @click="item.id.startsWith('fav-cat:') ? onSavedModalSelect(savedModalData.items.find((s) => s.id === item.id)!, $event) : useMaterial(item.id, $event)">
              <img v-if="hasThumbnail(item.thumb)" :src="thumbSrc(item.thumb)" alt="" />
              <span v-else class="material-fallback"></span>
              {{ item.name }}
            </button>
            <button type="button" class="material-remove" aria-label="移除" @click="item.id.startsWith('fav-cat:') ? onSavedModalRemoveFavorite(savedModalData.items.find((s) => s.id === item.id)!) : removeMaterial(item.id)">×</button>
          </div>
        </div>
      </section>
      <div class="syntax-switch" role="radiogroup" aria-label="模型語法格式">
        <span class="syntax-thumb" :style="{ transform: `translateX(${syntaxIndex * 100}%)` }" />
        <button
          v-for="mode in SYNTAX_MODES"
          :key="mode.id"
          type="button"
          role="radio"
          :class="{ on: syntaxMode === mode.id }"
          :aria-checked="syntaxMode === mode.id"
          @click="syntaxMode = mode.id"
        >{{ mode.label }}</button>
      </div>
      <div v-if="isAdmin" class="drawer-pixai-actions">
        <div class="studio-target-switch" role="tablist" aria-label="選擇生圖工具">
          <button
            type="button"
            role="tab"
            :class="{ on: studioTarget === 'pixai' }"
            :aria-selected="studioTarget === 'pixai'"
            @click="selectStudioTarget('pixai')"
          >
            PixAI
          </button>
          <button
            type="button"
            role="tab"
            :class="{ on: studioTarget === 'comfyui' }"
            :aria-selected="studioTarget === 'comfyui'"
            @click="selectStudioTarget('comfyui')"
          >
            ComfyUI
          </button>
        </div>

        <button
          class="pixai-studio-btn"
          type="button"
          :disabled="!promptText"
          @click="sendPromptToStudio"
        >
          <span class="pixai-studio-btn-label">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <rect x="3" y="4" width="18" height="14" rx="2.5" />
              <path d="M8 20h8M12 18v2" />
            </svg>
            <span>{{ studioTarget === 'comfyui' ? '帶入 ComfyUI 工作台' : '帶入 PixAI 工作台' }}</span>
          </span>
          <span class="pixai-studio-arrow" aria-hidden="true">→</span>
        </button>

        <div v-if="pendingStudioJump" class="studio-jump-bar" role="status">
          <span>✓ 已帶入 {{ pendingStudioJump === 'comfyui' ? 'ComfyUI' : 'PixAI' }} 提示詞籃，要跳轉過去嗎？</span>
          <div class="studio-jump-actions">
            <button type="button" class="jump-confirm" @click="confirmStudioJump">立即跳轉 →</button>
            <button type="button" class="jump-stay" @click="dismissStudioJump">留在此頁</button>
          </div>
        </div>
      </div>
      <footer class="copy-foot">
        <button
          class="copy-icon"
          :class="{ done: promptCopied }"
          type="button"
          :aria-label="promptCopied ? '已複製提示詞' : '複製完整 Prompt'"
          @click="copyPrompt"
        >
          <svg v-if="!promptCopied" viewBox="0 0 24 24" aria-hidden="true">
            <rect x="8" y="8" width="12" height="12" rx="2" />
            <path d="M4 16V6a2 2 0 0 1 2-2h10" />
          </svg>
          <svg v-else viewBox="0 0 24 24" aria-hidden="true">
            <path d="M5 12l5 5L20 7" />
          </svg>
        </button>
      </footer>
      </div>
    </aside>
    <Teleport to="body">
      <Transition name="copy-slip">
        <article
          v-if="copySlip"
          class="copy-slip"
          :class="{ expanded: copySlip.expanded, bad: !copySlip.ok }"
          role="status"
          @click="toggleCopySlip"
          @mouseenter="pauseCopySlip"
          @mouseleave="resumeCopySlip"
        >
          <i :key="copySlipStamp" class="copy-seal" aria-hidden="true">
            <svg v-if="copySlip.ok" viewBox="0 0 24 24"><path d="M5 12l5 5L20 7" /></svg>
            <svg v-else viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </i>
          <div class="copy-slip-copy">
            <p class="copy-slip-title">
              <strong>{{ copySlip.ok ? '已複製提示詞' : '複製失敗，請再試一次' }}</strong>
              <em v-if="copySlip.ok">{{ copySlip.count }} 字元</em>
            </p>
            <p v-if="copySlip.ok" class="copy-slip-preview">{{ copySlip.text }}</p>
          </div>
          <button v-if="copySlip.ok" type="button" class="copy-slip-view" @click.stop="viewSavedCopies">查看</button>
        </article>
      </Transition>
    </Teleport>
    <Teleport to="body">
      <div
        v-if="dragPhrase"
        class="drag-ghost"
        :style="{ left: `${dragPoint.x}px`, top: `${dragPoint.y}px` }"
      >#{{ dragPhrase.label }}</div>
    </Teleport>
    <Teleport to="body">
      <div
        v-if="pickPreview"
        class="pick-preview"
        :style="{ top: `${pickPreview.top}px`, right: `${pickPreview.right}px` }"
      >
        <img :src="pickPreview.src" alt="" />
      </div>
    </Teleport>

    <div v-if="previewCharacter || previewArtist || previewLens" class="sheet preview-sheet" @click.self="previewCharacter = null; previewArtist = null; previewLens = null">
      <figure v-if="previewCharacter" class="preview" role="dialog" aria-modal="true" :aria-label="previewCharacter.name">
        <img
          v-if="characterDisplaySrc(previewCharacter)"
          :src="characterDisplaySrc(previewCharacter)"
          :alt="previewCharacter.name"
        />
        <div v-else class="preview-placeholder">
          <LibraryThumb src="" :alt="previewCharacter.name" :subtitle="previewCharacter.name" />
        </div>
        <figcaption>
          <strong>{{ previewCharacter.name }}</strong>
          <span>{{ previewCharacter.seriesName || previewCharacter.tag }}</span>
        </figcaption>
        <div class="preview-actions">
          <button type="button" @click="copyCharacterText(previewCharacter, 'trigger', $event)">
            {{ characterButtonLabel(previewCharacter.tag, 'trigger', '複製 Trigger') }}
          </button>
          <button v-if="!characterDisplaySrc(previewCharacter)" type="button" @click="copyCharacterText(previewCharacter, 'all', $event)">
            {{ characterButtonLabel(previewCharacter.tag, 'all', '複製 Trigger + tags') }}
          </button>
          <button type="button" @click="chooseCharacter(previewCharacter, $event)">
            {{ characterButtonLabel(previewCharacter.tag, 'prompt', '加入 Prompt') }}
          </button>
        </div>
      </figure>
      <figure v-else-if="previewArtist" class="preview preview-artist" role="dialog" aria-modal="true" :aria-label="previewArtist.name">
        <div class="preview-compare">
          <div class="preview-side">
            <img src="/origin_model.png?v=2" alt="原始圖像" />
            <span class="preview-side-label">原始圖像</span>
          </div>
          <div class="preview-side">
            <img
              v-if="artistDisplaySrc(previewArtist)"
              :src="artistDisplaySrc(previewArtist)"
              :alt="previewArtist.name"
              @error="markArtistAltFailed(previewArtist.tag)"
            />
            <div v-else class="preview-placeholder">
              <LibraryThumb src="" :alt="previewArtist.name" :subtitle="previewArtist.name" />
            </div>
            <span class="preview-side-label">畫師</span>
          </div>
        </div>
        <figcaption>
          <strong>{{ previewArtist.name }}</strong>
          <span>{{ artistPromptText(previewArtist) }}</span>
        </figcaption>
        <div class="preview-actions">
          <button type="button" @click="copyArtistPrompt(previewArtist)">
            {{ copiedKey === `${previewArtist.tag}:artist` ? '已複製' : copiedKey === `${previewArtist.tag}:artist-fail` ? '複製失敗' : (hasThumbnail(previewArtist.thumbnailUrl) ? '複製 Prompt' : '複製 Trigger') }}
          </button>
          <button type="button" @click="toggleArtist(previewArtist, $event)">
            {{ artistSelected(previewArtist.tag) ? '✓ 已加入' : '加入 Prompt' }}
          </button>
        </div>
      </figure>
      <figure v-else-if="previewLens" class="preview" role="dialog" aria-modal="true" :aria-label="lensPromptText(previewLens)">
        <img v-if="hasThumbnail(previewLens.previewUrl)" :src="thumbSrc(previewLens.previewUrl)" :alt="lensPromptText(previewLens)" />
        <div v-else class="preview-placeholder">
          <LibraryThumb src="" :alt="lensPromptText(previewLens)" :subtitle="previewLens.labelZh || lensPromptText(previewLens)" />
        </div>
        <figcaption>
          <strong>{{ lensPromptText(previewLens) }}</strong>
          <span>{{ previewLens.labelZh }}</span>
        </figcaption>
        <div class="preview-actions">
          <button v-if="section === 'style'" type="button" @click="copyStylePrompt(previewLens)">
            {{ copiedKey === `${previewLens.group}:${previewLens.tagEn}:style` ? '已複製' : copiedKey === `${previewLens.group}:${previewLens.tagEn}:style-fail` ? '複製失敗' : (hasThumbnail(previewLens.previewUrl) ? '複製 Prompt' : '複製 Trigger') }}
          </button>
          <button v-else type="button" @click="copyLensPrompt(previewLens)">
            {{ copiedKey === `${previewLens.group}:${previewLens.tagEn}:lens` ? '已複製' : copiedKey === `${previewLens.group}:${previewLens.tagEn}:lens-fail` ? '複製失敗' : (hasThumbnail(previewLens.previewUrl) ? '複製 Prompt' : '複製 Trigger') }}
          </button>
          <button v-if="section === 'style'" type="button" @click="toggleStyle(previewLens, $event)">
            {{ styleSelected(previewLens) ? '✓ 已加入' : '加入 Prompt' }}
          </button>
          <button v-else type="button" @click="toggleLens(previewLens, $event)">
            {{ lensSelected(previewLens) ? '✓ 已加入' : '加入 Prompt' }}
          </button>
        </div>
      </figure>
    </div>

    <div v-if="section === 'artists' && compareArtists.length > 0 && !compareOpen" class="compare-fab">
      <button type="button" class="compare-fab-main" @click="openCompareModal">
        比較畫師 ({{ compareArtists.length }}/{{ COMPARE_ARTISTS_MAX }})
      </button>
      <button type="button" class="compare-fab-clear" aria-label="清空比較" @click="clearCompareArtists">
        ×
      </button>
    </div>

    <div v-if="section === 'characters' && stagedCharacters.length > 0 && !stageOpen" class="compare-fab">
      <button type="button" class="compare-fab-main" @click="openStageModal">
        多角色站位 ({{ stagedCharacters.length }}/{{ STAGE_CHARACTERS_MAX }})
      </button>
      <button type="button" class="compare-fab-clear" aria-label="清空多角色站位" @click="clearStageCharacters">
        ×
      </button>
    </div>

    <SavedMaterialsModal
      v-if="savedModalOpen"
      :items="savedModalData.items"
      :tabs="savedModalData.tabs"
      :folders="savedModalData.folders"
      :picked="savedPickedSummary"
      :loading="savedLoading"
      @close="savedModalOpen = false"
      @select="onSavedModalSelect"
      @remove-favorite="onSavedModalRemoveFavorite"
      @remove-picked="removeDrawerItem"
    />

    <MultiCharacterStageModal
      v-if="stageOpen && stagedCharacters.length > 0"
      :slots="stagedCharacters"
      :get-thumb-src="characterDisplaySrc"
      @close="stageOpen = false"
      @clear="clearStageCharacters"
      @remove="removeStageCharacter"
      @update-position="updateStagePosition"
      @swap="swapStageCharacters"
      @apply-to-basket="applyStagePromptToBasket"
    />

    <ArtistCompareModal
      v-if="compareOpen && compareArtists.length > 0"
      :artists="compareArtists"
      :get-primary-src="artistDisplaySrc"
      :get-secondary-src="(artist) => thumbSrc(artist.thumbnailUrl)"
      :is-selected="artistSelected"
      :is-favorite="(tag) => markOf(tag).favorite"
      :copied-key="copiedKey"
      @close="compareOpen = false"
      @clear="clearCompareArtists"
      @remove="removeCompareArtist"
      @copy="copyArtistPrompt"
      @toggle="toggleArtist"
      @favorite="onFavorite"
      @add-all="addAllCompareArtists"
      @image-error="markArtistAltFailed"
    />

    <div v-if="lensConsentOpen" class="sheet" @click.self="lensConsentOpen = false">
      <div class="dialog lens-guard" role="dialog" aria-modal="true" aria-labelledby="lens-guard-title">
        <h2 id="lens-guard-title">顯示限制級內容</h2>
        <p>這些鏡頭詞在表上標成限制級。保護模式會把它們整筆藏起來，同意之後才會出現在圖庫裡。</p>
        <div class="row">
          <button type="button" @click="lensConsentOpen = false">保持保護</button>
          <button class="copy" type="button" @click="agreeLensReveal">同意顯示</button>
        </div>
      </div>
    </div>

    <div v-if="styleConsentOpen" class="sheet" @click.self="styleConsentOpen = false">
      <div class="dialog lens-guard" role="dialog" aria-modal="true" aria-labelledby="style-guard-title">
        <h2 id="style-guard-title">顯示限制級內容</h2>
        <p>這些畫面風格詞在表上標成限制級。保護模式會把它們整筆藏起來，同意之後才會出現在圖庫裡。</p>
        <div class="row">
          <button type="button" @click="styleConsentOpen = false">保持保護</button>
          <button class="copy" type="button" @click="agreeStyleReveal">同意顯示</button>
        </div>
      </div>
    </div>

    <div v-if="recentClearOpen" class="sheet" @click.self="recentClearOpen = false">
      <div class="dialog recent-clear" role="dialog" aria-modal="true" aria-labelledby="recent-clear-title">
        <h2 id="recent-clear-title">清除最近複製</h2>
        <p>這會清除「最近複製」中的所有 tag（包含目前已加入 Prompt 的項目）。</p>
        <div class="row">
          <button type="button" @click="recentClearOpen = false">取消</button>
          <button class="copy" type="button" @click="clearRecentCopies">清除</button>
        </div>
      </div>
    </div>

    <div v-if="settingsOpen" class="sheet" @click.self="settingsOpen = false">
      <form class="dialog" @submit.prevent="saveStep">
        <h2>設定</h2>
        <label>權重每按一次加減
          <input v-model.number="weightStep" type="number" min="0.01" max="0.5" step="0.01" />
        </label>
        <div class="row">
          <button type="button" @click="settingsOpen = false">取消</button>
          <button class="copy" type="submit">儲存</button>
        </div>
      </form>
    </div>
  </div>
</template>

<style scoped>
.bench {
  display: flex;
  flex-direction: row;
  height: 100svh;
  min-height: 100svh;
  overflow: hidden;
  background: var(--paper-cream);
  color: var(--ink-dark);
  font-family: 'Cormorant Garamond', 'Noto Serif TC', serif;
}

.bench-main {
  display: flex;
  min-width: 0;
  min-height: 0;
  flex: 1 1 auto;
  flex-direction: column;
  height: 100svh;
}

.mast {
  flex: none;
  padding: 8px 20px 0;
  background: transparent;
}

.nav-row {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.nav-top {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 44px;
}

.nav-tools {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-left: auto;
  flex: none;
}

.category-chips {
  padding-top: 8px;
  border-top: 1px solid rgba(30, 36, 32, 0.08);
}

.drawer-tools {
  display: flex;
  align-items: center;
  gap: 8px;
}

.workspace {
  display: grid;
  min-height: 0;
  flex: 1;
  grid-template-columns: 280px minmax(0, 1fr);
  gap: 20px;
  padding: 12px 20px 0;
  transition: grid-template-columns 280ms cubic-bezier(0.22, 1, 0.36, 1), gap 280ms cubic-bezier(0.22, 1, 0.36, 1);
}

.workspace.rail-closed {
  grid-template-columns: 0px minmax(0, 1fr);
  gap: 0;
}

.workspace.solo {
  grid-template-columns: minmax(0, 1fr);
  gap: 0;
}

.rail {
  display: flex;
  min-width: 0;
  min-height: 0;
  flex-direction: column;
  align-items: stretch;
  overflow: hidden;
}

.rail-filters {
  width: 280px;
  min-width: 280px;
  height: 100%;
  overflow: auto;
}

.mark,
.rail button,
.rail-foot button {
  display: grid;
  width: 52px;
  min-height: 52px;
  place-items: center;
  border: 0;
  border-radius: 16px;
  background: transparent;
  color: var(--ink-dark);
  font-size: 12px;
  text-decoration: none;
}

.mark {
  flex: none;
  width: 40px;
  min-height: 40px;
  background: transparent;
}

.mark img {
  display: block;
  width: 40px;
  height: 40px;
  object-fit: contain;
}

.rail nav {
  display: grid;
  width: 280px;
  min-width: 280px;
  height: 100%;
  gap: 6px;
  overflow: auto;
}

.rail nav button {
  display: flex;
  width: 100%;
  min-height: 40px;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 8px 10px;
  border-radius: 999px;
  background: var(--paper-aged);
  font-size: 13px;
  line-height: 1.3;
}

.chip-dot {
  display: block;
  width: 8px;
  height: 8px;
  flex: none;
  border-radius: 999px;
}

.rail nav button.on {
  background: var(--sunlight-gold);
  color: var(--ink-dark);
}

.rail .facet-head {
  display: flex;
  width: 100%;
  min-height: 40px;
}

.rail-filters {
  display: flex;
  width: 100%;
  min-height: 0;
  flex: 1;
  flex-direction: column;
  gap: 10px;
  overflow: auto;
  padding: 0 0 12px;
  font-family: 'Cormorant Garamond', 'Noto Serif TC', serif;
  font-size: 16px;
  font-weight: 600;
}

.rail-filters button,
.rail-filters select,
.rail-filters input,
.rail-filters .facet-head,
.rail-filters .facet-option,
.rail-filters .facet-count {
  font-family: inherit;
  font-size: 16px;
  font-weight: 600;
}

.facet {
  border: 1px solid rgba(30, 36, 32, 0.16);
  border-radius: 12px;
  background: #fffdf8;
}

.facet-head {
  display: flex;
  width: 100%;
  min-height: 40px;
  align-items: center;
  justify-content: space-between;
  border: 0;
  border-radius: 12px;
  background: transparent;
  padding: 8px 10px;
  color: var(--ink-dark);
  cursor: pointer;
}

.facet-meta {
  display: flex;
  align-items: center;
  gap: 8px;
}

.facet-badge {
  min-width: 22px;
  border-radius: 999px;
  background: var(--sunlight-gold);
  padding: 1px 6px;
  color: var(--ink-dark);
  font-size: 13px;
  text-align: center;
}

.facet-body {
  display: grid;
  gap: 8px;
  padding: 0 8px 8px;
}

.facet-search {
  width: 100%;
  height: 34px;
  border: 1px solid rgba(30, 36, 32, 0.16);
  border-radius: 8px;
  background: #fffdf8;
  padding: 0 10px;
  color: var(--ink-dark);
  font-size: 15px;
}

.facet-list {
  display: grid;
  max-height: 280px;
  gap: 2px;
  overflow: auto;
}

.facet-option {
  display: grid;
  grid-template-columns: 18px minmax(0, 1fr) auto;
  align-items: center;
  gap: 8px;
  border: 1px solid transparent;
  border-radius: 8px;
  padding: 6px;
  color: var(--ink-dark);
}

.rail-filters button.facet-option {
  display: grid;
  width: 100%;
  min-height: 0;
  grid-template-columns: 18px max-content max-content;
  justify-content: start;
  align-items: center;
  justify-items: start;
  border-radius: 8px;
  background: transparent;
  text-align: left;
}

.rail-filters button.facet-option .facet-name,
.rail-filters button.facet-option .facet-count {
  width: max-content;
  min-width: max-content;
  overflow: visible;
  font-variant-numeric: lining-nums;
}

.rail-filters button.facet-option.filter-option {
  min-height: 36px;
  grid-template-columns: 18px minmax(0, 1fr) auto;
  justify-content: stretch;
  justify-items: stretch;
  padding: 6px 10px;
  border: 1px solid transparent;
  background: transparent;
}

.rail-filters button.facet-option.filter-option .facet-name {
  width: auto;
  min-width: 0;
}

.rail-filters button.facet-option.filter-option .facet-count {
  width: auto;
  justify-self: end;
}

.rail-filters button.facet-option:hover {
  border-color: rgba(229, 185, 107, 0.9);
  background: rgba(229, 185, 107, 0.28);
  box-shadow: inset 3px 0 0 var(--sunlight-gold);
}

.rail-filters button.facet-option.on {
  border-color: var(--sunlight-gold);
  background: var(--sunlight-gold);
  box-shadow: none;
}

.rail-filters button.facet-option.on:hover {
  border-color: #c9963d;
  background: #efc98a;
}

.facet-option .facet-name:only-child {
  grid-column: 1 / -1;
}

.facet-head,
.facet-option {
  cursor: pointer;
  transition: background 160ms ease, border-color 160ms ease, box-shadow 160ms ease;
}

.facet-head:hover {
  background: rgba(229, 185, 107, 0.22);
}

.facet-option:hover {
  border-color: rgba(229, 185, 107, 0.9);
  background: rgba(229, 185, 107, 0.28);
  box-shadow: inset 3px 0 0 var(--sunlight-gold);
}

.facet-option.on {
  border-color: var(--sunlight-gold);
  background: var(--sunlight-gold);
  color: var(--ink-dark);
}

.facet-option.on:hover {
  border-color: #c9963d;
  background: #efc98a;
}

.facet-option input {
  width: 16px;
  height: 16px;
  accent-color: var(--ink-dark);
}

.facet-option.on input {
  accent-color: var(--ink-dark);
}

.facet-name {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.facet-count {
  font-variant-numeric: tabular-nums;
}

.active-filters {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  margin: 0 20px 4px;
  padding: 4px 0;
  color: var(--ink-dark);
  font-family: 'Cormorant Garamond', 'Noto Serif TC', serif;
  font-size: 18px;
  font-weight: 600;
}

.active-filters .page-tools,
.active-filters .page-tools button,
.active-filters strong {
  font-family: inherit;
  font-size: inherit;
  font-weight: inherit;
}

.active-filters strong {
  flex: none;
  margin-left: auto;
}

.sort-options {
  margin-left: auto;
}

.active-filters:has(.sort-options) strong {
  margin-left: 16px;
}

.active-filters .page-tools button {
  min-height: 30px;
}

.active-chips {
  display: flex;
  min-width: 0;
  flex: 1;
  flex-wrap: wrap;
  gap: 6px;
}

.active-chips button,
.clear-all {
  border: 1px solid rgba(30, 36, 32, 0.16);
  border-radius: 999px;
  background: #fffdf8;
  padding: 4px 10px;
  color: var(--ink-dark);
  font-size: 15px;
  cursor: pointer;
}

.clear-all {
  flex: none;
  background: var(--sunlight-gold);
  color: var(--ink-dark);
}

.rail-foot {
  display: grid;
  gap: 4px;
  margin-top: auto;
}

.stage {
  display: flex;
  min-width: 0;
  min-height: 0;
  flex-direction: column;
}

.search {
  position: relative;
  display: flex;
  width: 100%;
  height: 48px;
  align-items: center;
  margin-top: 12px;
  padding: 0 8px 0 4px;
  border: 1px solid rgba(229, 185, 107, 0.85);
  border-radius: 999px;
  background: #fffdf8;
}

.search input {
  width: 100%;
  border: 0;
  background: transparent;
  color: var(--ink-dark);
  font: inherit;
  outline: none;
}

.search > button,
.account .guest,
.account .avatar {
  display: grid;
  width: 40px;
  height: 40px;
  place-items: center;
  border: 0;
  border-radius: 999px;
  background: transparent;
  cursor: pointer;
}

.search svg {
  width: 20px;
  height: 20px;
  fill: none;
  stroke: var(--ink-dark);
  stroke-width: 1.8;
  stroke-linecap: round;
}

.search .rail-toggle:hover,
.search .rail-toggle[aria-expanded="false"] {
  background: rgba(229, 185, 107, 0.45);
}

.search .rail-toggle:focus-visible {
  outline: 2px solid var(--sunlight-gold);
  outline-offset: 2px;
}

.filter,
.menu,
.pop {
  position: absolute;
  z-index: 6;
  padding: 10px;
  border: 1px solid rgba(30, 36, 32, 0.12);
  border-radius: 16px;
  background: #fffdf8;
  box-shadow: 0 12px 30px rgba(0, 0, 0, 0.08);
}

.filter {
  top: 54px;
  right: 0;
  display: grid;
  width: 220px;
  gap: 2px;
  padding: 8px;
}

.filter p {
  margin: 0;
  padding: 4px 10px 6px;
  color: var(--ink-dark);
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 0.04em;
}

.filter button {
  display: flex;
  width: 100%;
  min-height: 36px;
  align-items: center;
  justify-content: flex-start;
  border: 1px solid transparent;
  border-radius: 8px;
  background: transparent;
  padding: 6px 10px;
  color: var(--ink-dark);
  font-size: 15px;
  font-weight: 600;
  text-align: left;
  cursor: pointer;
  transition: background 160ms ease, border-color 160ms ease;
}

.filter button:hover {
  border-color: rgba(229, 185, 107, 0.9);
  background: rgba(229, 185, 107, 0.28);
}

.filter button.on {
  border-color: var(--sunlight-gold);
  background: var(--sunlight-gold);
}

.filter button.on:hover {
  border-color: #c9963d;
  background: #efc98a;
}

.menu button,
.pop button,
.preset button,
.dialog button.copy {
  background: var(--sunlight-gold);
  color: var(--ink-dark);
}

.account {
  position: relative;
}

.account .guest {
  width: auto;
  min-width: 40px;
  padding: 0 12px;
  background: var(--sunlight-gold);
  color: var(--ink-dark);
  font-size: 14px;
  white-space: nowrap;
}

.account .avatar {
  overflow: hidden;
  padding: 0;
  border: 2px solid var(--ink-dark);
  background: var(--sunlight-gold);
  color: var(--ink-dark);
  font-size: 18px;
  font-weight: 800;
  line-height: 1;
  box-shadow: 0 0 0 3px rgba(229, 185, 107, 0.55);
}

.account .avatar img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.account .account-profile-link {
  display: block;
  width: 100%;
  padding: 8px 10px;
  color: var(--ink-dark);
  font: inherit;
  font-size: 14px;
  font-weight: 600;
  line-height: 1.6;
  text-decoration: none;
  text-align: left;
  border-radius: 12px;
}

.account .account-profile-link:hover {
  background: rgba(229, 185, 107, 0.28);
}

.account .avatar:hover,
.account .avatar:focus-visible {
  background: #efc98a;
  color: #111;
}

.account .menu {
  top: 52px;
  right: 0;
  width: max-content;
  min-width: 168px;
  max-width: 260px;
  padding: 8px;
  border: 1px solid rgba(30, 36, 32, 0.08);
  border-radius: 18px;
  background: #fffdf8;
  box-shadow: 0 16px 40px rgba(30, 36, 32, 0.08);
}

.account-mail {
  margin: 0 0 6px;
  padding: 8px 10px 10px;
  border-bottom: 1px solid rgba(30, 36, 32, 0.12);
  overflow: hidden;
  color: var(--ink-dark);
  font-size: 16px;
  font-weight: 700;
  letter-spacing: 0.02em;
  line-height: 1.35;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.account .menu button {
  display: block;
  width: 100%;
  padding: 8px 10px;
  border: 0;
  border-radius: 12px;
  background: transparent;
  color: var(--ink-dark);
  font: inherit;
  font-size: 14px;
  font-weight: 600;
  text-align: left;
  cursor: pointer;
}

.account .menu button:hover,
.account .menu button:focus-visible {
  background: rgba(229, 185, 107, 0.28);
}

.account .menu button:focus-visible {
  outline: 2px solid var(--sunlight-gold);
  outline-offset: 1px;
}

.to-analyze {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 1px solid rgba(30, 36, 32, 0.22);
  border-radius: 999px;
  background: #fffdf8;
  padding: 8px 16px;
  color: var(--ink-dark);
  font: inherit;
  font-size: 15px;
  font-weight: 700;
  line-height: 1.25;
  text-decoration: none;
  cursor: pointer;
  transition: background-color 160ms ease, color 160ms ease, border-color 160ms ease;
}

.to-analyze:hover,
.to-analyze:focus-visible,
.to-analyze.on {
  border-color: #111827;
  background: #111827;
  color: #fffdf8;
  outline: none;
}

.mode-switch {
  display: flex;
  gap: 0;
  border: 1px solid rgba(30, 36, 32, 0.16);
  border-radius: 999px;
  background: #fffdf8;
  padding: 3px;
}

.mode-switch button {
  border: 0;
  border-radius: 999px;
  background: transparent;
  padding: 6px 14px;
  color: var(--ink-dark);
  font: inherit;
  font-size: 15px;
  font-weight: 700;
  cursor: pointer;
}

.mode-switch button.on {
  background: #111827;
  color: #fffdf8;
}

.nav-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.chips {
  display: flex;
  min-width: 0;
  flex-wrap: nowrap;
  gap: 8px;
  overflow-x: auto;
  overflow-y: hidden;
  overscroll-behavior-x: contain;
  scrollbar-width: none;
  touch-action: pan-x;
}

.chips::-webkit-scrollbar { display: none; }
.chips button { white-space: nowrap; }

.catalog-chip {
  font-size: 15px;
  padding: 6px 12px;
}

.chips button {
  flex: none;
  border: 0;
  border-radius: 999px;
  background: var(--paper-aged);
  padding: 8px 14px;
  font-size: 16px;
  font-weight: 600;
  cursor: pointer;
}

.chips button.on {
  background: var(--sunlight-gold);
  color: var(--ink-dark);
}

.banner {
  margin: 0 28px 8px;
  color: #9a3412;
}

.banner.ok {
  color: #166534;
}

.board {
  min-height: 0;
  flex: 1;
  overflow: auto;
  padding: 4px 20px 80px;
}

.board.cataloging {
  display: flex;
  flex-direction: column;
  overflow: hidden;
  padding-right: 8px;
}

.board.drawing {
  overflow: auto;
  padding-right: 8px;
  padding-bottom: 24px;
}

.draw-host {
  min-height: 0;
}

.board.drawing .draw-host {
  height: auto;
  overflow: visible;
}

.catalog-host {
  min-height: 0;
  flex: 1;
  height: 100%;
  overflow: hidden;
}

.masonry {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(186px, 1fr));
  gap: 28px 20px;
  align-items: stretch;
}

.card {
  position: relative;
  display: flex;
  flex-direction: column;
  min-width: 0;
  height: 100%;
}

.card.picked .frame {
  outline: 2px solid var(--sunlight-gold);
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

.frame img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: top center;
  opacity: 0;
  transition: opacity 200ms ease-out;
}

.frame img.is-loaded {
  opacity: 1;
}

.placeholder {
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  gap: 6px;
  box-sizing: border-box;
  height: 100%;
  padding: 16px;
  background: var(--paper-aged);
  color: var(--ink-dark);
}

.placeholder strong,
.placeholder span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.placeholder span {
  color: #57534e;
  font-size: 15px;
}

.masonry.characters .card:hover .thumb-fallback,
.masonry.characters .card:focus-within .thumb-fallback {
  opacity: 0.18;
  transition: opacity 0.16s ease;
}

.card.no-thumb .card-overlay,
.frame:has(.thumb-fallback) .card-overlay {
  background: linear-gradient(to bottom, rgba(24, 22, 20, 0.72), rgba(24, 22, 20, 0.88));
}

.card.no-thumb .artist-actions,
.frame:has(.thumb-fallback) .artist-actions {
  opacity: 1;
}

.placeholder-actions {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 4px;
  margin-top: 8px;
}

.placeholder-actions button {
  border: 0;
  border-radius: 999px;
  background: var(--sunlight-gold);
  color: var(--ink-dark);
  padding: 6px 8px;
  font-size: 14px;
  cursor: pointer;
}

.masonry.characters {
  gap: 8px 16px;
}

.masonry.artists .frame,
.masonry.characters .frame {
  aspect-ratio: 9 / 16;
}

.card-overlay {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 8px 40px 8px 8px;
  background: linear-gradient(to bottom, rgba(17, 17, 17, 0.22), rgba(17, 17, 17, 0.5));
  color: #fff;
  text-shadow: 0 1px 2px rgba(0, 0, 0, 0.85);
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.16s ease;
  font-family: 'Microsoft JhengHei', '微軟正黑體', sans-serif;
}

.ov-full.edge {
  top: 40px;
  opacity: 0;
}

.ov-full.edge.solo {
  top: 8px;
}

.ov-full.edge.lower {
  top: 72px;
}

.card:hover .ov-full.edge,
.card:focus-within .ov-full.edge {
  opacity: 1;
}

.card.comparing {
  outline: 2px solid #e5b96b;
  outline-offset: 2px;
}

.compare-toggle {
  position: absolute;
  top: 104px;
  right: 8px;
  z-index: 2;
  display: grid;
  width: 26px;
  height: 26px;
  place-items: center;
  border: 1px solid #fff;
  border-radius: 8px;
  background: rgba(17, 17, 17, 0.35);
  color: #fff;
  font-size: 12px;
  font-weight: 700;
  padding: 0;
  cursor: pointer;
  opacity: 0;
  transition: opacity 0.15s ease, background 0.15s ease, border-color 0.15s ease;
}

.compare-toggle.compact {
  top: 72px;
}

.compare-toggle svg {
  width: 14px;
  height: 14px;
  fill: none;
  stroke: #fff;
  stroke-width: 1.9;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.card:hover .compare-toggle,
.card:focus-within .compare-toggle,
.compare-toggle.on {
  opacity: 1;
}

.compare-toggle:hover {
  background: #fff;
  color: #111;
}

.compare-toggle:hover svg {
  stroke: #111;
}

.compare-toggle.on {
  border-color: #d29f46;
  background: #e5b96b;
  color: #1e2420;
}

.compare-toolbar {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.compare-launch {
  height: 30px;
  padding: 0 12px;
  border: 1px solid #d6c4a8;
  border-radius: 999px;
  background: #fffdf8;
  color: #4b4339;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  transition: background 0.15s ease, border-color 0.15s ease;
}

.compare-launch:hover {
  background: #f4ead9;
}

.compare-launch.ready {
  border-color: #d29f46;
  background: #e5b96b;
  color: #1e2420;
}

.compare-clear {
  width: 26px;
  height: 26px;
  border: 1px solid #d6c4a8;
  border-radius: 999px;
  background: #fffdf8;
  color: #5b5347;
  font-size: 14px;
  cursor: pointer;
}

.compare-fab {
  position: fixed;
  left: 50%;
  bottom: 24px;
  z-index: 26;
  transform: translateX(-50%);
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 5px;
  border: 1px solid #d29f46;
  border-radius: 999px;
  background: #fff8ee;
  box-shadow: 0 12px 32px rgba(24, 24, 20, 0.22);
}

.compare-fab-main {
  height: 34px;
  padding: 0 16px;
  border: 0;
  border-radius: 999px;
  background: #e5b96b;
  color: #1e2420;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
}

.compare-fab-main:hover {
  background: #d9aa56;
}

.compare-fab-clear {
  width: 30px;
  height: 30px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: #5b5347;
  font-size: 16px;
  cursor: pointer;
}

.compare-fab-clear:hover {
  background: #efe5d5;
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
  font-size: 14px;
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
  text-shadow: none;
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

.card:hover .card-overlay,
.card:focus-within .card-overlay {
  opacity: 1;
  pointer-events: auto;
}

.ov-label {
  margin: 0;
  color: #c8c8c8;
  font-size: 11px;
  font-weight: 700;
  line-height: 1.2;
  letter-spacing: 0.04em;
}

.card-overlay > .ov-label:first-of-type,
.ov-trigger {
  padding-right: 30px;
}

.ov-trigger {
  margin: 0 0 2px;
  overflow: hidden;
  color: #fff;
  font-size: 13px;
  line-height: 1.25;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.ov-tags {
  display: flex;
  min-height: 0;
  flex: 1;
  flex-wrap: wrap;
  align-content: start;
  gap: 3px;
  overflow: auto;
  scrollbar-width: none;
}

.ov-tags::-webkit-scrollbar {
  display: none;
}

.ov-tags span {
  border: 1px solid transparent;
  border-radius: 999px;
  background: rgba(17, 17, 17, 0.16);
  padding: 0 6px;
  font-size: 12px;
  font-weight: 650;
  line-height: 16px;
  white-space: nowrap;
  text-shadow: 0 1px 1px rgba(0, 0, 0, 0.9);
}

.ov-tags .identity {
  border-color: #f5c542;
  color: #ffe08a;
}

.ov-tags .trait {
  border-color: #5eead4;
  color: #b6fff6;
}

.ov-tags .outfit {
  border-color: #d8b4fe;
  color: #f0e4ff;
}

.ov-actions {
  display: flex;
  flex: none;
  flex-wrap: wrap;
  align-items: stretch;
  gap: 4px;
  margin-right: -32px;
}

.ov-actions button {
  min-width: 0;
  border: 1px solid rgba(255, 255, 255, 0.9);
  border-radius: 999px;
  background: rgba(17, 17, 17, 0.28);
  padding: 0 8px;
  color: #fff;
  font-size: 12px;
  line-height: 22px;
  white-space: nowrap;
  cursor: pointer;
}

.ov-actions .act-prompt {
  flex: 1.45 1 0;
}

.ov-actions .act-trigger {
  flex: 0.8 1 0;
}

.ov-actions .act-all {
  flex: 1 1 100%;
  font-size: 13px;
  font-weight: 700;
  line-height: 28px;
  background: rgba(17, 17, 17, 0.5);
}

.ov-actions button:hover {
  background: #fff;
  color: #111;
}

.sheet.preview-sheet {
  background: rgba(8, 8, 8, 0.78);
}

.preview {
  position: relative;
  display: grid;
  width: max-content;
  max-width: calc(100vw - 32px);
  justify-items: center;
  gap: 10px;
  margin: 0;
  padding: 0;
  background: transparent;
}

.preview img {
  display: block;
  width: auto;
  max-width: calc(100vw - 32px);
  height: min(72svh, calc(100svh - 132px));
  border-radius: 12px;
}

.preview-compare {
  display: flex;
  align-items: flex-start;
  justify-content: center;
  gap: 14px;
  max-width: calc(100vw - 24px);
}

.preview-side {
  display: grid;
  justify-items: center;
  gap: 6px;
}

.preview-compare img {
  display: block;
  width: auto;
  max-width: 100%;
  height: min(68svh, calc(100svh - 180px), calc((100vw - 56px) / 1.38));
  border-radius: 12px;
}

.preview-side-label {
  color: rgba(255, 255, 255, 0.86);
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 0.04em;
  line-height: 1.2;
}

.preview figcaption {
  display: grid;
  justify-items: center;
  gap: 2px;
  color: #fff;
  text-align: center;
}

.preview figcaption strong {
  font-size: 16px;
  font-weight: 700;
  line-height: 1.2;
}

.preview figcaption span {
  color: #d4d4d4;
  font-size: 13px;
  line-height: 1.2;
}

.preview-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
  width: 100%;
}

.preview-actions button {
  border: 1px solid #fff;
  border-radius: 999px;
  background: transparent;
  padding: 0 14px;
  color: #fff;
  font-size: 13px;
  line-height: 28px;
  white-space: nowrap;
  cursor: pointer;
}

.preview-actions button:hover {
  background: #fff;
  color: #111;
}

.add {
  position: absolute;
  opacity: 0;
  border: 0;
  cursor: pointer;
}

.card:hover .add,
.card.picked .add,
.card:focus-within .add {
  opacity: 1;
}

.add {
  top: 10px;
  right: 10px;
  border-radius: 999px;
  background: var(--sunlight-gold);
  color: var(--ink-dark);
  padding: 7px 12px;
  font-size: 13px;
}

.tier {
  position: absolute;
  top: 10px;
  left: 10px;
  border-radius: 999px;
  background: var(--paper-cream);
  padding: 4px 8px;
  font-size: 12px;
  font-weight: 650;
  pointer-events: none;
}

.pager-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 12px;
}

.board :deep(.pager.ink p) {
  font-size: 16px;
}

.board :deep(.pager.ink .button) {
  font-size: 15px;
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

.meta {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 2px 0;
}

.meta strong,
.preset strong {
  display: block;
  font-size: 16px;
  font-weight: 650;
}

.meta span,
.preset span,
.muted {
  color: var(--ink-muted);
  font-size: 15px;
}

.cast-meta {
  padding: 2px 1px 0;
}

.cast-meta > div {
  min-width: 0;
  width: 100%;
}

.cast-meta strong,
.cast-meta span {
  overflow: hidden;
  line-height: 1.35;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.cast-meta strong {
  font-size: 16px;
}

.cast-meta span {
  font-size: 15px;
}

.love {
  border: 0;
  background: transparent;
  color: var(--ink-dark);
  font-size: 20px;
  line-height: 1;
  cursor: pointer;
}

.love.in-frame,
.ov-full.edge {
  z-index: 2;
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

.folder.solo {
  top: 8px;
}

.folder svg {
  width: 16px;
  height: 16px;
  transform: translateX(1px);
}

.pop-backdrop,
.modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 20;
}

.modal-backdrop {
  display: grid;
  place-items: center;
  background: rgba(8, 8, 8, 0.72);
}

.folder-pop,
.category-modal {
  border: 1px solid rgba(30, 36, 32, 0.16);
  background: var(--paper-cream);
  color: var(--ink-dark);
  font-family: 'Microsoft JhengHei', '微軟正黑體', sans-serif;
  font-size: 15px;
  font-weight: 600;
}

.folder-pop {
  position: fixed;
  width: 220px;
  padding: 6px;
  border-radius: 12px;
}

.folder-pop button,
.category-modal button,
.category-modal input {
  font-family: inherit;
  font-size: 15px;
  font-weight: 600;
}

.folder-pop button {
  display: grid;
  grid-template-columns: 14px 1fr 16px;
  gap: 8px;
  align-items: center;
  width: 100%;
  border: 0;
  border-radius: 8px;
  background: transparent;
  padding: 8px;
  color: #111;
  text-align: left;
  cursor: pointer;
}

.folder-pop button.on,
.folder-pop button:hover {
  background: #f3f0e8;
}

.folder-pop i,
.swatches button {
  width: 12px;
  height: 12px;
  border: 0;
  border-radius: 999px;
  padding: 0;
}

.folder-pop i.tested-dot {
  border: 1.5px solid var(--ink-dark);
  background: transparent;
}

.folder-pop em {
  color: #111;
  font-style: normal;
}

.folder-pop .manage {
  display: block;
  margin-top: 4px;
  border-top: 1px solid rgba(30, 36, 32, 0.16);
  border-radius: 0;
  text-align: left;
}

.pop-empty {
  margin: 0;
  padding: 8px;
}

.category-modal {
  width: min(440px, calc(100vw - 32px));
  padding: 16px;
  border-radius: 16px;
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
  color: #111;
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
  position: static;
  border: 0;
  border-radius: 999px;
  background: var(--sunlight-gold);
  padding: 6px 12px;
  color: var(--ink-dark);
  opacity: 1;
  cursor: pointer;
}

.category-modal input {
  min-width: 0;
  flex: 1;
  border: 1px solid rgba(30, 36, 32, 0.16);
  border-radius: 8px;
  background: #fffdf8;
  padding: 6px 8px;
  color: var(--ink-dark);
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

.swatches button.on {
  outline: 2px solid var(--sunlight-gold);
  outline-offset: 2px;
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
}

.love.in-frame[aria-pressed='true'] {
  color: #ff5a74;
}

.pop {
  right: 0;
  display: grid;
  width: 210px;
  gap: 6px;
}

.mod-board section {
  margin-bottom: 28px;
}

.mod-board h2,
.drawer h3 {
  margin: 0 0 10px;
  font-size: 15px;
  font-weight: 650;
}

.pills {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.pills button {
  display: grid;
  border: 1px solid rgba(30, 36, 32, 0.12);
  border-radius: 999px;
  background: var(--paper-aged);
  padding: 8px 14px;
  text-align: left;
  cursor: pointer;
}

.pills button.on {
  border-color: var(--sunlight-gold);
  background: var(--sunlight-gold);
  color: var(--ink-dark);
}

.pills span {
  color: inherit;
  opacity: 0.7;
  font-size: 12px;
}

.preset-list {
  display: grid;
  gap: 12px;
  max-width: 720px;
}

.preset,
.line,
.row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.preset {
  padding: 14px 16px;
  border-radius: 16px;
  background: #fffdf8;
}

.fab-stack {
  position: fixed;
  right: 24px;
  bottom: 24px;
  z-index: 6;
  display: grid;
  gap: 10px;
}

.fab-icon {
  position: relative;
  display: grid;
  width: 48px;
  height: 48px;
  place-items: center;
  border: 1px solid rgba(30, 36, 32, 0.12);
  border-radius: 999px;
  background: #fffdf8;
  color: var(--ink-dark);
  box-shadow: 0 8px 20px rgba(30, 36, 32, 0.12);
  cursor: pointer;
}

.fab-badge {
  position: absolute;
  top: -4px;
  right: -4px;
  min-width: 18px;
  height: 18px;
  padding: 0 4px;
  border-radius: 999px;
  background: var(--ink-dark);
  color: #fffdf8;
  font-family: "Microsoft JhengHei", "PingFang TC", sans-serif;
  font-size: 11px;
  font-style: normal;
  font-variant-numeric: lining-nums;
  font-weight: 600;
  line-height: 18px;
  text-align: center;
  pointer-events: none;
}

.fab-badge.bump {
  animation: badge-pop 420ms cubic-bezier(0.22, 1, 0.36, 1);
}

@keyframes badge-pop {
  0% { transform: scale(1); }
  45% { transform: scale(1.35); }
  100% { transform: scale(1); }
}

@media (prefers-reduced-motion: reduce) {
  .fab-badge.bump {
    animation: none;
  }
}

.fab-icon svg {
  width: 22px;
  height: 22px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.8;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.fab-icon.gold {
  border-color: transparent;
  background: var(--sunlight-gold);
}

.fab-icon:hover {
  background: rgba(229, 185, 107, 0.45);
}

.fab-icon.gold:hover {
  background: #efc98a;
}

.drawer {
  position: relative;
  z-index: 2;
  flex: none;
  width: 0;
  height: 100svh;
  overflow: hidden;
  background: var(--paper-cream);
  transition: width 280ms ease;
}

.drawer.open {
  width: min(380px, 46vw);
  border-left: 1px solid rgba(30, 36, 32, 0.12);
}

.drawer-pane {
  display: flex;
  width: min(380px, 46vw);
  height: 100%;
  flex: none;
  flex-direction: column;
}

.drawer header,
.drawer footer {
  padding: 16px;
}

.drawer header {
  display: flex;
  justify-content: space-between;
}

.h-strip {
  position: relative;
}

.h-strip .strip-arrow {
  position: absolute;
  top: 50%;
  z-index: 2;
  display: grid;
  width: 28px;
  height: 28px;
  place-items: center;
  border: 0;
  border-radius: 999px;
  background: rgba(255, 253, 248, 0.78);
  color: var(--ink-dark);
  box-shadow: 0 4px 14px rgba(30, 36, 32, 0.12);
  opacity: 0;
  transform: translateY(-50%);
  pointer-events: none;
  cursor: pointer;
}

.h-strip:hover .strip-arrow {
  opacity: 1;
  pointer-events: auto;
}

.h-strip .strip-arrow.prev {
  left: 4px;
}

.h-strip .strip-arrow.next {
  right: 4px;
}

.h-strip .strip-arrow svg {
  width: 16px;
  height: 16px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.8;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.kind-tabs {
  display: flex;
  gap: 8px;
  overflow-x: auto;
  padding: 0 16px 12px;
  scrollbar-width: none;
}

.kind-tabs::-webkit-scrollbar {
  display: none;
}

.kind-tabs button {
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: 6px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  padding: 6px 12px;
  color: var(--ink-muted);
  font: inherit;
  font-size: 16px;
  font-weight: 600;
  cursor: pointer;
}

.kind-tabs button.on {
  background: var(--sunlight-gold);
  color: var(--ink-dark);
}

.kind-tabs em {
  font-style: normal;
  font-size: 13px;
}

.phrase-box {
  min-height: 0;
  flex: 1;
  overflow: auto;
  margin: 0 16px;
  border: 1px solid rgba(30, 36, 32, 0.16);
  border-radius: 16px;
  background: #fffdf8;
  padding: 16px;
}

.phrase-empty {
  margin: 0;
  color: var(--ink-muted);
  font-size: 16px;
}

.pick-row {
  display: flex;
  gap: 12px;
  overflow-x: auto;
  scrollbar-width: none;
}

.pick-row::-webkit-scrollbar {
  display: none;
}

.pick-row figure {
  position: relative;
  flex: none;
  width: 72px;
  margin: 0;
  border-radius: 10px;
  cursor: pointer;
  transition: opacity 160ms ease;
}

.pick-row figure.selected .pick-shot {
  box-shadow: 0 0 0 2px var(--sunlight-gold);
}

.pick-row figure.dragging {
  opacity: 0.4;
}

.pick-row figure.muted {
  opacity: 0.45;
}

.pick-shot {
  position: relative;
  height: 72px;
  overflow: hidden;
  border-radius: 8px;
  background: var(--paper-aged);
}

.pick-shot img,
.pick-shot span {
  display: grid;
  width: 100%;
  height: 100%;
  place-items: center;
  object-fit: cover;
  object-position: top center;
  padding: 4px;
  color: var(--ink-dark);
  font-size: 11px;
  line-height: 1.2;
  text-align: center;
}

.pick-shot img {
  padding: 0;
}

.pick-preview {
  position: fixed;
  z-index: 30;
  width: 220px;
  transform: translateY(-50%);
  pointer-events: none;
}

.pick-preview img {
  display: block;
  width: 100%;
  aspect-ratio: 9 / 16;
  object-fit: cover;
  object-position: top center;
  border-radius: 12px;
  background: #eae6df;
  box-shadow: 0 18px 40px rgba(30, 36, 32, 0.28);
}

.pick-row figcaption {
  margin-top: 4px;
  overflow: hidden;
  color: var(--ink-muted);
  font-size: 11px;
  line-height: 1.3;
  text-align: center;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tag-line {
  position: relative;
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 10px 4px;
  margin: 14px 0 0;
  font-size: 15px;
  font-weight: 700;
  line-height: 1.4;
}

.tag-token {
  display: inline-flex;
  flex-direction: column;
  align-items: flex-start;
  max-width: 100%;
  border-radius: 6px;
  padding: 1px 3px;
  cursor: grab;
  user-select: none;
  touch-action: none;
  transition: background 160ms ease, opacity 160ms ease;
}

.tag-token:hover {
  background: rgba(229, 185, 107, 0.28);
}

.tag-token.selected {
  background: rgba(229, 185, 107, 0.72);
}

.phrase-box.sorting,
.phrase-box.sorting .tag-token {
  cursor: grabbing;
}

.tag-token.dragging {
  opacity: 0.28;
}

.tag-token.dragging .hash {
  outline: 1px dashed rgba(180, 132, 42, 0.9);
  outline-offset: 3px;
}

.tag-token.muted .hash {
  text-decoration: line-through;
}

.drag-caret {
  position: absolute;
  width: 2px;
  border-radius: 2px;
  background: #c4923a;
  box-shadow: 0 0 0 3px rgba(229, 185, 107, 0.45);
  pointer-events: none;
}

.drag-ghost {
  position: fixed;
  z-index: 80;
  margin: 0;
  padding: 6px 10px;
  border-radius: 8px;
  background: #fffdf8;
  color: #3a4fc4;
  font-family: "Cormorant Garamond", "Noto Serif TC", serif;
  font-size: 16px;
  font-weight: 600;
  line-height: 1.2;
  box-shadow:
    0 14px 28px rgba(30, 36, 32, 0.16),
    0 0 0 1px rgba(229, 185, 107, 0.95);
  pointer-events: none;
  transform: translate(-24%, -145%) rotate(-2deg) scale(1.04);
}

.tune {
  position: relative;
  margin-top: 14px;
  border: 1px solid rgba(30, 36, 32, 0.1);
  border-radius: 14px;
  background: #f6efe2;
}

.tune-body {
  padding: 12px;
}

.tune-arrow {
  position: absolute;
  top: -6px;
  width: 12px;
  height: 12px;
  border-top: 1px solid rgba(30, 36, 32, 0.1);
  border-left: 1px solid rgba(30, 36, 32, 0.1);
  background: #f6efe2;
  transform: translateX(-50%) rotate(45deg);
}

.tune-enter-active,
.tune-leave-active {
  transition: opacity 180ms ease, transform 200ms cubic-bezier(0.22, 1, 0.36, 1);
}

.tune-enter-from,
.tune-leave-to {
  opacity: 0;
  transform: translateY(-6px);
}

.tune-main {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 10px;
}

.tune-name {
  display: flex;
  min-width: 0;
  flex: 1 1 120px;
  flex-direction: column;
}

.tune-name strong {
  overflow: hidden;
  font-size: 16px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tune-name span {
  overflow: hidden;
  color: var(--ink-muted);
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tune-step {
  display: inline-flex;
  align-items: center;
  height: 32px;
  border-radius: 999px;
  background: #fffdf8;
  box-shadow: inset 0 0 0 1px rgba(30, 36, 32, 0.12);
}

.tune-step button {
  width: 32px;
  height: 32px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--ink-dark);
  font-size: 16px;
  line-height: 1;
  cursor: pointer;
}

.tune-step button:hover {
  background: rgba(229, 185, 107, 0.45);
}

.tune-step b {
  min-width: 3.4em;
  font-size: 14px;
  font-variant-numeric: lining-nums;
  font-weight: 600;
  text-align: center;
}

.tune-clear {
  border: 0;
  background: transparent;
  padding: 4px 2px;
  color: var(--ink-muted);
  font: inherit;
  font-size: 13px;
  cursor: pointer;
}

.tune-clear:hover {
  color: var(--ink-dark);
}

.tune-tags {
  margin-top: 10px;
  padding-top: 10px;
  border-top: 1px dashed rgba(30, 36, 32, 0.14);
  display: grid;
  gap: 8px;
}

.tune-tags-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 12px;
  color: var(--ink-muted);
}

.tune-tags-head span {
  font-weight: 600;
  color: var(--ink-dark);
}

.tune-tag-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  max-height: 220px;
  overflow-y: auto;
  scrollbar-width: none;
}

.tune-tag-chips::-webkit-scrollbar {
  display: none;
}

.tune-tag-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  max-width: 100%;
  border: 1px solid rgba(30, 36, 32, 0.16);
  border-radius: 999px;
  background: #fffdf8;
  padding: 4px 8px 4px 12px;
  font-family: system-ui, -apple-system, 'Segoe UI', 'Noto Sans TC', sans-serif;
  font-size: 14px;
  line-height: 1.4;
}

.tune-tag-chip.editing {
  padding: 3px 10px;
  border-color: #c4924a;
}

.tune-tag-text {
  border: 0;
  background: transparent;
  padding: 0;
  color: #1e2420;
  font: inherit;
  cursor: text;
  text-align: left;
  max-width: 240px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tune-tag-text:hover {
  color: #3a4fc4;
}

.tune-tag-del {
  border: 0;
  background: transparent;
  padding: 0 3px;
  color: #7c857e;
  font-size: 16px;
  line-height: 1;
  cursor: pointer;
}

.tune-tag-del:hover {
  color: #b43c3c;
}

.tune-tag-edit-input {
  width: 170px;
  border: 0;
  outline: none;
  background: transparent;
  color: #1e2420;
  font: inherit;
  font-size: 14px;
}

.tune-actions {
  display: flex;
  gap: 8px;
  margin-top: 10px;
}

.tune-actions button {
  border: 0;
  border-radius: 999px;
  background: rgba(30, 36, 32, 0.06);
  padding: 6px 14px;
  color: var(--ink-dark);
  font: inherit;
  font-size: 14px;
  cursor: pointer;
}

.tune-actions button:hover,
.tune-actions button.on {
  background: var(--sunlight-gold);
}

.tag-line .hash {
  color: #3a4fc4;
  font-weight: 700;
  overflow-wrap: anywhere;
}

.tag-line .hash.kind-artists,
.tag-token small.kind-artists {
  color: #c4453c;
}

.tag-line .hash.kind-characters,
.tag-token small.kind-characters {
  color: #7a45b0;
}

.tag-line .hash.kind-clothing,
.tag-token small.kind-clothing {
  color: #2a5fbf;
}

.tag-line .hash.kind-pose,
.tag-token small.kind-pose {
  color: #2d8a4e;
}

.tag-line .tag-token.muted .hash,
.tag-line .tag-token.muted small {
  color: var(--ink-muted);
}

.hash-row {
  display: inline-flex;
  align-items: baseline;
  gap: 4px;
}

.tag-weight {
  color: var(--ink-muted);
  font-size: 12px;
  font-variant-numeric: lining-nums tabular-nums;
  font-weight: 600;
}

.tag-token small {
  color: var(--ink-muted);
  font-size: 11px;
  font-weight: 700;
}

.materials {
  display: grid;
  gap: 8px;
  padding: 12px 16px 0;
}

.materials-head {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.materials-head .materials-clear {
  margin-left: auto;
  color: var(--ink-dark);
}

.materials-head strong {
  margin-right: 4px;
  font-size: 15px;
}

.materials-head button {
  border: 0;
  border-radius: 999px;
  background: transparent;
  padding: 4px 10px;
  color: var(--ink-muted);
  font: inherit;
  font-size: 14px;
  cursor: pointer;
}

.materials-head button.on {
  background: #fffdf8;
  color: var(--ink-dark);
  box-shadow: inset 0 0 0 1px rgba(30, 36, 32, 0.12);
}

.materials-head em {
  font-style: normal;
}

.materials-empty {
  margin: 0;
  color: var(--ink-muted);
  font-size: 14px;
}

.syntax-switch {
  position: relative;
  display: flex;
  margin: 12px 16px 0;
  padding: 4px;
  border-radius: 999px;
  background: var(--paper-aged);
}

.syntax-thumb {
  position: absolute;
  top: 4px;
  bottom: 4px;
  left: 4px;
  width: calc((100% - 8px) / 4);
  border-radius: 999px;
  background: var(--sunlight-gold);
  pointer-events: none;
  transition: transform 300ms cubic-bezier(0.22, 1, 0.36, 1);
}

.syntax-switch button {
  position: relative;
  z-index: 1;
  flex: 1 1 0;
  min-width: 0;
  border: 0;
  border-radius: 999px;
  background: transparent;
  padding: 8px 4px;
  color: var(--ink-muted);
  font-family: "Microsoft JhengHei", "PingFang TC", "Noto Sans TC", sans-serif;
  font-size: 14px;
  font-weight: 500;
  line-height: 1.2;
  cursor: pointer;
  transition: color 200ms cubic-bezier(0.22, 1, 0.36, 1), transform 200ms cubic-bezier(0.22, 1, 0.36, 1);
}

.syntax-switch button.on,
.syntax-switch button:hover {
  color: var(--ink-dark);
}

.syntax-switch button.on {
  font-weight: 600;
}

.syntax-switch button:active {
  transform: scale(0.98);
}

.syntax-switch button:focus-visible {
  outline: 2px solid var(--sunlight-gold);
  outline-offset: 2px;
}

@media (prefers-reduced-motion: reduce) {
  .syntax-thumb,
  .syntax-switch button {
    transition: none;
  }
}

.material-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.material-chip {
  position: relative;
  display: inline-flex;
  max-width: 100%;
}

.material-grid .material-main {
  display: inline-flex;
  max-width: 100%;
  align-items: center;
  gap: 8px;
  border: 1px solid rgba(30, 36, 32, 0.12);
  border-radius: 999px;
  background: #fffdf8;
  padding: 4px 10px 4px 4px;
  color: var(--ink-dark);
  font: inherit;
  font-size: 13px;
  cursor: pointer;
  transition: background 150ms ease, border-color 150ms ease;
}

.material-grid .material-chip.joined .material-main {
  border-color: #d69f43;
  background: #fbf0d8;
  color: var(--ink-dark);
  font-weight: 600;
}

.material-grid .material-chip.joined .material-main:hover {
  border-color: #c9963d;
  background: #f6e4bc;
}

.material-grid .material-remove {
  position: absolute;
  top: -6px;
  right: -4px;
  display: grid;
  width: 18px;
  height: 18px;
  place-items: center;
  border: 0;
  border-radius: 999px;
  background: #fffdf8;
  box-shadow: 0 0 0 1px rgba(30, 36, 32, 0.16);
  padding: 0;
  color: var(--ink-dark);
  font-size: 13px;
  line-height: 1;
  cursor: pointer;
}

.material-grid .material-chip.joined .material-remove {
  background: #fbf0d8;
  box-shadow: 0 0 0 1px #d69f43;
  color: var(--ink-dark);
}

.material-grid img,
.material-fallback {
  width: 28px;
  height: 28px;
  flex: none;
  border-radius: 999px;
  object-fit: cover;
  background: var(--paper-aged);
}

.nudge button,
.drawer header button,
.drawer footer button {
  border: 0;
  border-radius: 999px;
  background: var(--paper-aged);
  padding: 6px 10px;
  cursor: pointer;
}

.drawer textarea,
.dialog textarea,
.dialog input,
.filter input {
  width: 100%;
  box-sizing: border-box;
  border: 1px solid #ececec;
  border-radius: 12px;
  padding: 10px;
  font: inherit;
}

.drawer-pixai-actions {
  display: grid;
  gap: 8px;
  padding: 10px 16px 0;
}

.studio-target-switch {
  display: grid;
  grid-template-columns: 1fr 1fr;
  padding: 3px;
  border: 1px solid rgba(30, 36, 32, 0.14);
  border-radius: 999px;
  background: #f4eee2;
  gap: 3px;
}

.studio-target-switch button {
  padding: 5px 10px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: #556058;
  font: inherit;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
  transition: background-color 140ms ease, color 140ms ease;
}

.studio-target-switch button.on {
  background: #1e2420;
  color: #fffdf8;
}

.pixai-studio-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.studio-jump-bar {
  display: grid;
  gap: 8px;
  padding: 10px 12px;
  border: 1px solid rgba(45, 118, 76, 0.35);
  border-radius: 12px;
  background: rgba(45, 118, 76, 0.08);
  color: #1f5c39;
  font-family: system-ui, -apple-system, 'Segoe UI', 'Noto Sans TC', sans-serif;
  font-size: 13px;
}

.studio-jump-actions {
  display: flex;
  gap: 8px;
}

.studio-jump-actions button {
  flex: 1;
  padding: 6px 10px;
  border-radius: 999px;
  font: inherit;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
}

.jump-confirm {
  border: 0;
  background: #1e2420;
  color: #fffdf8;
}

.jump-stay {
  border: 1px solid rgba(30, 36, 32, 0.2);
  background: #fffdf8;
  color: #1e2420;
}

.drawer-stage-banner {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-bottom: 10px;
  padding: 6px 10px;
  border: 1px solid rgba(210, 159, 70, 0.45);
  border-radius: 10px;
  background: #fbf0d8;
}

.drawer-stage-pill {
  padding: 1px 8px;
  border-radius: 999px;
  background: #e5b96b;
  color: #1e2420;
  font-size: 11px;
  font-weight: 700;
}

.drawer-stage-header {
  font-family: inherit;
  font-size: 13px;
  font-weight: 600;
  color: #5b3b75;
}

.tune-stage {
  display: grid;
  gap: 6px;
  padding: 8px 0 4px;
  border-top: 1px solid rgba(30, 36, 32, 0.1);
}

.tune-stage-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 12px;
  color: var(--ink-muted);
}

.tune-stage-pills {
  display: inline-flex;
  gap: 4px;
}

.tune-stage-pills button {
  min-width: 38px;
  height: 24px;
  padding: 0 8px;
  border: 1px solid rgba(138, 114, 78, 0.32);
  border-radius: 999px;
  background: #fffdf8;
  color: var(--ink-dark);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}

.tune-stage-pills button.on {
  border-color: #c9963d;
  background: #e5b96b;
  font-weight: 700;
}

.pixai-studio-btn {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  min-height: 38px;
  padding: 7px 14px;
  box-sizing: border-box;
  border: 1px solid rgba(138, 114, 78, 0.34);
  border-radius: 12px;
  background: #fffdf8;
  color: var(--ink-dark);
  font-size: 14px;
  font-weight: 600;
  letter-spacing: 0.03em;
  text-decoration: none;
  transition: background 140ms ease, border-color 140ms ease, transform 140ms ease;
}

.pixai-studio-btn:hover {
  border-color: #c9963d;
  background: #fbf0d8;
  transform: translateY(-1px);
}

.pixai-studio-btn-label {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.pixai-studio-btn svg {
  width: 15px;
  height: 15px;
  flex: none;
  fill: none;
  stroke: #8c6a32;
  stroke-width: 1.8;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.pixai-studio-arrow {
  color: #8c6a32;
  font-size: 14px;
  transition: transform 140ms ease;
}

.pixai-studio-btn:hover .pixai-studio-arrow {
  transform: translateX(3px);
}

.drawer footer.copy-foot {
  display: flex;
  justify-content: flex-end;
}

.drawer .pixai-panel {
  margin-top: 0;
}

.copy-slip {
  position: fixed;
  z-index: 40;
  left: 50%;
  bottom: 24px;
  display: grid;
  width: min(520px, 90vw);
  grid-template-columns: 28px minmax(0, 1fr) auto;
  align-items: center;
  gap: 12px;
  box-sizing: border-box;
  border: 1px solid rgba(30, 43, 36, 0.14);
  border-radius: 16px;
  background: #fffdf8;
  padding: 14px 16px;
  box-shadow: 0 16px 40px rgba(30, 36, 32, 0.18);
  color: var(--ink-dark);
  font-family: "Cormorant Garamond", "Noto Serif TC", serif;
  transform: translateX(-50%);
  cursor: pointer;
}

.copy-slip.expanded {
  align-items: start;
}

.copy-seal {
  display: grid;
  width: 28px;
  height: 28px;
  place-items: center;
  border-radius: 999px;
  background: var(--sunlight-gold);
  transform-origin: center;
  animation: copy-stamp 180ms ease-out;
}

.copy-slip.bad .copy-seal {
  background: #9c3b32;
}

.copy-seal svg {
  width: 14px;
  height: 14px;
  fill: none;
  stroke: #fff;
  stroke-width: 2.2;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.copy-slip-copy {
  min-width: 0;
}

.copy-slip-title {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  margin: 0;
}

.copy-slip-title strong {
  font-size: 16px;
  font-weight: 600;
  color: var(--ink-dark);
}

.copy-slip-title em {
  flex: none;
  color: var(--ink-muted);
  font-size: 12px;
  font-style: normal;
  font-variant-numeric: lining-nums;
}

.copy-slip-preview {
  display: -webkit-box;
  margin: 2px 0 0;
  overflow: hidden;
  color: var(--ink-muted);
  font-size: 14px;
  line-height: 1.35;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow-wrap: anywhere;
}

.copy-slip.expanded .copy-slip-preview {
  display: block;
}

.copy-slip-view {
  border: 1px solid rgba(30, 36, 32, 0.14);
  border-radius: 999px;
  background: transparent;
  padding: 4px 10px;
  color: var(--ink-dark);
  font: inherit;
  font-size: 14px;
  line-height: 1.2;
  cursor: pointer;
}

.copy-slip-enter-active {
  transition: transform 240ms ease-out, opacity 240ms ease-out;
}

.copy-slip-leave-active {
  transition: opacity 240ms ease-out;
}

.copy-slip-enter-from {
  opacity: 0;
  transform: translateX(-50%) translateY(16px);
}

.copy-slip-leave-to {
  opacity: 0;
}

@keyframes copy-stamp {
  from { transform: scale(1.15); }
  to { transform: scale(1); }
}

@media (prefers-reduced-motion: reduce) {
  .copy-seal {
    animation: none;
  }

  .copy-slip-enter-active,
  .copy-slip-leave-active {
    transition: opacity 240ms ease-out;
  }

  .copy-slip-enter-from {
    transform: translateX(-50%);
  }
}

.drawer footer .copy-icon {
  display: grid;
  width: 40px;
  height: 40px;
  place-items: center;
  border: 0;
  border-radius: 999px;
  background: var(--sunlight-gold);
  padding: 0;
  color: var(--ink-dark);
  cursor: pointer;
}

.drawer footer .copy-icon svg {
  width: 18px;
  height: 18px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.8;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.drawer footer .copy-icon.done {
  background: var(--ink-dark);
  color: #fffdf8;
}

.sheet {
  position: fixed;
  inset: 0;
  z-index: 20;
  display: grid;
  place-items: center;
  background: rgba(17, 17, 17, 0.28);
}

.dialog {
  display: grid;
  width: min(440px, calc(100% - 32px));
  gap: 10px;
  padding: 20px;
  border-radius: 20px;
  background: var(--paper-cream);
}

.dialog h2 {
  margin: 0;
  font-size: 18px;
}

.dialog p {
  margin: 0;
  color: var(--ink-muted);
  font-size: 15px;
  line-height: 1.5;
}

.dialog.recent-clear {
  gap: 14px;
  padding: 22px 22px 18px;
  border: 1px solid rgba(30, 36, 32, 0.08);
  border-radius: 24px;
  background: #fffdf8;
  box-shadow: 0 18px 40px rgba(30, 36, 32, 0.16);
}

.dialog.recent-clear h2,
.dialog.recent-clear p,
.dialog.recent-clear .row button {
  font-family: 'Microsoft JhengHei', '微軟正黑體', 'Noto Sans TC', sans-serif;
}

.dialog.recent-clear h2 {
  color: var(--ink-dark);
  font-size: 18px;
  font-weight: 700;
}

.dialog.recent-clear p {
  color: #2c342f;
  font-size: 15px;
  font-weight: 500;
  line-height: 1.55;
}

.dialog.recent-clear .row {
  justify-content: flex-end;
  gap: 10px;
  margin-top: 4px;
}

.dialog.recent-clear .row button {
  min-width: 88px;
  min-height: 40px;
  border: 0;
  border-radius: 999px;
  padding: 0 18px;
  font-size: 15px;
  font-weight: 700;
  letter-spacing: 0.04em;
  cursor: pointer;
}

.dialog.recent-clear .row button:first-child {
  background: transparent;
  box-shadow: inset 0 0 0 1px rgba(30, 36, 32, 0.18);
  color: var(--ink-dark);
}

.dialog.recent-clear .row button:first-child:hover {
  background: rgba(30, 36, 32, 0.05);
}

.dialog.recent-clear .row button.copy,
.dialog.recent-clear .row button.copy:hover {
  background: var(--ink-dark);
  color: #fffdf8;
}

.dialog.recent-clear .row button.copy:hover {
  background: #2c342f;
}

.lens-guard {
  gap: 12px;
  padding: 22px 24px 18px;
  border: 1px solid rgba(229, 185, 107, 0.62);
  border-radius: 28px;
  background: #fffdf8;
  box-shadow: 0 18px 44px rgba(30, 36, 32, 0.18);
  font-family: 'Cormorant Garamond', 'Noto Serif TC', serif;
}

.lens-guard h2,
.lens-guard p {
  color: var(--ink-dark);
}

.lens-guard h2 {
  font-size: 22px;
  font-weight: 600;
  letter-spacing: 0.03em;
}

.lens-guard p {
  margin: 0;
  color: var(--ink-muted);
  font-size: 16px;
  line-height: 1.55;
}

.lens-guard .row {
  justify-content: flex-end;
  margin-top: 4px;
}

.lens-guard .row button {
  border: 0;
  border-radius: 999px;
  background: var(--paper-aged);
  padding: 8px 18px;
  color: var(--ink-dark);
  font: inherit;
  font-size: 16px;
  cursor: pointer;
}

.lens-guard .row button:hover {
  background: #efe6d4;
}

.lens-guard .row button.copy,
.lens-guard .row button.copy:hover {
  background: var(--sunlight-gold);
}

.lens-hidden {
  margin: 8px 4px 0;
  color: var(--ink-muted);
  font-size: 13px;
}

.skeleton-card {
  min-height: 220px;
  background: linear-gradient(90deg, rgba(30, 36, 32, 0.06), rgba(30, 36, 32, 0.12), rgba(30, 36, 32, 0.06));
  background-size: 200% 100%;
  animation: skeleton 1.2s ease-in-out infinite;
}

.retry {
  margin-left: 0.75rem;
  border: 0;
  background: transparent;
  color: inherit;
  text-decoration: underline;
  cursor: pointer;
}

@keyframes skeleton {
  from { background-position: 100% 0; }
  to { background-position: -100% 0; }
}

.empty {  color: var(--ink-muted);
}

.board:has(.empty.solo) {
  display: grid;
  place-items: center;
}

.empty.solo {
  max-width: 22rem;
  margin: 0;
  color: var(--ink-muted);
  font-family: 'Cormorant Garamond', 'Noto Serif TC', serif;
  font-size: 32px;
  font-weight: 600;
  line-height: 1.45;
  text-align: center;
}

@media (prefers-reduced-motion: reduce) {
  .workspace {
    transition: none;
  }
}

@media (max-width: 767px) {
  .workspace,
  .workspace.rail-closed {
    grid-template-columns: minmax(0, 1fr);
    gap: 0;
    padding-right: 12px;
    padding-left: 12px;
  }

  .rail-backdrop {
    position: fixed;
    inset: 0;
    z-index: 11;
    border: 0;
    background: rgba(17, 17, 17, 0.38);
  }

  .rail {
    position: fixed;
    top: 0;
    left: 0;
    z-index: 12;
    width: min(320px, 86vw);
    height: 100svh;
    padding: 16px 12px 24px;
    overflow: auto;
    background: var(--paper-cream);
    box-shadow: 8px 0 24px rgba(17, 17, 17, 0.14);
    transform: translateX(-105%);
    transition: transform 220ms ease;
  }

  .workspace:not(.rail-closed) .rail {
    transform: translateX(0);
  }

  .rail-filters,
  .rail nav {
    width: 100%;
    min-width: 0;
  }

  .rail-filters .facet-head,
  .rail-filters .facet-option,
  .rail-filters button.facet-option,
  .rail-filters .facet-search,
  .rail nav button {
    min-height: 44px;
  }

  .rail-filters .facet-search {
    height: 44px;
  }

  .mast {
    padding-right: 12px;
    padding-left: 12px;
  }

  .nav-row {
    gap: 8px;
  }

  .search > button,
  .account .guest,
  .account .avatar {
    width: 44px;
    height: 44px;
  }

  .page-tools button,
  .active-filters .page-tools button,
  .filter button,
  .active-chips button,
  .clear-all,
  .chips button,
  .catalog-chip {
    min-height: 44px;
  }

  .page-tools button {
    white-space: nowrap;
  }

  .active-filters {
    margin-right: 0;
    margin-left: 0;
  }

  .masonry {
    grid-template-columns: repeat(auto-fill, minmax(148px, 1fr));
  }

  .drawer.open,
  .drawer-pane {
    width: 100vw;
  }

  .drawer.open {
    position: fixed;
    top: 0;
    right: 0;
    z-index: 14;
    height: 100svh;
    border-left: 0;
  }

  .drawer header button,
  .drawer footer button,
  .kind-tabs button,
  .syntax-switch button,
  .materials-head button,
  .dialog.recent-clear .row button {
    min-height: 44px;
  }
}
</style>
