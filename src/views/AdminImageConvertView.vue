<script setup lang="ts">
import { RouterLink } from 'vue-router'
import ImageConversionPanel from '@/components/admin/ImageConversionPanel.vue'
</script>

<template>
  <article class="admin-subpage page-width">
    <nav class="breadcrumb" aria-label="導覽">
      <RouterLink to="/library">我的圖庫</RouterLink>
      <span aria-hidden="true">/</span>
      <RouterLink to="/analyze">圖片解析</RouterLink>
      <span aria-hidden="true">/</span>
      <span>圖片轉換</span>
    </nav>
    <ImageConversionPanel />
  </article>
</template>

<style scoped>
.admin-subpage {
  padding-top: 1.5rem;
  padding-bottom: 3rem;
}

.breadcrumb {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
  margin-bottom: 0.75rem;
  color: var(--color-text-muted);
  font-size: 0.88rem;
}

.breadcrumb a {
  color: var(--color-accent);
}

.breadcrumb a:hover {
  text-decoration: underline;
}

.admin-subpage :deep(.conversion-panel) {
  margin-top: 0.75rem;
}
</style>
