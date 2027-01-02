<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { useAuth } from '@/composables/useAuth'

type AdminModuleCard = {
  kicker: string
  title: string
  desc: string
  to: string
  action: string
}

const modules: AdminModuleCard[] = [
  {
    kicker: '3D Library',
    title: '3D 書籍外觀設計',
    desc: '管理公開作品集在 3D 書櫃的外觀、封面／書脊／封底貼圖、書脊厚度與層架位置。',
    to: '/admin/books',
    action: '進入書籍外觀設計 →',
  },
  {
    kicker: 'Analytics',
    title: '數據分析（提示詞統計）',
    desc: '檢視提示詞分布曲線、長尾統計、收藏中位數散佈圖、搭配組合與標籤共現關聯。',
    to: '/admin/analytics',
    action: '進入數據分析 →',
  },
  {
    kicker: 'Image Tools',
    title: '圖片轉換（PNG 轉 JPEG）',
    desc: '批次轉換 PNG 為 JPEG 並可等比例縮放、調整壓縮品質後打包 ZIP 下載（已歸類於圖片處理區）。',
    to: '/admin/image-convert',
    action: '前往圖片轉換 →',
  },
  {
    kicker: 'Generation Studio',
    title: 'PixAI 生圖工作台',
    desc: '使用 PixAI 模型與 LoRA 參數直接生成圖片與測試提示詞。',
    to: '/admin/pixai',
    action: '打開 PixAI 工作台 →',
  },
  {
    kicker: 'Generation Studio',
    title: 'ComfyUI 生圖工作台',
    desc: '透過 ComfyUI 管線與自訂模型進行進階生圖作業。',
    to: '/admin/comfyui',
    action: '打開 ComfyUI 工作台 →',
  },
  {
    kicker: 'MOSS Manga',
    title: '漫畫製作（MOSS）',
    desc: '分鏡畫布編輯、角色外貌與服裝變種管理、編譯預覽、Excel 批次匯入與 Colab 算力佇列。',
    to: '/manga',
    action: '進入漫畫製作 →',
  },
  {
    kicker: 'MuseAI Agent',
    title: '每日角色池與排序',
    desc: '挑選並排序已驗證角色、預覽／匯出 JSON 並批次匯入 MuseAI 每日角色池。',
    to: '/admin/character-pool',
    action: '進入角色池管理 →',
  },
]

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
    <header class="admin-head">
      <p class="section-kicker">Admin</p>
      <h1 class="section-title">後台總覽</h1>
      <p class="section-copy">{{ status }}</p>
    </header>

    <section class="module-grid" aria-label="後台功能模組">
      <RouterLink
        v-for="item in modules"
        :key="item.to"
        :to="item.to"
        class="module-card"
      >
        <p class="card-kicker">{{ item.kicker }}</p>
        <h2>{{ item.title }}</h2>
        <p class="card-desc">{{ item.desc }}</p>
        <span class="card-action">{{ item.action }}</span>
      </RouterLink>
    </section>
  </article>
</template>

<style scoped>
.admin {
  padding-top: 1.5rem;
  padding-bottom: 3rem;
}

.admin-head h1 {
  font-size: clamp(2rem, 5vw, 3rem);
}

.module-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(18rem, 1fr));
  gap: 1.15rem;
  margin-top: 2rem;
}

.module-card {
  display: grid;
  grid-template-rows: auto auto 1fr auto;
  gap: 0.55rem;
  padding: 1.35rem 1.4rem;
  border: 1px solid var(--color-border);
  background: var(--color-background-soft);
  color: inherit;
  text-decoration: none;
  transition: border-color 160ms ease, background-color 160ms ease, transform 160ms ease;
}

.module-card:hover {
  border-color: rgba(229, 185, 107, 0.72);
  background: rgba(229, 185, 107, 0.06);
  transform: translateY(-2px);
}

.card-kicker {
  margin: 0;
  color: var(--color-accent);
  font-size: 0.74rem;
  letter-spacing: 0.14em;
  text-transform: uppercase;
}

.module-card h2 {
  margin: 0;
  color: var(--color-heading);
  font-size: 1.2rem;
}

.card-desc {
  margin: 0;
  color: var(--color-text-muted);
  font-size: 0.9rem;
  line-height: 1.55;
}

.card-action {
  margin-top: 0.5rem;
  color: var(--color-accent);
  font-size: 0.86rem;
  font-weight: 600;
}
</style>
