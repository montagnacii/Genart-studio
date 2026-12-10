<script setup lang="ts">
import { onUnmounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useArchive } from '@/composables/useArchive'
import { useAuth } from '@/composables/useAuth'
import { useEquirectLook } from '@/composables/useEquirectLook'
import { useHardcoverSession } from '@/composables/useHardcoverSession'
import wordmark from '@/assets/wordmark.png'
import AccountMenu from '../auth/AccountMenu.vue'

const router = useRouter()
const route = useRoute()
const { isLoggedIn, isAdmin, openLogin } = useAuth()
const archive = useArchive()
const hardcover = useHardcoverSession()
const { resetView } = useEquirectLook()

const pills = [
  { id: 'works', label: '提示詞庫' },
  { id: 'prompts', label: '圖片解析' },
  { id: 'lab', label: 'Brush Lab' },
] as const

type PillId = (typeof pills)[number]['id'] | 'hall'

const secondary = [
  { id: 'about', label: '關於' },
  { id: 'contact', label: '聯絡' },
  { id: 'upload', label: '上傳圖庫' },
] as const

const moreOpen = ref(false)
const moreRef = ref<HTMLElement | null>(null)

function onUpload() {
  if (!isLoggedIn.value) {
    openLogin()
    return
  }
  void router.push('/library')
}

function onSecondary(id: string) {
  moreOpen.value = false
  if (isLoggedIn.value && !isAdmin.value && (id === 'contact' || id === 'upload')) {
    return
  }
  if (id === 'about') {
    archive.openOverlay('about')
    return
  }
  if (id === 'contact') {
    archive.openOverlay('contact')
    return
  }
  onUpload()
}

function isCurrent(id: PillId) {
  if (id === 'hall') return route.name === 'home'
  if (id === 'works') return route.name === 'prompts'
  if (id === 'prompts') return route.name === 'analyze'
  return route.name === 'stroke-paint'
}

function onMoreDocumentClick(event: MouseEvent) {
  if (!moreRef.value?.contains(event.target as Node)) {
    moreOpen.value = false
  }
}

document.addEventListener('click', onMoreDocumentClick)
onUnmounted(() => {
  document.removeEventListener('click', onMoreDocumentClick)
})

function onPill(id: PillId) {
  if (id === 'hall') {
    hardcover.leaveHardcover()
    archive.closeOverlay()
    resetView()
    return
  }
  if (id === 'works') {
    archive.closeOverlay()
    void router.push('/prompts')
    return
  }
  if (id === 'prompts') {
    archive.closeOverlay()
    void router.push('/analyze')
    return
  }
  void router.push('/lab/stroke-paint')
}
</script>

<template>
  <header class="glass-nav">
    <div class="inner">
      <button class="emblem" type="button" aria-label="回到館廳" @click="onPill('hall')">
        <img class="emblem-mark" :src="wordmark" alt="GenArt Studio">
      </button>

      <nav class="pills" aria-label="溫室導覽">
        <button
          v-for="pill in pills"
          :key="pill.id"
          type="button"
          :aria-current="isCurrent(pill.id) ? 'page' : undefined"
          @click="onPill(pill.id)"
        >
          {{ pill.label }}
        </button>
      </nav>

      <div class="right">
        <button
          class="motion"
          type="button"
          :aria-pressed="archive.ambientMotion.value"
          @click="archive.ambientMotion.value = !archive.ambientMotion.value"
        >
          動效
        </button>
        <button
          class="search"
          type="button"
          aria-label="搜尋"
          :aria-expanded="archive.searchOpen.value"
          @click="archive.searchOpen.value = !archive.searchOpen.value"
        >
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
            <circle cx="7" cy="7" r="4.25" fill="none" stroke="currentColor" stroke-width="1.5" />
            <path d="M10.2 10.2 13.5 13.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
          </svg>
        </button>
        <div v-if="!isLoggedIn" ref="moreRef" class="more">
          <button
            class="search"
            type="button"
            aria-label="更多"
            aria-haspopup="menu"
            :aria-expanded="moreOpen"
            @click="moreOpen = !moreOpen"
          >
            <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
              <circle cx="3" cy="8" r="1.2" fill="currentColor" />
              <circle cx="8" cy="8" r="1.2" fill="currentColor" />
              <circle cx="13" cy="8" r="1.2" fill="currentColor" />
            </svg>
          </button>
          <div v-if="moreOpen" class="more-menu" role="menu">
            <button
              v-for="item in secondary"
              :key="item.id"
              type="button"
              role="menuitem"
              @click="onSecondary(item.id)"
            >
              {{ item.label }}
            </button>
          </div>
        </div>
        <RouterLink v-if="isAdmin" class="login" to="/admin">後台</RouterLink>
        <AccountMenu
          v-if="isLoggedIn"
          surface="glass"
          :extra="[...secondary]"
          @pick="onSecondary"
        />
        <button v-else class="login" type="button" @click="openLogin">登入</button>
      </div>
    </div>
    <div v-if="archive.searchOpen.value" class="search-bar">
      <input
        v-model="archive.searchQuery.value"
        type="search"
        placeholder="搜尋標題、prompt、LoRA…"
        @keydown.enter="archive.openOverlay('all-works')"
      >
    </div>
  </header>
</template>

<style scoped>
.glass-nav {
  position: absolute;
  top: 16px;
  left: 50%;
  z-index: 30;
  width: max-content;
  max-width: calc(100% - 32px);
  transform: translateX(-50%);
  color: var(--ink-dark);
  font-family: 'Cormorant Garamond', 'Noto Serif TC', serif;
}

.inner {
  display: flex;
  align-items: center;
  gap: 24px;
  min-height: 48px;
  padding: 8px 12px;
  border: 1px solid rgba(229, 185, 107, 0.35);
  border-radius: 999px;
  background: var(--glass-tint);
  box-shadow: 0 12px 40px rgba(15, 23, 19, 0.18);
  backdrop-filter: blur(12px);
}

.emblem {
  display: grid;
  padding: 0;
  border: 0;
  border-radius: 12px;
  background: transparent;
  cursor: pointer;
  transition: transform 300ms cubic-bezier(0.22, 1, 0.36, 1);
}

.emblem-mark {
  display: block;
  height: 46px;
  width: auto;
}

.emblem:hover {
  transform: scale(1.04);
}

.emblem:active {
  transform: scale(0.98);
}

.emblem:focus-visible {
  outline: 2px solid var(--sunlight-gold);
  outline-offset: 2px;
}

.pills,
.right {
  display: flex;
  align-items: center;
  gap: 4px;
}

.pills button,
.motion,
.login,
.search {
  border: 1px solid transparent;
  border-radius: 999px;
  background: transparent;
  color: var(--ink-dark);
  font-family: inherit;
  font-size: 14px;
  font-weight: 600;
  line-height: 20px;
  cursor: pointer;
  transition: background-color 300ms cubic-bezier(0.22, 1, 0.36, 1), border-color 300ms cubic-bezier(0.22, 1, 0.36, 1);
}

.pills button,
.motion,
.login {
  padding: 8px 12px;
}

.pills button[aria-current='page'],
.motion[aria-pressed='true'] {
  border-color: rgba(229, 185, 107, 0.7);
  background: rgba(229, 185, 107, 0.28);
}

.pills button:hover,
.motion:hover,
.login:hover,
.search:hover,
.search[aria-expanded='true'] {
  border-color: var(--sunlight-gold);
}

.search {
  display: inline-flex;
  width: 32px;
  height: 32px;
  align-items: center;
  justify-content: center;
  padding: 0;
}

.more {
  position: relative;
}

.more-menu {
  position: absolute;
  top: calc(100% + 8px);
  right: 0;
  z-index: 20;
  min-width: 9rem;
  padding: 8px;
  border: 1px solid rgba(229, 185, 107, 0.45);
  border-radius: 12px;
  background: var(--paper-cream);
}

.more-menu button {
  display: block;
  width: 100%;
  padding: 8px 12px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--ink-dark);
  font-family: inherit;
  font-size: 14px;
  font-weight: 600;
  line-height: 20px;
  text-align: left;
  cursor: pointer;
}

.more-menu button:hover {
  background: rgba(229, 185, 107, 0.28);
}

.search-bar {
  margin-top: 8px;
  padding: 8px 12px;
  border: 1px solid rgba(229, 185, 107, 0.35);
  border-radius: 16px;
  background: var(--glass-tint);
  backdrop-filter: blur(12px);
  animation: rise 500ms cubic-bezier(0.22, 1, 0.36, 1);
}

.search-bar input {
  width: 100%;
  padding: 8px 12px;
  border: 1px solid rgba(45, 90, 67, 0.2);
  border-radius: 8px;
  background: var(--paper-cream);
  color: var(--ink-dark);
  font-family: inherit;
  font-size: 14px;
  line-height: 20px;
}

@keyframes rise {
  from {
    opacity: 0;
    transform: translateY(-8px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@media (prefers-reduced-motion: reduce) {
  .search-bar {
    animation: none;
  }
}

@media (max-width: 900px) {
  .glass-nav {
    width: calc(100% - 32px);
  }

  .inner {
    flex-wrap: wrap;
    justify-content: center;
    gap: 8px;
    border-radius: 16px;
  }
}
</style>
