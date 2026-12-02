<script setup lang="ts">
import { useRouter } from 'vue-router'
import { useArchive } from '@/composables/useArchive'
import { useAuth } from '@/composables/useAuth'
import { useEquirectLook } from '@/composables/useEquirectLook'
import { useHardcoverSession } from '@/composables/useHardcoverSession'
import { archiveCopy } from '@/data/archive'
import AccountMenu from '../auth/AccountMenu.vue'

const router = useRouter()
const { isLoggedIn, openLogin } = useAuth()
const archive = useArchive()
const hardcover = useHardcoverSession()
const { resetView } = useEquirectLook()

const pills = [
  { id: 'hall', label: 'Library Hall', zh: '館廳' },
  { id: 'works', label: '作品閱覽', zh: 'All Works' },
  { id: 'prompts', label: '圖片解析', zh: 'Analyze' },
  { id: 'lab', label: 'Brush Lab', zh: '逐筆繪製' },
] as const

function onUpload() {
  if (!isLoggedIn.value) {
    openLogin()
    return
  }
  void router.push('/library')
}

function onPill(id: (typeof pills)[number]['id']) {
  if (id === 'hall') {
    hardcover.leaveHardcover()
    archive.closeOverlay()
    resetView()
    return
  }
  if (id === 'works') {
    archive.openOverlay('all-works')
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
      <button class="emblem" type="button" @click="onPill('hall')">
        <span class="en">{{ archiveCopy.emblemEn }}</span>
        <span class="zh">{{ archiveCopy.emblemZh }}</span>
      </button>

      <nav class="pills" aria-label="溫室導覽">
        <button v-for="pill in pills" :key="pill.id" type="button" @click="onPill(pill.id)">
          <strong>{{ pill.label }}</strong>
          <span>{{ pill.zh }}</span>
        </button>
        <button class="search" type="button" @click="archive.searchOpen.value = !archive.searchOpen.value">
          搜尋
        </button>
      </nav>

      <div class="right">
        <button
          class="icon"
          type="button"
          :aria-pressed="archive.ambientMotion.value"
          @click="archive.ambientMotion.value = !archive.ambientMotion.value"
        >
          {{ archive.ambientMotion.value ? '動效開' : '動效關' }}
        </button>
        <button class="plaque" type="button" @click="archive.openOverlay('about')">About 關於</button>
        <button class="plaque" type="button" @click="archive.openOverlay('contact')">Contact 聯絡</button>
        <button class="admin" type="button" @click="onUpload">Archive Admin / Upload</button>
        <AccountMenu v-if="isLoggedIn" />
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
  top: 20px;
  left: 50%;
  z-index: 30;
  width: min(1280px, calc(100% - 1.5rem));
  transform: translateX(-50%);
  color: var(--ink-dark);
  font-family: Inter, 'Noto Sans TC', sans-serif;
}

.inner {
  display: grid;
  grid-template-columns: minmax(8rem, auto) 1fr auto;
  gap: 0.75rem;
  align-items: center;
  min-height: 64px;
  padding: 0.4rem 0.7rem;
  border: 1px solid rgba(229, 185, 107, 0.35);
  background: var(--glass-tint);
  box-shadow: 0 12px 40px rgba(15, 23, 19, 0.18);
  backdrop-filter: blur(12px);
}

.emblem {
  display: grid;
  border: 0;
  background: transparent;
  color: inherit;
  text-align: left;
  cursor: pointer;
}

.emblem .en {
  font-family: 'Cormorant Garamond', 'Noto Serif TC', serif;
  font-size: 0.78rem;
  font-weight: 700;
  letter-spacing: 0.14em;
}

.emblem .zh {
  color: var(--ink-muted);
  font-size: 0.72rem;
}

.pills {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.35rem;
}

.pills button {
  display: grid;
  padding: 0.25rem 0.55rem;
  border: 1px solid transparent;
  background: rgba(243, 239, 230, 0.4);
  color: var(--ink-dark);
  cursor: pointer;
}

.pills button strong {
  font-size: 0.72rem;
  font-weight: 600;
}

.pills button span {
  color: var(--ink-muted);
  font-size: 0.62rem;
}

.pills button:hover,
.search:hover {
  border-color: var(--sunlight-gold);
}

.right {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 0.35rem;
}

.icon,
.plaque,
.admin,
.login {
  min-height: 2rem;
  padding: 0.2rem 0.55rem;
  border: 1px solid rgba(45, 90, 67, 0.25);
  background: rgba(229, 185, 107, 0.12);
  color: var(--ink-dark);
  font-size: 0.72rem;
  cursor: pointer;
}

.admin {
  border-color: var(--sunlight-gold);
}

.search-bar {
  margin-top: 0.4rem;
  padding: 0.4rem 0.6rem;
  background: var(--glass-tint);
  backdrop-filter: blur(12px);
}

.search-bar input {
  width: 100%;
  padding: 0.45rem 0.6rem;
  border: 1px solid rgba(45, 90, 67, 0.2);
  background: var(--paper-cream);
  color: var(--ink-dark);
}

@media (max-width: 900px) {
  .inner {
    grid-template-columns: 1fr;
  }

  .pills,
  .right {
    justify-content: flex-start;
  }
}
</style>
