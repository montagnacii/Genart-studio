import { onMounted, ref } from 'vue'

const CANDIDATES = [
  '/conservatory/library-360.png',
  '/conservatory/library-360.jpg',
  '/conservatory/library-360.jpeg',
  '/conservatory/library-360.webp',
]

function probe(url: string) {
  return new Promise<boolean>((resolve) => {
    const image = new Image()
    image.onload = () => resolve(true)
    image.onerror = () => resolve(false)
    image.src = url
  })
}

export async function resolvePanoramaSrc() {
  for (const url of CANDIDATES) {
    if (await probe(url)) {
      return url
    }
  }
  return CANDIDATES[0] ?? '/conservatory/library-360.png'
}

export function usePanoramaSrc() {
  const src = ref('')

  onMounted(() => {
    void resolvePanoramaSrc().then((url) => {
      src.value = url
    })
  })

  return { src }
}
