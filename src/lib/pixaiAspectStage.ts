import { openRanges, type PixaiSizeRange } from '@/lib/pixaiSizes'

export type RatioGroupKey = 'portrait' | 'landscape'

export type RatioGroup = {
  label: string
  icon: [number, number]
  main: string[]
  more: string[]
}

export const RATIO_GROUPS: Record<RatioGroupKey, RatioGroup> = {
  portrait: { label: '直式', icon: [13, 20], main: ['3:5', '2:3', '3:4', '9:16', '1:1'], more: [] },
  landscape: { label: '橫式', icon: [20, 13], main: ['5:3', '3:2', '4:3', '16:9', '1:1'], more: [] },
}

export const RATIO_GROUP_KEYS: RatioGroupKey[] = ['portrait', 'landscape']

export type CustomBounds = {
  minWidth: number
  maxWidth: number
  minHeight: number
  maxHeight: number
  step: number
}

export function groupForRatio(ratio: string): { group: RatioGroupKey; more: boolean } {
  if (RATIO_GROUPS.portrait.main.includes(ratio)) {
    return { group: 'portrait', more: false }
  }
  if (RATIO_GROUPS.landscape.main.includes(ratio)) {
    return { group: 'landscape', more: false }
  }
  return { group: 'portrait', more: false }
}

export function ratioInGroup(group: RatioGroupKey, ratio: string) {
  const item = RATIO_GROUPS[group]
  return item.main.includes(ratio) || item.more.includes(ratio)
}

export function cropLabel(width: number, height: number) {
  if (width <= 0 || height <= 0) {
    return '全身'
  }
  const aspect = width / height
  if (aspect < 0.62) {
    return '全身・長幅'
  }
  if (aspect < 0.9) {
    return '全身'
  }
  if (aspect <= 1.12) {
    return '半身'
  }
  if (aspect < 1.7) {
    return '半身・場景'
  }
  return '場景橫幅'
}

export function miniIconSize(ratio: string) {
  const [rawW, rawH] = ratio.split(':').map(Number)
  const width = rawW && rawW > 0 ? rawW : 1
  const height = rawH && rawH > 0 ? rawH : 1
  const aspect = width / height
  const maxSide = 24
  return {
    width: aspect >= 1 ? maxSide : Math.max(7, maxSide * aspect),
    height: aspect >= 1 ? Math.max(7, maxSide / aspect) : maxSide,
  }
}

export function frameSize(width: number, height: number, maxSide: number) {
  const safeW = width > 0 ? width : 3
  const safeH = height > 0 ? height : 5
  const aspect = safeW / safeH
  return {
    width: aspect >= 1 ? maxSide : maxSide * aspect,
    height: aspect >= 1 ? maxSide / aspect : maxSide,
  }
}

export function customBounds(ranges: PixaiSizeRange[]): CustomBounds {
  const open = openRanges(ranges)
  if (!open.length) {
    return { minWidth: 512, maxWidth: 2496, minHeight: 512, maxHeight: 2496, step: 16 }
  }
  return {
    minWidth: Math.min(...open.map((range) => range.minWidth)),
    maxWidth: Math.max(...open.map((range) => range.maxWidth)),
    minHeight: Math.min(...open.map((range) => range.minHeight)),
    maxHeight: Math.max(...open.map((range) => range.maxHeight)),
    step: open[0]?.step || 16,
  }
}

export function snapCustomValue(value: number, min: number, max: number, step: number) {
  const safeStep = step > 0 ? step : 16
  const clamped = Math.min(max, Math.max(min, Math.round(value)))
  let snapped = Math.round(clamped / safeStep) * safeStep
  if (snapped < min) {
    snapped = Math.ceil(min / safeStep) * safeStep
  }
  if (snapped > max) {
    snapped = Math.floor(max / safeStep) * safeStep
  }
  return snapped
}

export function orderedResolutions(choices: string[]) {
  const modelTiers = ['XL', 'L', 'M']
  const fallbackTiers = ['1k', '1.5k']
  const knownModel = choices.filter((item) => modelTiers.includes(item))
  if (knownModel.length) {
    return modelTiers.filter((item) => knownModel.includes(item))
  }
  const knownFallback = choices.filter((item) => fallbackTiers.includes(item))
  if (knownFallback.length) {
    return fallbackTiers.filter((item) => knownFallback.includes(item))
  }
  return [...choices]
}
