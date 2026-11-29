<script setup lang="ts">
import { computed } from 'vue'
import { RouterView, useRoute } from 'vue-router'
import AccountInfoModal from './components/auth/AccountInfoModal.vue'
import AuthDevPanel from './components/auth/AuthDevPanel.vue'
import LoginModal from './components/auth/LoginModal.vue'
import AppFooter from './components/layout/AppFooter.vue'
import AppNavbar from './components/layout/AppNavbar.vue'

const route = useRoute()
const isConservatory = computed(() => route.name === 'home')
const isHardcoverLab = computed(() => route.name === 'hardcover-book')
</script>

<template>
  <div class="app-shell" :class="{ conservatory: isConservatory }">
    <AppNavbar v-if="!isConservatory" />
    <main class="app-main">
      <RouterView />
    </main>
    <AppFooter v-if="!isConservatory && !isHardcoverLab" />
    <LoginModal />
    <AccountInfoModal />
    <AuthDevPanel />
  </div>
</template>
