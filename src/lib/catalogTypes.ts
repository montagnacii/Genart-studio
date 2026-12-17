export const CATALOG_TYPES = [
  'camera',
  'style',
  'persona',
  'expression',
  'appearance',
  'body',
  'pose',
  'scenery',
  'clothing',
  'accessory',
] as const

export type CatalogType = (typeof CATALOG_TYPES)[number]

export const CATALOG_LABEL: Record<CatalogType, string> = {
  camera: '鏡頭視角',
  style: '畫面風格',
  persona: '人物與職業',
  expression: '表情',
  appearance: '外表',
  body: '身體',
  pose: '姿勢動作',
  scenery: '背景場景',
  clothing: '服裝',
  accessory: '配件',
}

export const CATALOG_DRAWER: Record<CatalogType, string> = {
  camera: 'camera',
  style: 'style',
  persona: 'persona',
  expression: 'expression',
  appearance: 'appearance',
  body: 'body',
  pose: 'pose',
  scenery: 'background',
  clothing: 'clothing',
  accessory: 'accessory',
}

export function isCatalogType(value: string): value is CatalogType {
  return (CATALOG_TYPES as readonly string[]).includes(value)
}
