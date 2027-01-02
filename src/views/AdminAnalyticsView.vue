<script setup lang="ts">
import { RouterLink } from 'vue-router'
import StatsBoard from '@/components/admin/StatsBoard.vue'
</script>

<template>
  <article class="admin-subpage page-width">
    <nav class="breadcrumb" aria-label="後台導覽">
      <RouterLink to="/admin">← 返回後台總覽</RouterLink>
    </nav>
    <header class="page-head">
      <p class="section-kicker">Analytics</p>
      <h1 class="section-title">數據分析</h1>
      <p class="section-copy">提示詞分布、熱門程度、搭配組合與標籤共現關聯分析。</p>
    </header>
    <StatsBoard />
  </article>
</template>

<style scoped>
.admin-subpage {
  padding-top: 1.5rem;
  padding-bottom: 3rem;
}

.breadcrumb {
  margin-bottom: 0.75rem;
}

.breadcrumb a {
  color: var(--color-accent);
  font-size: 0.88rem;
  letter-spacing: 0.04em;
}

.breadcrumb a:hover {
  text-decoration: underline;
}

.page-head h1 {
  font-size: clamp(1.85rem, 4.5vw, 2.6rem);
}

.admin-subpage :deep(.stats) {
  margin-top: 1.75rem;
}
</style>
