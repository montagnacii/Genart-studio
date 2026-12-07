<script setup lang="ts">
import { computed, watchEffect } from 'vue'
import { RouterView, useRoute } from 'vue-router'
import AccountInfoModal from './components/auth/AccountInfoModal.vue'
import AuthDevPanel from './components/auth/AuthDevPanel.vue'
import LoginModal from './components/auth/LoginModal.vue'
import AppFooter from './components/layout/AppFooter.vue'
import AppNavbar from './components/layout/AppNavbar.vue'

const route = useRoute()
const isConservatory = computed(() => route.name === 'home')
const isHardcoverLab = computed(() => route.name === 'hardcover-book')
const isPromptBench = computed(() => route.name === 'prompts' || route.name === 'analyze' || route.name === 'stroke-paint')
const isBookshelf = computed(() => route.name === 'bookshelf-test')

watchEffect(() => {
  document.body.classList.toggle('is-bench', isPromptBench.value)
})
</script>

<template>
  <div class="app-shell" :class="{ conservatory: isConservatory, bench: isPromptBench, shelf: isBookshelf }">
    <AppNavbar v-if="!isConservatory && !isPromptBench && !isBookshelf" />
    <main class="app-main">
      <RouterView />
    </main>
    <AppFooter v-if="!isConservatory && !isHardcoverLab && !isPromptBench && !isBookshelf" />
    <LoginModal />
    <AccountInfoModal />
    <AuthDevPanel v-if="!isPromptBench && !isBookshelf" />
  </div>
</template>
