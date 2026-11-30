export type CatalogWork = {
  file_name: string
  imageUrl: string
  source: string
  positive: string
  negative: string
  parameters: Record<string, string | number>
  error?: string
}

export type CatalogIndex = {
  image_base_url: string
  count: number
  works: CatalogWork[]
}

export const CATALOG_INDEX_URL = '/conservatory/books/demo_images/index.json'
export const INTRO_SPREAD_COUNT = 1

const BASIC_PARAM_KEYS = new Set(['Image Resolution', 'Color Mode'])

export function hasEmbeddedPrompt(work: CatalogWork) {
  if (work.positive.trim() || work.negative.trim()) {
    return true
  }
  return Object.keys(work.parameters ?? {}).some((key) => !BASIC_PARAM_KEYS.has(key))
}

export function workIndexForSpread(spread: number) {
  return spread - INTRO_SPREAD_COUNT
}

export function spreadForWorkIndex(workIndex: number) {
  return workIndex + INTRO_SPREAD_COUNT
}
