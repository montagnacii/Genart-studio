export type StrokePayload = {
  d: string
  stroke: string
  width: number
  opacity: number
  start: number
  dur: number
  blend?: string
  sharp?: boolean
  stage?: string
  nx?: number
  ny?: number
}

export type ParsedStroke = StrokePayload & {
  x0: number
  y0: number
  cx: number
  cy: number
  x1: number
  y1: number
}

export type StrokePaintResponse = {
  width: number
  height: number
  ground: string
  duration: number
  strokeCount?: number
  image: string
  strokes: StrokePayload[]
}
