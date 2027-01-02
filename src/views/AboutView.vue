<script setup lang="ts">
import { RouterLink } from 'vue-router'

const highlights = [
  {
    kicker: '3D Showcase',
    title: '溫室圖書館與 3D 精裝書架',
    desc: '以 Three.js 打造的 360° 全景溫室大廳、可翻頁立體精裝書與公開作品集書櫃，搭配即時光影調整與逐筆繪製實驗室。',
    to: '/',
    linkLabel: '進入溫室圖書館',
  },
  {
    kicker: 'Prompt & Analysis',
    title: '提示詞庫與圖片解析',
    desc: '整合公開畫師、角色與 10 大分類提示詞目錄（支援個人收藏、分級、抽卡與預設組合），並提供圖片生成參數解析與 Civitai 反查。',
    to: '/prompts',
    linkLabel: '瀏覽提示詞庫',
  },
  {
    kicker: 'Gallery & Publishing',
    title: '個人圖庫與作品集出版',
    desc: '支援 AIGC 作品上傳、提示詞管理、收藏與審圖流程，並可將精選作品集結成冊，公開上架至外部 3D 書櫃。',
    to: '/library',
    linkLabel: '前往我的圖庫',
  },
  {
    kicker: 'AI Studio & Automation',
    title: '生圖工作台與 Agent 協作',
    desc: '內建 PixAI 與 ComfyUI 生圖工作台、離線提示詞數據分析，並透過獨立 Agent API 與 MuseAI 串接每日主題、角色派發及協作記事本。',
    to: '/notes',
    linkLabel: '打開記事本',
  },
]

const techGroups = [
  {
    label: '前端與 3D / 行動端',
    items: ['Vue 3', 'TypeScript', 'Vite', 'Three.js', 'ECharts', 'PageFlip', 'Capacitor Android'],
  },
  {
    label: '後端與雲端部署',
    items: ['Spring Boot 3 (Java 17)', 'PostgreSQL / Neon', 'Cloudflare Workers', 'Cloudflare R2', 'Vercel', 'Render'],
  },
  {
    label: 'AI 與影像工具',
    items: ['Python / FastAPI', 'PixAI API', 'ComfyUI', 'MuseAI Agent API', 'Prompt Metadata Parser'],
  },
]
</script>

<template>
  <article class="about page-width">
    <p class="section-kicker">About</p>
    <h1 class="section-title">關於 Genart Studio</h1>
    <p class="section-copy">
      Genart Studio 是一個全端 AIGC 創作工作台與 3D 互動作品集平台，將日常生圖、提示詞整理、作品策展、數據分析與自動化 Agent 流程整合在同一個空間。
    </p>

    <section class="section about-block">
      <h2>核心功能</h2>
      <div class="feature-grid">
        <article v-for="item in highlights" :key="item.title" class="feature-card">
          <p class="card-kicker">{{ item.kicker }}</p>
          <h3>{{ item.title }}</h3>
          <p>{{ item.desc }}</p>
          <RouterLink class="card-link" :to="item.to">{{ item.linkLabel }} →</RouterLink>
        </article>
      </div>
    </section>

    <section class="section about-block">
      <h2>系統架構與技術棧</h2>
      <p class="block-intro">
        前端部署於 Vercel（並封裝 Capacitor Android 行動端審圖介面），主 API 以 Spring Boot 運行於 Render 並連接 Neon PostgreSQL 與 Cloudflare R2，公開提示詞目錄另由 Cloudflare Workers 提供邊緣快取查詢。
      </p>
      <div class="tech-groups">
        <div v-for="group in techGroups" :key="group.label" class="tech-group">
          <h3>{{ group.label }}</h3>
          <ul class="skill-list" :aria-label="group.label">
            <li v-for="skill in group.items" :key="skill">{{ skill }}</li>
          </ul>
        </div>
      </div>
    </section>

    <div class="about-actions">
      <RouterLink class="button button-secondary" to="/">回到首頁</RouterLink>
      <RouterLink class="button button-secondary" to="/bookshelf-test">預覽 3D 書櫃</RouterLink>
    </div>
  </article>
</template>

<style scoped>
.about h1 {
  font-size: clamp(2rem, 5vw, 3rem);
}

.about-block {
  margin-bottom: 2.75rem;
}

.about-block h2 {
  margin-bottom: 0.9rem;
  font-size: 1.25rem;
}

.block-intro {
  max-width: 48rem;
  margin-bottom: 1.25rem;
  color: var(--color-text-muted);
}

.feature-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(17rem, 1fr));
  gap: 1rem;
}

.feature-card {
  display: grid;
  grid-template-rows: auto auto 1fr auto;
  gap: 0.45rem;
  padding: 1.2rem 1.25rem;
  border: 1px solid var(--color-border);
  background: var(--color-background-soft);
}

.card-kicker {
  margin: 0;
  color: var(--color-accent);
  font-size: 0.72rem;
  letter-spacing: 0.14em;
  text-transform: uppercase;
}

.feature-card h3 {
  margin: 0;
  color: var(--color-heading);
  font-size: 1.05rem;
}

.feature-card p {
  margin: 0;
  color: var(--color-text-muted);
  font-size: 0.88rem;
  line-height: 1.55;
}

.card-link {
  margin-top: 0.45rem;
  color: var(--color-accent);
  font-size: 0.84rem;
  font-weight: 600;
}

.card-link:hover {
  text-decoration: underline;
}

.tech-groups {
  display: grid;
  gap: 1.25rem;
}

.tech-group h3 {
  margin: 0 0 0.55rem;
  color: var(--color-heading);
  font-size: 0.95rem;
}

.about-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
}
</style>
