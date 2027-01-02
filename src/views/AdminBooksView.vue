<script setup lang="ts">
import { RouterLink } from 'vue-router'
import AdminBookDesignPanel from '@/components/admin/AdminBookDesignPanel.vue'
</script>

<template>
  <article class="admin-subpage page-width">
    <nav class="breadcrumb" aria-label="後台導覽">
      <RouterLink to="/admin">← 返回後台總覽</RouterLink>
    </nav>
    <AdminBookDesignPanel />
  </article>
</template>

<style scoped>
.admin-subpage {
  padding-top: 1.5rem;
  padding-bottom: 3rem;
}

.breadcrumb {
  margin-bottom: 0.5rem;
}

.breadcrumb a {
  color: var(--color-accent);
  font-size: 0.88rem;
  letter-spacing: 0.04em;
}

.breadcrumb a:hover {
  text-decoration: underline;
}

.admin-subpage :deep(.book-design-panel) {
  margin-top: 0.75rem;
}
</style>
