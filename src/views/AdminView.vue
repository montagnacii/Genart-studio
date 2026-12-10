<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useAuth } from '@/composables/useAuth'

const { token } = useAuth()
const status = ref('確認權限中')

onMounted(async () => {
  const base = (import.meta.env.VITE_JAVA_API_BASE ?? '').replace(/\/$/, '')
  try {
    const response = await fetch(`${base}/api/admin/ping`, {
      headers: token.value ? { Authorization: `Bearer ${token.value}` } : undefined,
    })
    const payload = await response.json().catch(() => null) as { success?: boolean, message?: string } | null
    status.value = response.ok && payload?.success ? '管理入口已接通' : (payload?.message || `權限確認失敗（${response.status}）`)
  } catch {
    status.value = '連不到管理服務'
  }
})
</script>

<template>
  <article class="admin page-width">
    <p class="section-kicker">Admin</p>
    <h1 class="section-title">後台</h1>
    <p class="section-copy">{{ status }}</p>
    <p class="section-copy">之後的全站管理功能會從這裡進入。目前的會員功能仍留在原本的頁面。</p>
  </article>
</template>

<style scoped>
.admin h1 {
  font-size: clamp(2rem, 5vw, 3rem);
}
</style>
