import type { ArchiveOverlay } from '@/composables/useArchive'

export type HotspotAction =
  | { kind: 'overlay'; overlay: ArchiveOverlay }
  | { kind: 'book'; bookId: string }
  | { kind: 'route'; to: string }
  | { kind: 'login' }
  | { kind: 'external-index'; href?: string }

export type SceneHotspot = {
  id: string
  titleEn: string
  titleZh: string
  blurbEn: string
  blurbZh: string
  /** Horizontal position on the equirect image, 0 left → 1 right. */
  u: number
  /** Vertical position on the equirect image, 0 top → 1 bottom. */
  v: number
  /** Disc radius in world units (sphere radius is 1). */
  hit: number
  action: HotspotAction
}
