export const PRESET_PIXELS: Record<string, Record<string, { width: number; height: number }>> = {
  '1k': {
    '1:1': { width: 1024, height: 1024 },
    '2:3': { width: 848, height: 1280 },
    '3:2': { width: 1280, height: 848 },
    '3:4': { width: 864, height: 1152 },
    '4:3': { width: 1152, height: 864 },
    '3:5': { width: 768, height: 1280 },
    '5:3': { width: 1280, height: 768 },
    '9:16': { width: 720, height: 1280 },
    '16:9': { width: 1280, height: 720 },
    '1:3': { width: 512, height: 1536 },
    '3:1': { width: 1536, height: 512 },
  },
  '1.5k': {
    '1:1': { width: 1536, height: 1536 },
    '2:3': { width: 1024, height: 1536 },
    '3:2': { width: 1536, height: 1024 },
    '3:4': { width: 1152, height: 1536 },
    '4:3': { width: 1536, height: 1152 },
    '3:5': { width: 912, height: 1536 },
    '5:3': { width: 1536, height: 912 },
    '9:16': { width: 864, height: 1536 },
    '16:9': { width: 1536, height: 864 },
    '1:3': { width: 512, height: 1536 },
    '3:1': { width: 1536, height: 512 },
  },
}

export type SizePixels = {
  width: number
  height: number
}

export type PixaiSizePreset = {
  id: string | null
  width: number
  height: number
  ratioLabel: string | null
  accessStatus: string | null
  requiredMembershipTier?: number
}

export type PixaiSizeRange = {
  name: string | null
  minWidth: number
  maxWidth: number
  minHeight: number
  maxHeight: number
  step: number
  accessStatus: string | null
  requiredMembershipTier?: number
  presets: PixaiSizePreset[]
}

export function presetPixels(aspectRatio: string, size: string) {
  return PRESET_PIXELS[size]?.[aspectRatio] ?? null
}

export function formatPixels(width: number, height: number) {
  return `${width}×${height}`
}

export function invertRatio(ratio: string) {
  const [left, right] = ratio.split(':')
  if (!left || !right) {
    return null
  }
  return `${right}:${left}`
}

export function legacySizeForRange(size: string) {
  return size === 'M' || size === '1k' ? '1k' : '1.5k'
}

export function openRanges(ranges: PixaiSizeRange[]) {
  return ranges.filter((range) => range.accessStatus !== 'membership_required' && range.step > 0)
}

export function findRange(ranges: PixaiSizeRange[], name: string) {
  return ranges.find((range) => range.name === name) ?? null
}

export function fitsRange(range: PixaiSizeRange, width: number, height: number) {
  if (range.accessStatus === 'membership_required' || range.step <= 0) {
    return false
  }
  return width >= range.minWidth
    && width <= range.maxWidth
    && height >= range.minHeight
    && height <= range.maxHeight
    && width % range.step === 0
    && height % range.step === 0
}

export function fitsCustomSize(ranges: PixaiSizeRange[], width: number, height: number) {
  return openRanges(ranges).some((range) => fitsRange(range, width, height))
}

export function findPresetPixels(range: PixaiSizeRange | null, ratio: string): SizePixels | null {
  if (!range) {
    return null
  }
  const direct = range.presets.find((preset) => (
    preset.ratioLabel === ratio && preset.accessStatus !== 'membership_required'
  ))
  if (direct) {
    return { width: direct.width, height: direct.height }
  }
  const inverted = invertRatio(ratio)
  if (!inverted || inverted === ratio) {
    return null
  }
  const swapped = range.presets.find((preset) => (
    preset.ratioLabel === inverted && preset.accessStatus !== 'membership_required'
  ))
  if (!swapped) {
    return null
  }
  const pixels = { width: swapped.height, height: swapped.width }
  return fitsRange(range, pixels.width, pixels.height) ? pixels : null
}

export function resolvePresetPixels(
  ranges: PixaiSizeRange[],
  ratio: string,
  size: string,
): SizePixels | null {
  const fromConfig = findPresetPixels(findRange(ranges, size), ratio)
  if (fromConfig) {
    return fromConfig
  }
  return presetPixels(ratio, legacySizeForRange(size))
}

export function preferredRangeName(ranges: PixaiSizeRange[], savedSize: string) {
  const names = openRanges(ranges).map((range) => range.name).filter((name): name is string => Boolean(name))
  if (savedSize && names.includes(savedSize)) {
    return savedSize
  }
  if (names.includes('XL')) {
    return 'XL'
  }
  if ((savedSize === '1.5k' || savedSize === 'L') && names.includes('L')) {
    return 'L'
  }
  if ((savedSize === '1k' || savedSize === 'M') && names.includes('M')) {
    return 'M'
  }
  if (names.includes('L')) {
    return 'L'
  }
  if (names.includes('M')) {
    return 'M'
  }
  return names[0] ?? '1.5k'
}

export function ratioChoices(ranges: PixaiSizeRange[], size: string, fallbackRatios: string[]) {
  const range = findRange(ranges, size)
  const extras = range?.presets
    .map((preset) => preset.ratioLabel)
    .filter((label): label is string => Boolean(label)) ?? []
  const ratios = [...fallbackRatios]
  for (const ratio of extras) {
    if (!ratios.includes(ratio)) {
      ratios.push(ratio)
    }
    const inverted = invertRatio(ratio)
    if (inverted && inverted !== ratio && !ratios.includes(inverted) && findPresetPixels(range, inverted)) {
      ratios.push(inverted)
    }
  }
  return ratios
}

export function customSizeHint(ranges: PixaiSizeRange[]) {
  const open = openRanges(ranges)
  if (!open.length) {
    return '這個模型目前沒有可用的自訂尺寸範圍。'
  }
  const step = open[0]?.step ?? 16
  const minW = Math.min(...open.map((range) => range.minWidth))
  const maxW = Math.max(...open.map((range) => range.maxWidth))
  const minH = Math.min(...open.map((range) => range.minHeight))
  const maxH = Math.max(...open.map((range) => range.maxHeight))
  return `寬 ${minW}–${maxW}、高 ${minH}–${maxH}，需為 ${step} 的倍數。`
}
