<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import markCrest from '@/assets/mark-crest.png'
import {
  ARTIST_CATEGORY_COLORS,
  createArtistCategory,
  deleteArtistCategory,
  listArtistLibrary,
  listArtists,
  listCharacterFacets,
  listCharacters,
  listModifiers,
  listPresets,
  lookupArtistMarks,
  toggleArtistCategory,
  toggleArtistFavorite,
  updateArtistCategory,
  type ArtistCategory,
  type ModifierGroup,
  type ModifierTag,
  type PromptArtist,
  type PromptCharacter,
  type FacetGroup,
  type PromptPreset,
} from '@/api/promptLibraryApi'
import LibraryThumb from '@/components/prompt/LibraryThumb.vue'
import WorksPager from '@/components/safebooru/WorksPager.vue'
import { useAuth } from '@/composables/useAuth'
import { resolveThumbnailUrl } from '@/lib/resolveThumbnailUrl'

type SectionId = 'artists' | 'characters' | 'modifiers' | 'presets'

type PickedArtist = {
  tag: string
  name: string
  weight: number
}

type PickedModifier = {
  category: string
  tagEn: string
  labelZh: string
  weight: number
}

const CATEGORY_LABEL: Record<string, string> = {
  pose: '姿勢',
  composition: '構圖',
  background: '背景',
  clothing: '服裝',
  camera: '鏡頭',
  expression: '表情',
}

const FACET_KIND: Record<string, string> = {
  copyright: 'SERIES',
  hair_color: 'HAIR',
  eye_color: 'EYE',
}

const DRAWER_ORDER = ['clothing', 'expression', 'pose', 'composition', 'camera', 'background'] as const
const pageSizes = [25, 50, 100] as const
const CHARACTER_FAVORITE_KEY = 'genart.prompt.characterFavorites'

const { isLoggedIn, token, user, openLogin, logout } = useAuth()

const section = ref<SectionId>('artists')
const query = ref('')
const artistChip = ref('')
const seriesFilter = ref('')
const filterOpen = ref(false)
const accountOpen = ref(false)
const drawerOpen = ref(false)
const settingsOpen = ref(false)
const status = ref('')
const error = ref('')
const loading = ref(false)
const weightStep = ref(Number(localStorage.getItem('genart.prompt.step') || '0.05'))
const pageSize = ref<(typeof pageSizes)[number]>(25)
const page = ref(1)
const totalPages = ref(0)
const totalElements = ref(0)
const pageTop = ref<HTMLElement | null>(null)

const artists = ref<PromptArtist[]>([])
const artistCategories = ref<ArtistCategory[]>([])
const favoriteCount = ref(0)
const marks = ref<Record<string, { favorite: boolean; categoryIds: number[] }>>({})
const menuTag = ref<string | null>(null)
const menuPos = ref({ top: 0, left: 0 })
const manageOpen = ref(false)
const categoryName = ref('')
const categoryColor = ref(ARTIST_CATEGORY_COLORS[0])
const categoryBusy = ref(false)
const characters = ref<PromptCharacter[]>([])
const favoriteCharacters = ref<PromptCharacter[]>(readFavoriteCharacters())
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
})
const copyrightQuery = ref('')
const modifierGroups = ref<ModifierGroup[]>([])
const presets = ref<PromptPreset[]>([])

const pickedArtists = ref<PickedArtist[]>([])
const pickedCharacter = ref<PromptCharacter | null>(null)
const pickedModifiers = ref<PickedModifier[]>([])

const chips = computed((): { id: string; label: string; color?: string }[] => {
  if (section.value === 'artists') {
    const items: { id: string; label: string; color?: string }[] = [{ id: '', label: '全部' }]
    if (isLoggedIn.value) {
      items.push({
        id: 'fav',
        label: favoriteCount.value ? `我的收藏 ${favoriteCount.value}` : '我的收藏',
      })
      for (const category of artistCategories.value) {
        items.push({
          id: `cat:${category.id}`,
          label: `${category.name} ${category.artistCount}`,
          color: category.color,
        })
      }
    }
    items.push({ id: 'hot', label: '熱門畫師' })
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

const pagedModifiers = computed(() => {
  const start = (page.value - 1) * pageSize.value
  return flatModifiers.value.slice(start, start + pageSize.value)
})

const pagedPresets = computed(() => {
  const start = (page.value - 1) * pageSize.value
  return visiblePresets.value.slice(start, start + pageSize.value)
})

const promptText = computed(() => {
  const parts: string[] = []
  for (const artist of pickedArtists.value) {
    parts.push(weighted(artist.tag, artist.weight))
  }
  if (pickedCharacter.value) {
    parts.push(pickedCharacter.value.tag)
  }
  for (const category of DRAWER_ORDER) {
    for (const item of pickedModifiers.value.filter((entry) => entry.category === category)) {
      parts.push(weighted(item.tagEn, item.weight))
    }
  }
  return parts.join(', ')
})

const modifiersByCategory = computed(() =>
  DRAWER_ORDER.map((category) => ({
    category,
    label: CATEGORY_LABEL[category] ?? category,
    items: pickedModifiers.value.filter((item) => item.category === category),
  })).filter((group) => group.items.length),
)

let searchTimer = 0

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
  marks.value = {}
  menuTag.value = null
  if (!isLoggedIn.value && (artistChip.value === 'fav' || artistChip.value.startsWith('cat:'))) {
    artistChip.value = ''
    page.value = 1
  }
  void loadLibrary()
  void reload()
})

watch(section, () => {
  filterOpen.value = false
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

watch([flatModifiers, visiblePresets, section, pageSize], () => {
  if (section.value !== 'modifiers' && section.value !== 'presets') {
    return
  }
  const total = section.value === 'modifiers' ? flatModifiers.value.length : visiblePresets.value.length
  totalElements.value = total
  totalPages.value = total === 0 ? 0 : Math.ceil(total / pageSize.value)
  if (totalPages.value > 0 && page.value > totalPages.value) {
    page.value = totalPages.value
  }
})

function stepPreview(direction: number) {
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
  if (!previewCharacter.value && !previewArtist.value) {
    return
  }
  if (event.key === 'Escape') {
    previewCharacter.value = null
    previewArtist.value = null
    return
  }
  if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    event.preventDefault()
    stepPreview(event.key === 'ArrowLeft' ? -1 : 1)
  }
}

onMounted(() => {
  window.addEventListener('keydown', onPreviewKey)
  void loadLibrary()
  void reload()
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onPreviewKey)
})

function markOf(tag: string) {
  return marks.value[tag] ?? { favorite: false, categoryIds: [] as number[] }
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

function isCharacterFavorite(tag: string) {
  return favoriteCharacters.value.some((item) => item.tag === tag)
}

function toggleCharacterFavorite(character: PromptCharacter) {
  favoriteCharacters.value = isCharacterFavorite(character.tag)
    ? favoriteCharacters.value.filter((item) => item.tag !== character.tag)
    : [character, ...favoriteCharacters.value]
  persistFavoriteCharacters()
}

async function loadLibrary() {
  if (!token.value) {
    artistCategories.value = []
    favoriteCount.value = 0
    return
  }
  try {
    const library = await listArtistLibrary(token.value)
    artistCategories.value = library.categories
    favoriteCount.value = library.favoriteCount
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
  const rows = await lookupArtistMarks(token.value, artists.value.map((item) => item.tag))
  const next: Record<string, { favorite: boolean; categoryIds: number[] }> = {}
  for (const row of rows) {
    next[row.artistSlug] = { favorite: row.favorite, categoryIds: row.categoryIds }
  }
  marks.value = next
}

function rememberMark(mark: { artistSlug: string; favorite: boolean; categoryIds: number[] }) {
  marks.value = {
    ...marks.value,
    [mark.artistSlug]: { favorite: mark.favorite, categoryIds: mark.categoryIds },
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
  if (menuTag.value === artist.tag) {
    menuTag.value = null
    return
  }
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
  menuPos.value = {
    top: rect.bottom + 8,
    left: Math.max(8, Math.min(rect.right - 220, window.innerWidth - 228)),
  }
  menuTag.value = artist.tag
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

async function addCategory() {
  if (!token.value || categoryBusy.value) {
    return
  }
  categoryBusy.value = true
  try {
    await createArtistCategory(token.value, { name: categoryName.value, color: categoryColor.value })
    categoryName.value = ''
    categoryColor.value = ARTIST_CATEGORY_COLORS[artistCategories.value.length % ARTIST_CATEGORY_COLORS.length]
    await loadLibrary()
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '新增群組失敗'
  } finally {
    categoryBusy.value = false
  }
}

async function renameCategory(category: ArtistCategory, name: string) {
  if (!token.value || name.trim() === category.name) {
    return
  }
  await updateArtistCategory(token.value, category.id, { name })
  await loadLibrary()
}

async function recolorCategory(category: ArtistCategory, color: string) {
  if (!token.value || color === category.color) {
    return
  }
  await updateArtistCategory(token.value, category.id, { color })
  await loadLibrary()
}

async function removeCategory(category: ArtistCategory) {
  if (!token.value) {
    return
  }
  await deleteArtistCategory(token.value, category.id)
  await loadLibrary()
}

function weighted(tag: string, weight: number) {
  const rounded = Math.round(weight * 100) / 100
  if (Math.abs(rounded - 1) < 0.001) {
    return tag
  }
  return `(${tag}:${rounded})`
}

function artistSelected(tag: string) {
  return pickedArtists.value.some((item) => item.tag === tag)
}

function modifierSelected(tag: ModifierTag) {
  return pickedModifiers.value.some((item) => item.category === tag.category && item.tagEn === tag.tagEn)
}

function openDrawer() {
  drawerOpen.value = true
}

function toggleArtist(artist: PromptArtist) {
  if (artistSelected(artist.tag)) {
    pickedArtists.value = pickedArtists.value.filter((item) => item.tag !== artist.tag)
    return
  }
  const suggested = artist.weightSuggestion == null ? 1.15 : Number(artist.weightSuggestion)
  pickedArtists.value = [...pickedArtists.value, { tag: artist.tag, name: artist.name, weight: suggested }]
  openDrawer()
}

function nudgeArtist(tag: string, direction: number) {
  pickedArtists.value = pickedArtists.value.map((item) => {
    if (item.tag !== tag) {
      return item
    }
    const next = Math.min(2.5, Math.max(0.1, item.weight + direction * weightStep.value))
    return { ...item, weight: Math.round(next * 100) / 100 }
  })
}

function chooseCharacter(character: PromptCharacter) {
  pickedCharacter.value = pickedCharacter.value?.tag === character.tag ? null : character
  if (pickedCharacter.value) {
    openDrawer()
  }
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

function hasThumbnail(url: string | null | undefined) {
  if (!url || !url.trim()) {
    return false
  }
  return !/\/thumbs\/(?:\.webp)?$/.test(url)
}

function thumbSrc(url: string | null | undefined) {
  return resolveThumbnailUrl(url)
}

function artistPromptText(artist: PromptArtist) {
  return artist.tag.replaceAll('_', ' ')
}

async function copyArtistPrompt(artist: PromptArtist) {
  try {
    await writeClipboard(artistPromptText(artist))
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
  previewArtist.value = artist
}

async function copyCharacterText(character: PromptCharacter, mode: 'trigger' | 'all') {
  const trigger = character.trigger?.trim() || character.tag.replaceAll('_', ' ')
  const text = mode === 'trigger' ? trigger : [trigger, ...(character.tags ?? [])].filter(Boolean).join(', ')
  try {
    await writeClipboard(text)
    copiedKey.value = `${character.tag}:${mode}`
  } catch {
    copiedKey.value = `${character.tag}:${mode}-fail`
  }
  window.clearTimeout(copyTimer)
  copyTimer = window.setTimeout(() => {
    copiedKey.value = ''
  }, 1400)
}

function toggleModifier(tag: ModifierTag) {
  if (modifierSelected(tag)) {
    pickedModifiers.value = pickedModifiers.value.filter(
      (item) => !(item.category === tag.category && item.tagEn === tag.tagEn),
    )
    return
  }
  const weight = tag.defaultWeight == null ? 1 : Number(tag.defaultWeight)
  pickedModifiers.value = [
    ...pickedModifiers.value,
    { category: tag.category, tagEn: tag.tagEn, labelZh: tag.labelZh, weight },
  ]
  openDrawer()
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
  if ((id === 'fav' || id.startsWith('cat:')) && !isLoggedIn.value) {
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
  void reload()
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
        }),
        'artists',
      )
      if (token.value) {
        await refreshMarks()
      } else {
        marks.value = {}
      }
    } else if (section.value === 'characters') {
      applyServerPage(
        await listCharacters({
          q: query.value,
          series: selectedOf('copyright'),
          hairColors: selectedOf('hair_color'),
          eyeColors: selectedOf('eye_color'),
          page: page.value,
          size: pageSize.value,
        }),
        'characters',
      )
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
  void reload()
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

async function copyPrompt() {
  if (!promptText.value) {
    error.value = '尚未加入任何標籤'
    return
  }
  await navigator.clipboard.writeText(promptText.value)
  status.value = '已複製完整 Prompt'
}

function applyPreset(preset: PromptPreset) {
  const raw = preset.artistTagsJson
  if (Array.isArray(raw)) {
    pickedArtists.value = raw
      .map((item) => {
        if (!item || typeof item !== 'object') {
          return null
        }
        const row = item as { tag?: string; weight?: number }
        if (!row.tag) {
          return null
        }
        return { tag: row.tag, name: row.tag, weight: Number(row.weight ?? 1) }
      })
      .filter((item): item is PickedArtist => item !== null)
  }
  pickedCharacter.value = preset.characterTag
    ? {
        name: preset.characterTag,
        tag: preset.characterTag,
        seriesName: preset.seriesName ?? '',
        seriesTag: '',
        thumbnailUrl: '',
        trigger: preset.characterTag,
        tags: [],
        count: null,
      }
    : null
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
  openDrawer()
  status.value = `已載入「${preset.presetName}」`
}

function saveStep() {
  const step = Math.min(0.5, Math.max(0.01, weightStep.value))
  weightStep.value = Math.round(step * 100) / 100
  localStorage.setItem('genart.prompt.step', String(weightStep.value))
  settingsOpen.value = false
}

</script>

<template>
  <div class="bench">
    <header class="mast">
      <div class="nav-row">
        <RouterLink class="mark" to="/" aria-label="回館廳">
          <img :src="markCrest" alt="">
        </RouterLink>
        <RouterLink class="to-analyze" to="/analyze">圖片解析</RouterLink>
        <div class="chips" role="tablist" aria-label="提示詞分區">
          <button type="button" :class="{ on: section === 'artists' }" @click="section = 'artists'">畫師</button>
          <button type="button" :class="{ on: section === 'characters' }" @click="section = 'characters'">角色</button>
          <button type="button" :class="{ on: section === 'modifiers' }" @click="section = 'modifiers'">輔助</button>
          <button type="button" :class="{ on: section === 'presets' }" @click="section = 'presets'">模板</button>
        </div>
        <div class="nav-tools">
          <button type="button" class="gear" aria-label="設定" @click="settingsOpen = !settingsOpen">設</button>
          <div class="account">
            <button
              v-if="isLoggedIn"
              type="button"
              class="avatar"
              :aria-label="user?.name || '帳號'"
              @click="accountOpen = !accountOpen"
            >
              {{ user?.initials || '我' }}
            </button>
            <button v-else type="button" class="guest" aria-label="訪客" @click="openLogin">訪客</button>
            <div v-if="accountOpen && isLoggedIn" class="menu">
              <p>{{ user?.name }}</p>
              <button type="button" @click="logout(); accountOpen = false">登出</button>
            </div>
          </div>
        </div>
      </div>
      <form class="search" role="search" @submit.prevent="resetToFirstPage">
        <input v-model="query" type="search" placeholder="搜尋畫師 tag、角色名、作品名" />
        <button type="button" aria-label="篩選" @click="filterOpen = !filterOpen">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4 6h16M7 12h10M10 18h4" />
          </svg>
        </button>
        <div v-if="filterOpen" class="filter">
          <p>篩選</p>
          <button type="button" @click="selectChip(''); filterOpen = false">全部</button>
          <button v-if="section === 'artists' && isLoggedIn" type="button" @click="selectChip('fav'); filterOpen = false">我的收藏</button>
          <button
            v-for="category in section === 'artists' && isLoggedIn ? artistCategories : []"
            :key="category.id"
            type="button"
            @click="selectChip(`cat:${category.id}`); filterOpen = false"
          >
            {{ category.name }}
          </button>
        </div>
      </form>
    </header>

    <div class="workspace">
    <aside class="rail" aria-label="篩選">
      <div v-if="section === 'characters'" class="rail-filters">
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
      <div v-if="section === 'characters'" class="active-filters">
        <strong>{{ totalElements.toLocaleString() }} characters</strong>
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
        <button v-if="activeFacetChips.length" type="button" class="clear-all" @click="clearFacets">Clear all ✕</button>
      </div>

      <p v-if="error" class="banner">{{ error }}</p>
      <p v-else-if="status" class="banner ok">{{ status }}</p>

      <main ref="pageTop" class="board">
        <div class="pager-row">
          <div class="page-tools">
            <span>PER PAGE</span>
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
        <p v-if="loading" class="empty">正在讀取圖庫…</p>

        <div v-else-if="section === 'artists'" class="masonry">
          <article
            v-for="artist in artists"
            :key="artist.tag"
            class="card"
            :class="{ picked: artistSelected(artist.tag), 'no-thumb': !hasThumbnail(artist.thumbnailUrl) }"
          >
            <div class="frame">
              <LibraryThumb
                :src="hasThumbnail(artist.thumbnailUrl) ? thumbSrc(artist.thumbnailUrl) : ''"
                :alt="artist.name"
              >
                <div class="placeholder">
                  <strong>{{ artist.name }}</strong>
                  <span>{{ (artist.count ?? 0).toLocaleString() }} 張</span>
                </div>
              </LibraryThumb>
              <span v-if="artist.tier" class="tier">T{{ artist.tier }}</span>
              <button class="ov-full edge lower" type="button" aria-label="原圖" @click.stop="openArtistPreview(artist)">
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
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
                <button type="button" @click.stop="toggleArtist(artist)">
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
          <p v-if="artistChip === 'fav' && !artists.length" class="empty">還沒有收藏的畫師。在卡片上按 ♡ 就能加入這裡。</p>
          <p v-else-if="artistChip.startsWith('cat:') && !artists.length" class="empty">這個群組還沒有繪師。點卡片上的圓點就能加入。</p>
        </div>

        <div v-else-if="section === 'characters'" class="masonry characters">
          <article
            v-for="character in characters"
            :key="character.tag"
            class="card"
            :class="{ picked: pickedCharacter?.tag === character.tag, 'no-thumb': !hasThumbnail(character.thumbnailUrl) }"
          >
            <div class="frame">
              <LibraryThumb
                :src="hasThumbnail(character.thumbnailUrl) ? thumbSrc(character.thumbnailUrl) : ''"
                :alt="character.name"
              >
                <div class="placeholder">
                  <strong>{{ character.name }}</strong>
                  <span>{{ character.seriesName || character.seriesTag }}</span>
                  <span>{{ (character.count ?? 0).toLocaleString() }} 張</span>
                  <div class="placeholder-actions">
                    <button type="button" @click.stop="copyCharacterText(character, 'trigger')">
                      {{ copiedKey === `${character.tag}:trigger` ? '已複製' : copiedKey === `${character.tag}:trigger-fail` ? '複製失敗' : '複製 Trigger' }}
                    </button>
                    <button type="button" @click.stop="copyCharacterText(character, 'all')">
                      {{ copiedKey === `${character.tag}:all` ? '已複製' : copiedKey === `${character.tag}:all-fail` ? '複製失敗' : '複製 Trigger + tags' }}
                    </button>
                  </div>
                </div>
              </LibraryThumb>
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
                  <button type="button" @click.stop="chooseCharacter(character)">
                    {{ pickedCharacter?.tag === character.tag ? '✓ 已加入' : '加入 Prompt' }}
                  </button>
                  <button type="button" @click.stop="copyCharacterText(character, 'trigger')">
                    {{ copiedKey === `${character.tag}:trigger` ? '已複製' : copiedKey === `${character.tag}:trigger-fail` ? '複製失敗' : 'Trigger' }}
                  </button>
                  <button type="button" @click.stop="copyCharacterText(character, 'all')">
                    {{ copiedKey === `${character.tag}:all` ? '已複製' : copiedKey === `${character.tag}:all-fail` ? '複製失敗' : 'Trigger + tags' }}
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
              <button class="ov-full edge" :class="{ solo: !isLoggedIn }" type="button" aria-label="原圖" @click.stop="previewArtist = null; previewCharacter = character">
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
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
              @click="toggleModifier(row.tag)"
            >
              <strong>{{ row.tag.labelZh || row.tag.tagEn }}</strong>
              <span>{{ CATEGORY_LABEL[row.category] ?? row.category }} · {{ row.tag.tagEn }}</span>
            </button>
          </div>
          <p v-if="!pagedModifiers.length" class="empty">這個分類目前沒有輔助詞。</p>
        </div>

        <div v-else class="preset-list">
          <p v-if="!isLoggedIn" class="empty">登入後才能讀取已儲存的組合。這裡只能瀏覽與載入，不能新增、修改或刪除。</p>
          <article v-for="preset in pagedPresets" :key="preset.id" class="preset">
            <div>
              <strong>{{ preset.presetName }}</strong>
              <span>{{ preset.characterTag || '未指定角色' }}</span>
            </div>
            <button type="button" @click="applyPreset(preset)">載入</button>
          </article>
        </div>
        <div v-if="!loading" class="pager-row">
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
      </main>
    </div>
    </div>

    <button v-if="!drawerOpen" class="fab" type="button" @click="drawerOpen = true">組裝 Prompt</button>

    <div v-if="menuTag" class="pop-backdrop" @click="menuTag = null">
      <div class="folder-pop" :style="{ top: `${menuPos.top}px`, left: `${menuPos.left}px` }" @click.stop>
        <p v-if="!artistCategories.length" class="pop-empty">還沒有群組</p>
        <button
          v-for="category in artistCategories"
          :key="category.id"
          type="button"
          :class="{ on: markOf(menuTag).categoryIds.includes(category.id) }"
          @click="onToggleCategory(category.id)"
        >
          <i :style="{ background: category.color }"></i>
          <span>{{ category.name }}</span>
          <em>{{ markOf(menuTag).categoryIds.includes(category.id) ? '✓' : '' }}</em>
        </button>
        <button class="manage" type="button" @click="manageOpen = true; menuTag = null">+ Manage categories</button>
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
          <li v-for="category in artistCategories" :key="category.id">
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
    <aside v-if="drawerOpen" class="drawer" aria-label="Prompt 組裝">
      <header>
        <strong>Prompt</strong>
        <button type="button" @click="drawerOpen = false">收合</button>
      </header>
      <div class="stack">
        <section>
          <h3>畫師</h3>
          <p v-if="!pickedArtists.length" class="muted">尚未加入</p>
          <div v-for="artist in pickedArtists" :key="artist.tag" class="line">
            <span>{{ weighted(artist.tag, artist.weight) }}</span>
            <span class="nudge">
              <button type="button" @click="nudgeArtist(artist.tag, -1)">−</button>
              <button type="button" @click="nudgeArtist(artist.tag, 1)">+</button>
            </span>
          </div>
        </section>
        <section>
          <h3>角色</h3>
          <p class="muted">{{ pickedCharacter?.tag || '尚未加入' }}</p>
        </section>
        <section v-for="group in modifiersByCategory" :key="group.category">
          <h3>{{ group.label }}</h3>
          <div v-for="item in group.items" :key="item.tagEn" class="line">
            <span>{{ item.labelZh }} · {{ weighted(item.tagEn, item.weight) }}</span>
            <span class="nudge">
              <button type="button" @click="nudgeModifier(item.tagEn, item.category, -1)">−</button>
              <button type="button" @click="nudgeModifier(item.tagEn, item.category, 1)">+</button>
            </span>
          </div>
        </section>
      </div>
      <footer>
        <textarea readonly :value="promptText" placeholder="正向 Prompt 會出現在這裡"></textarea>
        <button class="copy" type="button" @click="copyPrompt">一鍵複製完整 Prompt</button>
      </footer>
    </aside>

    <div v-if="previewCharacter || previewArtist" class="sheet preview-sheet" @click.self="previewCharacter = null; previewArtist = null">
      <figure v-if="previewCharacter" class="preview" role="dialog" aria-modal="true" :aria-label="previewCharacter.name">
        <img v-if="hasThumbnail(previewCharacter.thumbnailUrl)" :src="thumbSrc(previewCharacter.thumbnailUrl)" :alt="previewCharacter.name" />
        <div v-else class="placeholder preview-placeholder">
          <strong>{{ previewCharacter.name }}</strong>
          <span>{{ previewCharacter.seriesName || previewCharacter.seriesTag }}</span>
          <span>{{ (previewCharacter.count ?? 0).toLocaleString() }} 張</span>
        </div>
        <figcaption>
          <strong>{{ previewCharacter.name }}</strong>
          <span>{{ previewCharacter.seriesName || previewCharacter.tag }}</span>
        </figcaption>
        <div class="preview-actions">
          <button type="button" @click="copyCharacterText(previewCharacter, 'trigger')">
            {{ copiedKey === `${previewCharacter.tag}:trigger` ? '已複製' : copiedKey === `${previewCharacter.tag}:trigger-fail` ? '複製失敗' : '複製 Trigger' }}
          </button>
          <button v-if="!hasThumbnail(previewCharacter.thumbnailUrl)" type="button" @click="copyCharacterText(previewCharacter, 'all')">
            {{ copiedKey === `${previewCharacter.tag}:all` ? '已複製' : copiedKey === `${previewCharacter.tag}:all-fail` ? '複製失敗' : '複製 Trigger + tags' }}
          </button>
          <button type="button" @click="chooseCharacter(previewCharacter)">
            {{ pickedCharacter?.tag === previewCharacter.tag ? '✓ 已加入' : '加入 Prompt' }}
          </button>
        </div>
      </figure>
      <figure v-else-if="previewArtist" class="preview" role="dialog" aria-modal="true" :aria-label="previewArtist.name">
        <img v-if="hasThumbnail(previewArtist.thumbnailUrl)" :src="thumbSrc(previewArtist.thumbnailUrl)" :alt="previewArtist.name" />
        <div v-else class="placeholder preview-placeholder">
          <strong>{{ previewArtist.name }}</strong>
          <span>{{ (previewArtist.count ?? 0).toLocaleString() }} 張</span>
        </div>
        <figcaption>
          <strong>{{ previewArtist.name }}</strong>
          <span>{{ artistPromptText(previewArtist) }}</span>
        </figcaption>
        <div class="preview-actions">
          <button type="button" @click="copyArtistPrompt(previewArtist)">
            {{ copiedKey === `${previewArtist.tag}:artist` ? '已複製' : copiedKey === `${previewArtist.tag}:artist-fail` ? '複製失敗' : (hasThumbnail(previewArtist.thumbnailUrl) ? '複製 Prompt' : '複製 Trigger') }}
          </button>
          <button type="button" @click="toggleArtist(previewArtist)">
            {{ artistSelected(previewArtist.tag) ? '✓ 已加入' : '加入 Prompt' }}
          </button>
        </div>
      </figure>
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
  flex-direction: column;
  height: 100svh;
  min-height: 100svh;
  background: var(--paper-cream);
  color: var(--ink-dark);
  font-family: 'Cormorant Garamond', 'Noto Serif TC', serif;
}

.mast {
  flex: none;
  padding: 16px 20px 0;
  background: transparent;
}

.nav-row {
  display: flex;
  align-items: center;
  gap: 16px;
}

.nav-tools {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-left: auto;
}

.gear {
  display: grid;
  width: 40px;
  height: 40px;
  place-items: center;
  border: 0;
  border-radius: 999px;
  background: var(--sunlight-gold);
  color: var(--ink-dark);
  font-size: 14px;
  cursor: pointer;
}

.workspace {
  display: grid;
  min-height: 0;
  flex: 1;
  grid-template-columns: 280px minmax(0, 1fr);
  gap: 20px;
  padding: 12px 20px 0;
}

.rail {
  display: flex;
  min-height: 0;
  flex-direction: column;
  align-items: stretch;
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
  width: 44px;
  min-height: 44px;
  background: transparent;
}

.mark img {
  display: block;
  width: 44px;
  height: 44px;
  object-fit: contain;
}

.rail nav {
  display: grid;
  width: 100%;
  gap: 6px;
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
  font-family: 'Microsoft JhengHei', '微軟正黑體', sans-serif;
  font-size: 15px;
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
  font-size: 16px;
  font-weight: 700;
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
  font-size: 15px;
}

.facet-option.on {
  border-color: var(--sunlight-gold);
  background: var(--sunlight-gold);
  color: var(--ink-dark);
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
  font-weight: 700;
}

.active-filters {
  display: flex;
  align-items: center;
  gap: 12px;
  margin: 0 20px 8px;
  border: 1px solid rgba(30, 36, 32, 0.16);
  border-radius: 12px;
  background: #fffdf8;
  padding: 8px 12px;
  color: var(--ink-dark);
  font-family: 'Microsoft JhengHei', '微軟正黑體', sans-serif;
  font-size: 16px;
}

.active-filters strong {
  flex: none;
  font-size: 16px;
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
  padding: 0 8px 0 18px;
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
  gap: 6px;
}

.filter button,
.menu button,
.pop button,
.preset button,
.dialog button {
  border: 0;
  border-radius: 999px;
  background: var(--paper-aged);
  padding: 8px 12px;
  text-align: left;
  cursor: pointer;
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

.avatar {
  background: var(--sunlight-gold);
  color: var(--ink-dark);
  font-weight: 650;
}

.menu {
  top: 48px;
  right: 0;
  width: 180px;
}

.to-analyze {
  flex: none;
  border-radius: 999px;
  background: var(--paper-aged);
  padding: 8px 14px;
  color: var(--ink-dark);
  font-family: 'Microsoft JhengHei', '微軟正黑體', sans-serif;
  font-size: 15px;
  text-decoration: none;
}

.to-analyze:hover {
  background: var(--sunlight-gold);
}

.chips {
  display: flex;
  min-width: 0;
  gap: 8px;
  overflow-x: auto;
}

.chips button {
  flex: none;
  border: 0;
  border-radius: 999px;
  background: var(--paper-aged);
  padding: 8px 14px;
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
  font-size: 13px;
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
  padding: 4px 6px;
  font-size: 12px;
  cursor: pointer;
}

.masonry.characters {
  gap: 8px 16px;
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
  font-size: 12px;
  line-height: 24px;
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
  display: grid;
  flex: none;
  grid-template-columns: 1fr 1fr;
  gap: 4px;
}

.ov-actions button:last-child {
  grid-column: 1 / -1;
}

.ov-actions button {
  border: 1px solid rgba(255, 255, 255, 0.9);
  border-radius: 999px;
  background: rgba(17, 17, 17, 0.28);
  padding: 0 8px;
  color: #fff;
  font-size: 12px;
  line-height: 24px;
  white-space: nowrap;
  cursor: pointer;
}

.ov-actions button:hover {
  background: #fff;
  color: #111;
}

.sheet.preview-sheet {
  background: rgba(8, 8, 8, 0.78);
}

.preview {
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
  height: min(72svh, calc(100svh - 132px));
  aspect-ratio: 297 / 445;
  object-fit: fill;
  border-radius: 12px;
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
  gap: 8px;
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

.page-tools {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--ink-dark);
  font-size: 13px;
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
  font-size: 14px;
  font-weight: 650;
}

.meta span,
.preset span,
.muted {
  color: var(--ink-muted);
  font-size: 13px;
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
  line-height: 1.1;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.cast-meta strong {
  font-size: 12px;
}

.cast-meta span {
  font-size: 11px;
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

.fab {
  position: fixed;
  right: 24px;
  bottom: 24px;
  border: 0;
  border-radius: 999px;
  background: var(--sunlight-gold);
  color: var(--ink-dark);
  padding: 14px 18px;
  cursor: pointer;
}

.drawer {
  position: fixed;
  top: 0;
  right: 0;
  z-index: 8;
  display: flex;
  width: min(380px, 100vw);
  height: 100svh;
  flex-direction: column;
  border-left: 1px solid rgba(30, 36, 32, 0.12);
  background: var(--paper-cream);
}

.drawer header,
.drawer footer {
  padding: 16px;
}

.drawer header {
  display: flex;
  justify-content: space-between;
}

.stack {
  min-height: 0;
  flex: 1;
  overflow: auto;
  padding: 0 16px;
}

.line {
  margin-bottom: 8px;
  font-size: 13px;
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

.copy {
  background: var(--sunlight-gold) !important;
  color: var(--ink-dark);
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

.empty {
  color: var(--ink-muted);
}

@media (max-width: 760px) {
  .workspace {
    grid-template-columns: 220px minmax(0, 1fr);
    gap: 12px;
    padding-right: 12px;
    padding-left: 12px;
  }

  .mast {
    padding-right: 12px;
    padding-left: 12px;
  }

  .nav-row {
    gap: 8px;
  }

  .masonry {
    grid-template-columns: repeat(auto-fill, minmax(132px, 1fr));
  }
}
</style>
