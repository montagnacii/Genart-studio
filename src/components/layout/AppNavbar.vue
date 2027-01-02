<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute } from 'vue-router'
import { useAuth } from '../../composables/useAuth'
import brandLogo from '@/assets/brand-logo.png'
import AccountMenu from '../auth/AccountMenu.vue'

const navGroups = [
  { label: '待審查', items: [{ label: '導覽', to: '/about' }] },
  { label: '作品區', items: [{ label: '提示詞庫', to: '/prompts' }] },
  { label: '圖片處理', items: [{ label: '我的圖庫', to: '/library' }, { label: '圖片解析', to: '/analyze' }] },
  { label: '展示', items: [{ label: '逐筆繪製', to: '/lab/stroke-paint' }, { label: '立體精裝', to: '/lab/hardcover-book' }] },
  { label: '助手', items: [{ label: '助手一覽', to: '/assistants' }, { label: 'MuseAI', to: '/assistants#museai' }] },
  { label: '工具', items: [{ label: '記事本', to: '/notes' }] },
]

const route = useRoute()
const { isLoggedIn, isAdmin, openLogin } = useAuth()
const isMenuOpen = ref(false)
const openDropdown = ref('')
const isHome = computed(() => route.name === 'home')

function closeMenu() {
  isMenuOpen.value = false
  openDropdown.value = ''
}

function toggleDropdown(name: string) {
  openDropdown.value = openDropdown.value === name ? '' : name
}
</script>

<template>
  <header class="navbar" :class="{ overlay: isHome }">
    <div class="navbar-inner">
      <span class="panel-ticks" aria-hidden="true"></span>
      <RouterLink class="brand" to="/" aria-label="Genart-Studio" @click="closeMenu">
        <img :src="brandLogo" alt="">
      </RouterLink>

      <nav id="site-menu" class="nav-links" :class="{ open: isMenuOpen }">
        <div v-for="group in navGroups" :key="group.label" class="nav-group" :class="{ expanded: openDropdown === group.label }">
          <button class="nav-group-trigger" type="button" :aria-expanded="openDropdown === group.label" @click="toggleDropdown(group.label)">
            {{ group.label }} <span class="caret" aria-hidden="true"></span>
          </button>
          <div class="nav-dropdown">
            <RouterLink v-for="item in group.items" :key="item.to" :to="item.to" @click="closeMenu">{{ item.label }}</RouterLink>
            <RouterLink v-if="group.label === '圖片處理' && isAdmin" to="/admin/image-convert" @click="closeMenu">圖片轉換</RouterLink>
            <RouterLink v-if="group.label === '展示' && isAdmin" to="/admin/books" @click="closeMenu">3D 書籍外觀</RouterLink>
            <RouterLink v-if="group.label === '工具' && isAdmin" to="/admin/pixai" @click="closeMenu">PixAI 生圖</RouterLink>
            <RouterLink v-if="group.label === '工具' && isAdmin" to="/admin/comfyui" @click="closeMenu">ComfyUI 生圖</RouterLink>
            <RouterLink v-if="group.label === '工具' && isAdmin" to="/manga" @click="closeMenu">漫畫製作</RouterLink>
            <RouterLink v-if="group.label === '待審查' && isAdmin" to="/admin" @click="closeMenu">後台總覽</RouterLink>
            <RouterLink v-if="group.label === '待審查' && isAdmin" to="/admin/analytics" @click="closeMenu">數據分析</RouterLink>
          </div>
        </div>
      </nav>

      <div class="navbar-actions">
        <AccountMenu v-if="isLoggedIn" />
        <button
          v-else
          class="button nav-login"
          type="button"
          @click="openLogin"
        >
          登入
        </button>
        <button
          class="menu-toggle"
          type="button"
          :aria-expanded="isMenuOpen"
          aria-controls="site-menu"
          @click="isMenuOpen = !isMenuOpen"
        >
          {{ isMenuOpen ? '關閉選單' : '選單' }}
        </button>
      </div>
    </div>
  </header>
</template>

<style scoped>
.navbar {
  position: sticky;
  top: 0;
  z-index: 10;
  border-bottom: 1px solid rgba(196, 146, 74, 0.16);
  background: #090b0d;
}

.navbar.overlay {
  position: absolute;
  top: 0;
  right: 0;
  left: 0;
  border-bottom-color: transparent;
  background: transparent;
  backdrop-filter: none;
}

.navbar-inner {
  position: relative;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  width: min(var(--content-width), calc(100% - 2rem));
  margin: 0.42rem auto;
  padding: 0.42rem 0.7rem;
  border: 1px solid rgba(196, 146, 74, 0.34);
  background:
    linear-gradient(180deg, rgba(255, 255, 255, 0.04), transparent 46%),
    #101216;
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.03);
}

.panel-ticks {
  position: absolute;
  inset: -1px;
  pointer-events: none;
  background:
    linear-gradient(#e0b56a, #e0b56a) 0 0 / 11px 1.5px no-repeat,
    linear-gradient(#e0b56a, #e0b56a) 0 0 / 1.5px 11px no-repeat,
    linear-gradient(#e0b56a, #e0b56a) 100% 0 / 11px 1.5px no-repeat,
    linear-gradient(#e0b56a, #e0b56a) 100% 0 / 1.5px 11px no-repeat,
    linear-gradient(#e0b56a, #e0b56a) 0 100% / 11px 1.5px no-repeat,
    linear-gradient(#e0b56a, #e0b56a) 0 100% / 1.5px 11px no-repeat,
    linear-gradient(#e0b56a, #e0b56a) 100% 100% / 11px 1.5px no-repeat,
    linear-gradient(#e0b56a, #e0b56a) 100% 100% / 1.5px 11px no-repeat;
}

.panel-ticks::after {
  content: "";
  position: absolute;
  left: 16px;
  bottom: -1px;
  width: 36px;
  height: 1.5px;
  background: #e0b56a;
}

.brand {
  display: flex;
  align-items: center;
}

.brand img {
  display: block;
  height: 48px;
  width: auto;
}

.navbar-actions {
  display: flex;
  align-items: center;
  gap: 0.65rem;
}

.nav-login {
  min-height: 2.4rem;
  padding: 0.35rem 0.95rem;
  font-size: 0.9rem;
}

.nav-login:focus-visible,
.menu-toggle:focus-visible {
  outline: 2px solid var(--color-accent);
  outline-offset: 2px;
}

.nav-links {
  display: flex;
  gap: 0.4rem;
  align-items: center;
}

.nav-group { position: relative; }

.nav-group-trigger {
  position: relative;
  display: flex;
  gap: 0.5rem;
  align-items: center;
  padding: 0.42rem 0.62rem;
  border: 1px solid transparent;
  background: transparent;
  color: rgba(244, 241, 234, 0.72);
  letter-spacing: 0.14em;
  font-size: 0.78rem;
  cursor: pointer;
}

.caret {
  display: block;
  flex: none;
  width: 0.38rem;
  height: 0.38rem;
  border-right: 1px solid var(--color-accent);
  border-bottom: 1px solid var(--color-accent);
  transform: translateY(-1px) rotate(45deg);
}

.nav-group.expanded .caret {
  transform: translateY(2px) rotate(225deg);
}

.nav-group-trigger::after {
  content: "";
  position: absolute;
  right: 0.55rem;
  bottom: 0.22rem;
  left: 0.55rem;
  height: 1px;
  background: var(--color-accent);
  transform: scaleX(0);
  transform-origin: left center;
  transition: transform 180ms ease;
}

.nav-group-trigger:hover,
.nav-group.expanded .nav-group-trigger {
  border-color: rgba(196, 146, 74, 0.4);
  background: rgba(196, 146, 74, 0.08);
  color: var(--color-heading);
}

.nav-group-trigger:hover::after,
.nav-group.expanded .nav-group-trigger::after {
  transform: scaleX(1);
}

.nav-group-trigger:focus-visible {
  outline: 2px solid var(--color-accent);
  outline-offset: 2px;
}

.nav-dropdown {
  position: absolute;
  top: calc(100% + 0.45rem);
  left: 0;
  display: none;
  min-width: 9.4rem;
  padding: 0.35rem;
  border: 1px solid rgba(196, 146, 74, 0.38);
  border-radius: 2px;
  background: #101216;
  box-shadow: 0 0.8rem 1.8rem rgba(0, 0, 0, 0.38);
}

.nav-group:hover .nav-dropdown,
.nav-group:focus-within .nav-dropdown,
.nav-group.expanded .nav-dropdown { display: flex; flex-direction: column; }

.nav-dropdown a {
  padding: 0.48rem 0.6rem;
  border-radius: 1px;
  color: rgba(244, 241, 234, 0.78);
  letter-spacing: 0.04em;
  font-size: 0.86rem;
}

.nav-dropdown a.router-link-active,
.nav-dropdown a:hover {
  background: rgba(196, 146, 74, 0.1);
  color: var(--color-accent);
}

.brand.router-link-exact-active,
.brand:hover {
  color: var(--color-accent);
}

.navbar :deep(.account-button) {
  border-color: rgba(196, 146, 74, 0.4);
  border-radius: 2px;
  background: rgba(196, 146, 74, 0.06);
}

.navbar :deep(.account-button:hover),
.navbar :deep(.account-button:focus-visible) {
  border-color: rgba(224, 181, 106, 0.72);
  background: rgba(196, 146, 74, 0.12);
}

.navbar :deep(.avatar) {
  border-radius: 2px;
}

.navbar :deep(.account-name) {
  letter-spacing: 0.03em;
  font-size: 0.78rem;
}

.navbar :deep(.account-dropdown) {
  border-color: rgba(196, 146, 74, 0.38);
  border-radius: 2px;
  background: #101216;
}

.nav-login {
  border: 1px solid rgba(196, 146, 74, 0.4);
  border-radius: 2px;
  background: rgba(196, 146, 74, 0.06);
  letter-spacing: 0.12em;
}

.menu-toggle {
  display: none;
  padding: 0.4rem 0.7rem;
  border: 1px solid rgba(196, 146, 74, 0.4);
  border-radius: 2px;
  background: transparent;
  color: var(--color-heading);
  letter-spacing: 0.12em;
}

@media (max-width: 719px) {
  .menu-toggle {
    display: inline-flex;
    min-height: 44px;
    align-items: center;
  }

  .nav-group-trigger,
  .nav-dropdown a,
  .nav-login {
    min-height: 44px;
  }

  .nav-links {
    display: none;
    flex-direction: column;
    order: 3;
    width: 100%;
    padding-top: 0.5rem;
  }

  .nav-links.open {
    display: flex;
    padding: 0.45rem;
    border: 1px solid rgba(196, 146, 74, 0.34);
    border-radius: 2px;
    background: #101216;
  }

  .nav-group { width: 100%; }
  .nav-group-trigger { width: 100%; justify-content: space-between; text-align: left; }
  .nav-dropdown {
    position: static;
    display: none;
    margin: 0.1rem 0 0.45rem 0.7rem;
    border: 0;
    border-left: 1px solid rgba(196, 146, 74, 0.38);
    border-radius: 0;
    background: transparent;
    box-shadow: none;
  }
  .nav-group:hover .nav-dropdown,
  .nav-group:focus-within .nav-dropdown { display: none; }
  .nav-group.expanded .nav-dropdown { display: flex; }
}

@media (prefers-reduced-motion: reduce) {
  .nav-group-trigger::after,
  .caret {
    transition: none;
  }
}
</style>
