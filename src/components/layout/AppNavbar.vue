<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute } from 'vue-router'
import { useAuth } from '../../composables/useAuth'
import brandLogo from '@/assets/brand-logo.png'
import AccountMenu from '../auth/AccountMenu.vue'

const navGroups = [
  { label: '待審查', items: [{ label: 'About', to: '/about' }, { label: 'Gallery', to: '/gallery' }] },
  { label: '作品區', items: [{ label: '提示詞庫', to: '/prompts' }, { label: '作品閱覽', to: '/works' }] },
  { label: '圖片處理', items: [{ label: '我的圖庫', to: '/library' }, { label: '圖片解析', to: '/analyze' }] },
  { label: '展示', items: [{ label: '逐筆繪製', to: '/lab/stroke-paint' }, { label: '立體精裝', to: '/lab/hardcover-book' }] },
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
      <RouterLink class="brand" to="/" aria-label="Genart-Studio" @click="closeMenu">
        <img :src="brandLogo" alt="">
      </RouterLink>

      <nav id="site-menu" class="nav-links" :class="{ open: isMenuOpen }">
        <div v-for="group in navGroups" :key="group.label" class="nav-group" :class="{ expanded: openDropdown === group.label }">
          <button class="nav-group-trigger" type="button" :aria-expanded="openDropdown === group.label" @click="toggleDropdown(group.label)">
            {{ group.label }} <span aria-hidden="true">⌄</span>
          </button>
          <div class="nav-dropdown">
            <RouterLink v-for="item in group.items" :key="item.to" :to="item.to" @click="closeMenu">{{ item.label }}</RouterLink>
            <RouterLink v-if="group.label === '圖片處理' && isAdmin" to="/admin#image-conversion" @click="closeMenu">圖片轉換</RouterLink>
            <RouterLink v-if="group.label === '待審查' && isAdmin" to="/admin" @click="closeMenu">後台管理</RouterLink>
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
  border-bottom: 1px solid var(--color-border);
  background: rgba(18, 18, 18, 0.92);
  backdrop-filter: blur(8px);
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
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  width: min(var(--content-width), calc(100% - 2rem));
  margin: 0 auto;
  padding: 0.9rem 0;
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
  display: flex;
  gap: 0.45rem;
  align-items: center;
  padding: 0.55rem 0.7rem;
  border: 0;
  background: transparent;
  color: var(--color-text);
  cursor: pointer;
}

.nav-group-trigger:hover,
.nav-group.expanded .nav-group-trigger { color: var(--color-accent); }

.nav-dropdown {
  position: absolute;
  top: calc(100% + 0.4rem);
  left: 0;
  display: none;
  min-width: 9rem;
  padding: 0.45rem;
  border: 1px solid var(--color-border);
  border-radius: 0.7rem;
  background: rgba(18, 18, 18, 0.97);
  box-shadow: 0 0.75rem 2rem rgba(0, 0, 0, 0.3);
}

.nav-group:hover .nav-dropdown,
.nav-group:focus-within .nav-dropdown,
.nav-group.expanded .nav-dropdown { display: flex; flex-direction: column; }

.nav-dropdown a {
  padding: 0.55rem 0.65rem;
  border-radius: 0.4rem;
  color: var(--color-text);
}

.nav-dropdown a.router-link-active,
.nav-dropdown a:hover,
.brand.router-link-exact-active,
.brand:hover {
  color: var(--color-accent);
}

.menu-toggle {
  display: none;
  padding: 0.4rem 0.7rem;
  border: 1px solid var(--color-border);
  background: transparent;
  color: var(--color-heading);
}

@media (max-width: 719px) {
  .menu-toggle {
    display: inline-flex;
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
    padding: 1rem;
    border: 1px solid var(--color-border);
    border-radius: 1rem;
    background: rgba(18, 18, 18, 0.95);
    backdrop-filter: blur(12px);
  }

  .nav-group { width: 100%; }
  .nav-group-trigger { width: 100%; justify-content: space-between; text-align: left; }
  .nav-dropdown {
    position: static;
    display: none;
    margin: 0.1rem 0 0.45rem 0.7rem;
    border: 0;
    border-left: 1px solid var(--color-border);
    border-radius: 0;
    background: transparent;
    box-shadow: none;
  }
  .nav-group:hover .nav-dropdown,
  .nav-group:focus-within .nav-dropdown { display: none; }
  .nav-group.expanded .nav-dropdown { display: flex; }
}
</style>
