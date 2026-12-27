<script setup lang="ts">
import PromptRenamePanel from '@/components/library/PromptRenamePanel.vue'
import { useAuth } from '@/composables/useAuth'

const { isLoggedIn, isAdmin, openLogin } = useAuth()
</script>

<template>
  <section class="page-width">
    <p class="section-kicker">Library</p>
    <h1 class="section-title">我的圖庫</h1>
    <p class="section-copy">
      個人 AIGC 作品的上傳、管理與瀑布流展示已整合至
      <RouterLink to="/profile">個人主頁</RouterLink>。
    </p>

    <div v-if="!isLoggedIn" class="library-card">
      <p>請先登入，才能查看個人主頁與管理工具。</p>
      <button class="button" type="button" @click="openLogin">登入</button>
    </div>

    <div v-else class="library-card">
      <p>想管理或上傳個人作品，請前往個人主頁照片牆。</p>
      <RouterLink class="button" to="/profile">前往個人主頁</RouterLink>
    </div>

    <PromptRenamePanel v-if="isAdmin" />
  </section>
</template>

<style scoped>
.library-card {
  display: grid;
  justify-items: start;
  gap: 0.85rem;
  max-width: 32rem;
  margin-top: 1.5rem;
  padding: 1rem;
  border: 1px solid var(--color-border);
  background: var(--color-background-soft);
}

.library-card p {
  margin: 0;
}
</style>
