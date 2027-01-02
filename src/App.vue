<script setup lang="ts">
import { computed, watchEffect } from 'vue'
import { RouterView, useRoute } from 'vue-router'
import LoginModal from './components/auth/LoginModal.vue'
import AppFooter from './components/layout/AppFooter.vue'
import AppNavbar from './components/layout/AppNavbar.vue'
import MobileBottomTabBar from './components/mobile/MobileBottomTabBar.vue'

const route = useRoute()
const routeName = computed(() => (typeof route.name === 'string' ? route.name : ''))
const isConservatory = computed(() => routeName.value === 'home' || (!routeName.value && (route.path === '/' || route.path === '')))
const isHardcoverLab = computed(() => routeName.value === 'hardcover-book' || (!routeName.value && route.path === '/lab/hardcover-book'))
const isPromptBench = computed(() => {
  if (routeName.value === 'prompts' || routeName.value === 'analyze' || routeName.value === 'stroke-paint') {
    return true
  }
  return !routeName.value && (route.path === '/prompts' || route.path === '/analyze' || route.path === '/lab/stroke-paint')
})
const isBookshelf = computed(() => routeName.value === 'bookshelf-test' || (!routeName.value && route.path === '/bookshelf-test'))
const isDesk = computed(() => routeName.value === 'desk' || (!routeName.value && route.path === '/desk'))
const isMobilePage = computed(
  () => routeName.value === 'mobile-review' || routeName.value === 'mobile-todos' || route.path.startsWith('/mobile/'),
)
const isPixaiStudio = computed(() => routeName.value === 'admin-pixai' || route.path === '/admin/pixai')
const isComfyuiStudio = computed(() => routeName.value === 'admin-comfyui' || route.path === '/admin/comfyui')
const showAppChrome = computed(() => {
  if (!routeName.value) {
    return false
  }
  return !isConservatory.value && !isPromptBench.value && !isBookshelf.value && !isDesk.value && !isPixaiStudio.value && !isComfyuiStudio.value
})

watchEffect(() => {
  document.body.classList.toggle('is-bench', isPromptBench.value)
  document.body.classList.toggle('is-conservatory', isConservatory.value)
})
</script>

<template>
  <div class="app-shell" :class="{ conservatory: isConservatory, bench: isPromptBench, shelf: isBookshelf, desk: isDesk }">
    <AppNavbar v-if="showAppChrome" />
    <main class="app-main">
      <RouterView />
    </main>
    <AppFooter v-if="showAppChrome && !isHardcoverLab && !isMobilePage" />
    <MobileBottomTabBar />
    <LoginModal />
  </div>
</template>
