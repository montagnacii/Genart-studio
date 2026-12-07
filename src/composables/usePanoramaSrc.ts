import { onMounted, ref } from 'vue'

const CANDIDATES = [
  '/conservatory/library-360.png',
  '/conservatory/library-360.jpg',
  '/conservatory/library-360.jpeg',
  '/conservatory/library-360.webp',
]

const FALLBACK = '/conservatory/library-360.jpg'
const src = ref(FALLBACK)
let probe: Promise<string> | null = null

function probeUrl(url: string) {
  return new Promise<boolean>((resolve) => {
    const image = new Image()
    image.onload = () => resolve(true)
    image.onerror = () => resolve(false)
    image.src = url
  })
}

export async function resolvePanoramaSrc() {
  for (const url of CANDIDATES) {
    if (await probeUrl(url)) {
      return url
    }
  }
  return FALLBACK
}

export function usePanoramaSrc() {
  onMounted(() => {
    probe ??= resolvePanoramaSrc().then((url) => {
      src.value = url
      return url
    })
  })

  return { src }
}
