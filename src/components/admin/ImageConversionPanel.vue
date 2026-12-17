<script setup lang="ts">
import { ref } from 'vue'
import { useAuth } from '@/composables/useAuth'

const { token } = useAuth()
const files = ref<File[]>([])
const resizeEnabled = ref(false)
const maxWidth = ref('1920')
const maxHeight = ref('1080')
const quality = ref(95)
const busy = ref(false)
const notice = ref('')
const error = ref(false)

function selectFiles(event: Event) {
  const input = event.target as HTMLInputElement
  files.value = Array.from(input.files ?? []).filter((file) => file.type === 'image/png' || file.name.toLowerCase().endsWith('.png'))
  notice.value = files.value.length ? `已選擇 ${files.value.length} 張 PNG` : '請選擇 PNG 圖片'
  error.value = files.value.length === 0
}

async function convert() {
  if (!token.value || !files.value.length) return
  busy.value = true
  notice.value = '正在轉換圖片…'
  error.value = false
  const body = new FormData()
  files.value.forEach((file) => body.append('files', file))
  if (resizeEnabled.value) {
    if (maxWidth.value) body.append('maxWidth', maxWidth.value)
    if (maxHeight.value) body.append('maxHeight', maxHeight.value)
  }
  body.append('quality', String(quality.value))
  try {
    const base = (import.meta.env.VITE_JAVA_API_BASE ?? '').replace(/\/$/, '')
    const response = await fetch(`${base}/api/admin/image-conversions/png-to-jpeg`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token.value}` },
      body,
    })
    if (!response.ok) {
      const payload = await response.json().catch(() => null) as { message?: string } | null
      throw new Error(payload?.message || `轉換失敗（${response.status}）`)
    }
    const blob = await response.blob()
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'converted-images.zip'
    link.click()
    URL.revokeObjectURL(url)
    notice.value = `完成：${files.value.length} 張 JPG 已下載為 ZIP`
  } catch (cause) {
    error.value = true
    notice.value = cause instanceof Error ? cause.message : '圖片轉換失敗'
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <section id="image-conversion" class="conversion-panel">
    <p class="section-kicker">Image tools</p>
    <h2>PNG 轉 JPEG</h2>
    <p class="section-copy">批次轉換最多 50 張 PNG，透明區會填白。轉換結果會打包成 ZIP 下載。</p>
    <label class="field">
      <span>PNG 圖片</span>
      <input type="file" accept="image/png,.png" multiple @change="selectFiles">
    </label>
    <label class="check"><input v-model="resizeEnabled" type="checkbox"> 限制最大尺寸並等比例縮放</label>
    <div v-if="resizeEnabled" class="dimensions">
      <label class="field"><span>最大寬度</span><input v-model="maxWidth" type="number" min="1" max="10000" placeholder="不限"></label>
      <label class="field"><span>最大高度</span><input v-model="maxHeight" type="number" min="1" max="10000" placeholder="不限"></label>
    </div>
    <label class="field quality"><span>JPEG 品質：{{ quality }}</span><input v-model.number="quality" type="range" min="1" max="100"></label>
    <button class="button button-primary" type="button" :disabled="busy || !files.length" @click="convert">{{ busy ? '轉換中…' : '轉換並下載 ZIP' }}</button>
    <p v-if="notice" class="notice" :class="{ error }" role="status">{{ notice }}</p>
  </section>
</template>

<style scoped>
.conversion-panel { margin: 2.5rem 0; padding: clamp(1.25rem, 3vw, 2rem); border: 1px solid var(--color-border); border-radius: 1rem; background: rgba(255,255,255,0.025); }
h2 { margin: 0 0 0.55rem; color: var(--color-heading); }
.section-copy { max-width: 50rem; }
.field { display: grid; gap: 0.4rem; margin: 1rem 0; color: var(--color-heading); }
.field input:not([type="range"]) { max-width: 32rem; padding: 0.65rem; border: 1px solid var(--color-border); border-radius: 0.45rem; background: #171717; color: var(--color-text); }
.check { display: flex; gap: 0.55rem; align-items: center; margin-top: 1rem; }
.dimensions { display: flex; flex-wrap: wrap; gap: 1rem; }
.dimensions .field { flex: 1 1 12rem; }
.quality { max-width: 32rem; }
.notice { margin: 1rem 0 0; color: var(--color-accent); }
.notice.error { color: #ff9b8e; }
</style>
