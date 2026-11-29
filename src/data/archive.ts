import type { Artwork, BookCollection, DraftSheet, GenerationMeta } from '@/types/artwork'

function swatch(seed: string, title: string): string {
  const hue = [...seed].reduce((sum, char) => sum + char.charCodeAt(0), 0) % 360
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 768 1024" preserveAspectRatio="xMidYMid slice">
    <defs>
      <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="hsl(${hue},32%,28%)"/>
        <stop offset="55%" stop-color="hsl(${(hue + 38) % 360},24%,46%)"/>
        <stop offset="100%" stop-color="hsl(${(hue + 70) % 360},40%,62%)"/>
      </linearGradient>
    </defs>
    <rect width="768" height="1024" fill="url(#g)"/>
    <path d="M80 920 C220 740, 180 520, 360 430 S620 280, 680 120" fill="none" stroke="rgba(243,239,230,.35)" stroke-width="18"/>
    <circle cx="520" cy="260" r="70" fill="rgba(229,185,107,.35)"/>
    <text x="48" y="980" fill="#F3EFE6" font-size="36" font-family="Georgia, serif">${title}</text>
  </svg>`
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

function meta(
  prompt: string,
  extra: Partial<GenerationMeta> & Pick<GenerationMeta, 'model' | 'resolution'>,
): GenerationMeta {
  return {
    loras: extra.loras ?? [{ name: 'botanical-ink', weight: 0.7 }],
    positivePrompt: prompt,
    negativePrompt: extra.negativePrompt ?? 'lowres, blurry, extra fingers, watermark',
    sampler: extra.sampler ?? 'Euler a',
    steps: extra.steps ?? 28,
    cfgScale: extra.cfgScale ?? 6.5,
    seed: extra.seed ?? '428817',
    ...extra,
  }
}

export const books: BookCollection[] = [
  {
    id: 'character-archive',
    title: 'Character Archive',
    subtitle: '角色檔案',
    spineColor: '#3a2a22',
    accentColor: '#e5b96b',
    description: '溫室裡第一排角色研究：光、服飾與眼神的標本頁。',
    coverArtUrl: '',
  },
  {
    id: 'botanical-dreams',
    title: 'Botanical Dreams',
    subtitle: '植物夢境',
    spineColor: '#234233',
    accentColor: '#7a9a82',
    description: '蕨類、藤蔓與玻璃屋內的非季節開花紀錄。',
    coverArtUrl: '',
  },
  {
    id: 'visual-experiments',
    title: 'Visual Experiments',
    subtitle: '視覺實驗',
    spineColor: '#2c3340',
    accentColor: '#c9d4c4',
    description: '構圖、顆粒與曝光的工作筆記，尚未歸入正式圖鑑。',
    coverArtUrl: '',
  },
  {
    id: 'seasonal-collection',
    title: '典藏',
    subtitle: '典藏',
    spineColor: '#5c3a2e',
    accentColor: '#e6dfd1',
    description: '依節氣裝訂的短篇系列，記錄溫室一年的光線。',
    coverArtUrl: '',
  },
]

const rawArtworks: Omit<Artwork, 'imageUrl' | 'thumbnailUrl'>[] = [
  {
    id: 'ca-01',
    title: 'Sunlit Archivist / 日光管理員',
    bookId: 'character-archive',
    createdAt: '2026-03-12',
    tags: ['character', 'library', 'gold-hour'],
    meta: meta(
      'anime girl archivist in a sunlit conservatory library, warm oak shelves, ferns, glass roof godrays, ghibli warmth',
      { model: 'Anima XL', resolution: '1536x2048', seed: '11021', loras: [{ name: 'ghibli-light', weight: 0.55 }] },
    ),
    externalLinks: { pixiv: 'https://www.pixiv.net/', twitter: 'https://x.com/' },
  },
  {
    id: 'ca-02',
    title: 'Glass Roof Reader / 玻璃頂讀者',
    bookId: 'character-archive',
    createdAt: '2026-04-02',
    tags: ['character', 'reading', 'portrait'],
    meta: meta(
      'half-length portrait, reading a botanical folio, dust motes, brass reading lamp, soft film grain',
      { model: 'Illustrious', resolution: '1536x2048', sampler: 'DPM++ 2M', seed: '88210' },
    ),
  },
  {
    id: 'ca-03',
    title: 'Night Watch Botanist / 守夜植物學家',
    bookId: 'character-archive',
    createdAt: '2026-05-18',
    tags: ['character', 'night', 'coat'],
    meta: meta(
      'botanist in a long coat among moonlit glass panes, lantern, climbing ivy, quiet expression',
      { model: 'Pony', resolution: '1280x1920', cfgScale: 7, seed: '19' },
    ),
  },
  {
    id: 'ca-04',
    title: 'Ink Thumb Study / 墨色小稿',
    bookId: 'character-archive',
    createdAt: '2026-06-01',
    tags: ['character', 'sketch', 'ink'],
    meta: meta(
      'loose ink character study on cream paper, botanical margin notes, limited palette',
      { model: 'Anima XL', resolution: '1024x1536', steps: 22, seed: '33401' },
    ),
  },
  {
    id: 'bd-01',
    title: 'Fern Cathedral / 蕨類教堂',
    bookId: 'botanical-dreams',
    createdAt: '2026-02-20',
    tags: ['plants', 'architecture', 'green'],
    meta: meta(
      'towering ferns inside a stone-and-glass conservatory nave, shafts of sunlight, moss on oak',
      { model: 'Illustrious', resolution: '2048x1536', seed: '70012', loras: [{ name: 'botanical-ink', weight: 0.8 }] },
    ),
  },
  {
    id: 'bd-02',
    title: 'Night Bloom Map / 夜開花圖譜',
    bookId: 'botanical-dreams',
    createdAt: '2026-03-29',
    tags: ['plants', 'diagram', 'night'],
    meta: meta(
      'scientific botanical plate of night-blooming flowers, cream paper, handwritten latin notes',
      { model: 'Anima XL', resolution: '1536x2048', seed: '45190' },
    ),
  },
  {
    id: 'bd-03',
    title: 'Ivy Over Index / 藤覆索引',
    bookId: 'botanical-dreams',
    createdAt: '2026-07-08',
    tags: ['plants', 'books', 'overgrown'],
    meta: meta(
      'ivy swallowing a card catalog, brass drawers, scattered index cards, warm conservatory light',
      { model: 'Pony', resolution: '1536x2048', seed: '90933' },
    ),
  },
  {
    id: 'bd-04',
    title: 'Dew on Brass / 黃銅露水',
    bookId: 'botanical-dreams',
    createdAt: '2026-08-14',
    tags: ['plants', 'still-life', 'macro'],
    meta: meta(
      'macro still life, dew on a brass magnifier beside a pressed leaf, shallow depth of field',
      { model: 'Illustrious', resolution: '1536x1536', seed: '12004' },
    ),
  },
  {
    id: 've-01',
    title: 'Grain Window / 顆粒之窗',
    bookId: 'visual-experiments',
    createdAt: '2026-01-11',
    tags: ['experiment', 'grain', 'light'],
    meta: meta(
      'heavy film grain study, blown-out conservatory window, silhouettes of hanging plants',
      { model: 'Anima XL', resolution: '1920x1080', sampler: 'DDIM', seed: '77' },
    ),
  },
  {
    id: 've-02',
    title: 'Split Folio / 對頁切割',
    bookId: 'visual-experiments',
    createdAt: '2026-02-02',
    tags: ['experiment', 'layout', 'type'],
    meta: meta(
      'split composition like an open book, left ink wash plants, right typographic specimen',
      { model: 'Illustrious', resolution: '2048x1536', seed: '64002' },
    ),
  },
  {
    id: 've-03',
    title: 'Overexposed Dust / 過曝塵埃',
    bookId: 'visual-experiments',
    createdAt: '2026-09-03',
    tags: ['experiment', 'dust', 'sunbeam'],
    meta: meta(
      'overexposed sunbeam cutting through dust in a glasshouse aisle, almost abstract',
      { model: 'Pony', resolution: '1536x2048', cfgScale: 5.5, seed: '888' },
    ),
  },
  {
    id: 'sc-01',
    title: 'Equinox Shelf / 分點書架',
    bookId: 'seasonal-collection',
    createdAt: '2025-09-22',
    tags: ['season', 'autumn', 'interior'],
    meta: meta(
      'autumn equinox in the library, long shadows, dried seed pods on a shelf, amber glass',
      { model: 'Anima XL', resolution: '1536x2048', seed: '922' },
    ),
  },
  {
    id: 'sc-02',
    title: 'Solstice Steam / 至日水氣',
    bookId: 'seasonal-collection',
    createdAt: '2025-12-21',
    tags: ['season', 'winter', 'glass'],
    meta: meta(
      'winter solstice conservatory, condensation on glass, sparse blooms, cool daylight',
      { model: 'Illustrious', resolution: '1536x2048', seed: '1221' },
    ),
  },
  {
    id: 'sc-03',
    title: 'Rain Month Desk / 梅雨書桌',
    bookId: 'seasonal-collection',
    createdAt: '2026-06-10',
    tags: ['season', 'rain', 'desk'],
    meta: meta(
      'rainy season wooden desk, wet leaves stuck to a folio, muted greens, paper-colored light',
      { model: 'Pony', resolution: '1536x2048', seed: '610' },
    ),
  },
  {
    id: 'dk-01',
    title: 'Unfiled Portrait / 未歸檔肖像',
    bookId: null,
    createdAt: '2026-10-02',
    tags: ['wip', 'portrait', 'desk'],
    meta: meta(
      'unfinished portrait on cream paper, graphite and wash, paperclip in the corner',
      { model: 'Anima XL', resolution: '1024x1536', steps: 18, seed: '1002' },
    ),
  },
  {
    id: 'dk-02',
    title: 'Seed Packet Study / 種子袋小稿',
    bookId: null,
    createdAt: '2026-10-19',
    tags: ['wip', 'still-life', 'paper'],
    meta: meta(
      'seed packets and a pencil on a wooden desk, documentary still, soft overhead light',
      { model: 'Illustrious', resolution: '1536x1536', seed: '1019' },
    ),
  },
  {
    id: 'dk-03',
    title: 'Margin Doodle Vine / 欄外藤蔓',
    bookId: null,
    createdAt: '2026-11-01',
    tags: ['wip', 'doodle', 'vine'],
    meta: meta(
      'margin doodle of a vine crawling over typeset latin, sketchbook scan look',
      { model: 'Pony', resolution: '1024x1536', seed: '1101' },
    ),
  },
]

export const artworks: Artwork[] = rawArtworks.map((item) => {
  const image = swatch(item.id, item.title.split(' / ')[0] ?? item.title)
  return {
    ...item,
    imageUrl: image,
    thumbnailUrl: image,
    isFavorite: false,
  }
})

for (const book of books) {
  const cover = artworks.find((item) => item.bookId === book.id)
  book.coverArtUrl = cover?.imageUrl ?? swatch(book.id, book.title)
}

export const draftSheets: DraftSheet[] = [
  { id: 'sheet-lab', kind: 'lab', rotation: -5, offsetX: 4, offsetY: 8, zIndex: 4 },
  { id: 'sheet-dk-01', kind: 'artwork', artworkId: 'dk-01', rotation: 6, offsetX: 28, offsetY: 2, zIndex: 3 },
  { id: 'sheet-dk-02', kind: 'artwork', artworkId: 'dk-02', rotation: -3, offsetX: 50, offsetY: 10, zIndex: 2 },
  { id: 'sheet-dk-03', kind: 'artwork', artworkId: 'dk-03', rotation: 8, offsetX: 70, offsetY: 4, zIndex: 1 },
]

export const archiveCopy = {
  emblemEn: 'BOTANICAL ARCHIVE',
  emblemZh: '溫室圖書館',
  about:
    '這座溫室圖書館是 Genart Studio 的作品殼層：書是系列，紙是單件，植物是之後才會長出來的閱讀痕跡。',
  contactGithub: 'https://github.com/montagnacii/Genart-studio',
  contactEmail: 'dhjmip94510@gmail.com',
  explore:
    '這扇門通往館外的作品索引。索引還沒接上；接上之後會從這裡離開溫室。',
}
