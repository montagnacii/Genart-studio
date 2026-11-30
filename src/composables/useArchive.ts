import { computed, reactive, ref } from 'vue'
import { artworks as seedArtworks, books, draftSheets } from '@/data/archive'
import type { Artwork } from '@/types/artwork'
import { SEASONAL_BOOK_ID, useHardcoverSession } from '@/composables/useHardcoverSession'

export type ArchiveOverlay =
  | 'none'
  | 'book'
  | 'artwork'
  | 'all-works'
  | 'prompt-index'
  | 'about'
  | 'contact'
  | 'explore'

const items = reactive<Artwork[]>(seedArtworks.map((item) => ({ ...item })))
const overlay = ref<ArchiveOverlay>('none')
const selectedBookId = ref<string | null>(null)
const selectedArtworkId = ref<string | null>(null)
const bookPage = ref(0)
const tagFilter = ref('')
const searchQuery = ref('')
const searchOpen = ref(false)
const ambientMotion = ref(true)
const ambientSound = ref(false)
const toast = ref('')
let toastTimer = 0

const PAGE_SIZE = 6

function showToast(message: string) {
  toast.value = message
  window.clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => {
    toast.value = ''
  }, 2200)
}

export function useArchive() {
  const selectedBook = computed(() => books.find((book) => book.id === selectedBookId.value) ?? null)
  const selectedArtwork = computed(
    () => items.find((item) => item.id === selectedArtworkId.value) ?? null,
  )

  const bookArtworks = computed(() =>
    items.filter((item) => item.bookId === selectedBookId.value),
  )

  const bookPages = computed(() => {
    const list = bookArtworks.value
    const pages: Artwork[][] = []
    for (let i = 0; i < list.length; i += PAGE_SIZE) {
      pages.push(list.slice(i, i + PAGE_SIZE))
    }
    return pages.length ? pages : [[]]
  })

  const filteredArtworks = computed(() => {
    const query = searchQuery.value.trim().toLowerCase()
    const tag = tagFilter.value.trim().toLowerCase()
    return items.filter((item) => {
      const hay = `${item.title} ${item.tags.join(' ')} ${item.meta.positivePrompt} ${item.meta.loras.map((lora) => lora.name).join(' ')}`.toLowerCase()
      const hitQuery = !query || hay.includes(query)
      const hitTag = !tag || hay.includes(tag)
      return hitQuery && hitTag
    })
  })

  const allTags = computed(() => {
    const set = new Set<string>()
    for (const item of items) {
      item.tags.forEach((tag) => set.add(tag))
      item.meta.loras.forEach((lora) => set.add(lora.name))
    }
    return [...set].sort()
  })

  function openBook(bookId: string) {
    const hardcover = useHardcoverSession()
    if (bookId === SEASONAL_BOOK_ID) {
      selectedBookId.value = bookId
      hardcover.start()
      return
    }
    hardcover.leaveHardcover()
    selectedBookId.value = bookId
    bookPage.value = 0
    const first = items.find((item) => item.bookId === bookId)
    selectedArtworkId.value = first?.id ?? null
    overlay.value = 'book'
  }

  function openArtwork(artworkId: string) {
    selectedArtworkId.value = artworkId
    overlay.value = 'artwork'
  }

  function openOverlay(next: ArchiveOverlay) {
    if (next !== 'none') {
      useHardcoverSession().leaveHardcover()
    }
    overlay.value = next
  }

  function closeOverlay() {
    const hardcover = useHardcoverSession()
    if (hardcover.phase.value !== 'idle') {
      if (hardcover.phase.value === 'closed') {
        hardcover.leaveHardcover()
        return
      }
      hardcover.closeReader()
      return
    }
    overlay.value = 'none'
  }

  function selectInBook(artworkId: string) {
    selectedArtworkId.value = artworkId
  }

  function nextPage() {
    bookPage.value = Math.min(bookPage.value + 1, bookPages.value.length - 1)
  }

  function prevPage() {
    bookPage.value = Math.max(bookPage.value - 1, 0)
  }

  function applyTag(tag: string) {
    tagFilter.value = tag
    searchOpen.value = false
    overlay.value = 'all-works'
  }

  function toggleFavorite(artworkId: string) {
    const item = items.find((entry) => entry.id === artworkId)
    if (!item) {
      return
    }
    item.isFavorite = !item.isFavorite
    showToast(item.isFavorite ? '已收藏，藤蔓會在下一輪生長' : '已取消收藏')
  }

  async function copyPrompt(text: string) {
    await navigator.clipboard.writeText(text)
    showToast('Prompt copied to clipboard')
  }

  function getArtwork(id: string | undefined) {
    return items.find((item) => item.id === id)
  }

  return {
    books,
    draftSheets,
    items,
    overlay,
    selectedBookId,
    selectedArtworkId,
    selectedBook,
    selectedArtwork,
    bookArtworks,
    bookPages,
    bookPage,
    tagFilter,
    searchQuery,
    searchOpen,
    ambientMotion,
    ambientSound,
    toast,
    filteredArtworks,
    allTags,
    openBook,
    openArtwork,
    openOverlay,
    closeOverlay,
    selectInBook,
    nextPage,
    prevPage,
    applyTag,
    toggleFavorite,
    copyPrompt,
    getArtwork,
    showToast,
  }
}
