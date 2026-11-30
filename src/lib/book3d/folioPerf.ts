const PREFIX = '[folio-perf]'

export function folioMark(label: string, extra?: Record<string, string | number | boolean>) {
  const stamp = performance.now().toFixed(1)
  if (extra) {
    console.info(PREFIX, `${stamp}ms`, label, extra)
    return
  }
  console.info(PREFIX, `${stamp}ms`, label)
}

export function folioMeasure(label: string, started: number, extra?: Record<string, string | number | boolean>) {
  const duration = performance.now() - started
  folioMark(`${label} ${duration.toFixed(1)}ms`, extra)
  return duration
}
