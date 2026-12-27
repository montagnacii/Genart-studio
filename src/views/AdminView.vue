<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import AdminBookDesignPanel from '@/components/admin/AdminBookDesignPanel.vue'
import StatsBoard from '@/components/admin/StatsBoard.vue'
import ImageConversionPanel from '@/components/admin/ImageConversionPanel.vue'
import { useAuth } from '@/composables/useAuth'

const { token } = useAuth()
const status = ref('確認權限中')

onMounted(async () => {
  status.value = await ping()
})

function headers(): HeadersInit {
  const result: Record<string, string> = {}
  if (token.value) {
    result.Authorization = `Bearer ${token.value}`
  }
  return result
}

async function ping() {
  try {
    const response = await fetch('/api/admin/ping', { headers: headers() })
    const payload = await response.json().catch(() => null) as { success?: boolean; message?: string } | null
    return response.ok && payload?.success ? '管理入口已接通' : (payload?.message || `請求失敗（${response.status}）`)
  } catch {
    return '連不到管理服務'
  }
}
</script>

<template>
  <article class="admin page-width">
    <p class="section-kicker">Admin</p>
    <h1 class="section-title">後台</h1>
    <p class="section-copy">{{ status }}</p>
    <p class="studio-link"><RouterLink to="/admin/pixai">打開 PixAI 生圖工作台</RouterLink></p>
    <AdminBookDesignPanel />
    <ImageConversionPanel />
    <StatsBoard />
  </article>
</template>

<style scoped>
.admin h1 {
  font-size: clamp(2rem, 5vw, 3rem);
}

.studio-link {
  margin: 0.75rem 0 0;
}
</style>
