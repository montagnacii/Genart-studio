/**
 * Measured files in public/conservatory (do not rename without updating this map).
 *
 * Front and back cover1.png  1024×1536  — one leather board (not a wraparound spread).
 * Book spine1.png            512×2048   — raised-band spine, portrait.
 * page.png                   1024×1536  — cream paper face.
 * Krea2_00019_.png           2560×1440  — shelf (unused in the single-book test).
 */
export type HardcoverMaps = {
  frontCover: string
  backCover: string
  spine: string
  pageFace: string
}

export const hardcoverAssets: HardcoverMaps = {
  frontCover: '/conservatory/books/covers/Front and back cover1.png',
  backCover: '/conservatory/books/covers/Front and back cover1.png',
  spine: '/conservatory/books/covers/Book spine1.png',
  pageFace: '/conservatory/books/pages/page.png',
}

export const hardcoverProportions = {
  coverPixelWidth: 1024,
  coverPixelHeight: 1536,
  height: 1.5,
  get width() {
    return (this.coverPixelWidth / this.coverPixelHeight) * this.height
  },
  board: 0.024,
  thickness: 0.28,
  /** How far the spine bows out past the cover joint. Keep small. */
  spineSag: 0.022,
}
