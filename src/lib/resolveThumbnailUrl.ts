export function resolveThumbnailUrl(url: string | null | undefined): string {
  if (!url) {
    return ''
  }
  const trimmed = url.trim()
  if (!trimmed) {
    return ''
  }
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed
  }
  if (trimmed.startsWith('/api/') || trimmed.startsWith('/files/')) {
    const base = (import.meta.env.VITE_JAVA_API_BASE ?? '').replace(/\/$/, '')
    return `${base}${trimmed}`
  }
  if (trimmed.startsWith('/conservatory/')) {
    return encodeURI(trimmed)
  }
  return trimmed
}
