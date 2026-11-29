/** Leon Vasari shelf geometry: F(r), B(r), smoothstep. */

export function wrapRel(r: number, total: number) {
  const half = total / 2
  let value = r
  while (value > half) {
    value -= total
  }
  while (value <= -half) {
    value += total
  }
  return value
}

export function B(r: number) {
  if (Math.abs(r) < 1) {
    return (r + Math.sin(Math.PI * r) / Math.PI) / 2
  }
  return Math.sign(r) * 0.5
}

export function F(r: number, ws: number, d: number, gap: number) {
  return r * (ws + gap) + (d - ws + 1.6 * gap) * B(r)
}

export function smoothstep(x: number) {
  const t = Math.min(1, Math.max(0, x))
  return t * t * (3 - 2 * t)
}

export function easeOutCubic(p: number) {
  return 1 - (1 - p) ** 3
}

export function expSmooth(dt: number, k: number) {
  return 1 - Math.exp(-k * dt)
}
