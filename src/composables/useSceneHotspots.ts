import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { sceneHotspots } from '@/data/hotspots'
import { useArchive } from '@/composables/useArchive'
import { useAuth } from '@/composables/useAuth'

const hoveredId = ref<string | null>(null)
const caption = ref({ x: 50, y: 50, visible: false })

export function useSceneHotspots() {
  const archive = useArchive()
  const { openLogin } = useAuth()
  const router = useRouter()

  const hovered = computed(
    () => sceneHotspots.find((spot) => spot.id === hoveredId.value) ?? null,
  )

  function setHovered(id: string | null) {
    hoveredId.value = id
    if (!id) {
      caption.value.visible = false
    }
  }

  function placeCaption(x: number, y: number, visible: boolean) {
    caption.value = { x, y, visible }
  }

  function activate(id: string) {
    const spot = sceneHotspots.find((entry) => entry.id === id)
    if (!spot) {
      return
    }
    const { action } = spot
    if (action.kind === 'overlay') {
      archive.openOverlay(action.overlay)
      return
    }
    if (action.kind === 'book') {
      archive.openBook(action.bookId)
      return
    }
    if (action.kind === 'route') {
      void router.push(action.to)
      return
    }
    if (action.kind === 'external-index') {
      if (action.href) {
        window.open(action.href, '_blank', 'noopener')
        return
      }
      archive.openOverlay('explore')
      return
    }
    openLogin()
  }

  return {
    sceneHotspots,
    hoveredId,
    hovered,
    caption,
    setHovered,
    placeCaption,
    activate,
  }
}
