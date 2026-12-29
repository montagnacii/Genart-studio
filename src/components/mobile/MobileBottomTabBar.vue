<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { isNativeApp } from '@/auth/nativeSessionStorage'
import { useAuth } from '@/composables/useAuth'

const route = useRoute()
const { isAdmin } = useAuth()

const nativePlatform = isNativeApp()
const isMobileRoute = computed(() => route.path.startsWith('/mobile/'))
const forceVisible = computed(() => nativePlatform || isMobileRoute.value)

function isActive(prefix: string): boolean {
  return route.path === prefix || route.path.startsWith(`${prefix}/`)
}
</script>

<template>
  <nav
    class="mobile-tab-bar"
    :class="{ 'force-visible': forceVisible }"
    aria-label="手機版底部導覽"
  >
    <RouterLink
      to="/prompts"
      class="tab-item"
      :class="{ active: isActive('/prompts') }"
    >
      <svg class="tab-icon" viewBox="0 0 24 24" aria-hidden="true">
        <rect x="3" y="3" width="7" height="7" rx="1.5" />
        <rect x="14" y="3" width="7" height="7" rx="1.5" />
        <rect x="3" y="14" width="7" height="7" rx="1.5" />
        <rect x="14" y="14" width="7" height="7" rx="1.5" />
      </svg>
      <span class="tab-label">圖庫</span>
    </RouterLink>

    <RouterLink
      v-if="isAdmin"
      to="/mobile/review"
      class="tab-item"
      :class="{ active: isActive('/mobile/review') }"
    >
      <svg class="tab-icon" viewBox="0 0 24 24" aria-hidden="true">
        <rect x="3" y="4" width="18" height="16" rx="2.5" />
        <path d="m9 12 2.2 2.2L15.5 9.8" />
      </svg>
      <span class="tab-label">審圖台</span>
    </RouterLink>

    <RouterLink
      v-if="isAdmin"
      to="/mobile/todos"
      class="tab-item"
      :class="{ active: isActive('/mobile/todos') }"
    >
      <svg class="tab-icon" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M9 6h11M9 12h11M9 18h11" />
        <circle cx="4.5" cy="6" r="1.2" />
        <circle cx="4.5" cy="12" r="1.2" />
        <circle cx="4.5" cy="18" r="1.2" />
      </svg>
      <span class="tab-label">待辦</span>
    </RouterLink>

    <RouterLink
      to="/profile"
      class="tab-item"
      :class="{ active: isActive('/profile') }"
    >
      <svg class="tab-icon" viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="8" r="3.5" />
        <path d="M5 19.5a7 7 0 0 1 14 0" />
      </svg>
      <span class="tab-label">我的</span>
    </RouterLink>
  </nav>
</template>

<style scoped>
.mobile-tab-bar {
  display: none;
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 60;
  padding: 0.35rem 0.5rem calc(0.4rem + env(safe-area-inset-bottom, 0px));
  background: rgba(243, 239, 230, 0.94);
  backdrop-filter: blur(12px);
  border-top: 1px solid rgba(30, 36, 32, 0.12);
  box-shadow: 0 -6px 20px rgba(30, 36, 32, 0.08);
  align-items: center;
  justify-content: space-around;
}

.mobile-tab-bar.force-visible {
  display: flex;
}

@media (max-width: 768px) {
  .mobile-tab-bar {
    display: flex;
  }
}

.tab-item {
  flex: 1;
  min-height: 48px;
  max-width: 112px;
  border-radius: 14px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.2rem;
  text-decoration: none;
  color: var(--ink-muted, #5c665e);
  font-size: 0.72rem;
  font-weight: 600;
  transition: background-color 140ms ease, color 140ms ease;
}

.tab-icon {
  width: 20px;
  height: 20px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.9;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.tab-item.active {
  color: var(--botanical-emerald, #2d5a43);
  background: rgba(45, 90, 67, 0.11);
}

.tab-label {
  line-height: 1;
}
</style>
