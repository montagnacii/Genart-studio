<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useAuth } from '../../composables/useAuth'
import { resolveThumbnailUrl } from '../../lib/resolveThumbnailUrl'

const props = withDefaults(defineProps<{
  extra?: { id: string; label: string }[]
  surface?: 'default' | 'glass'
}>(), {
  extra: () => [],
  surface: 'default',
})

const emit = defineEmits<{
  pick: [id: string]
}>()

const router = useRouter()
const { user, isAdmin, logout } = useAuth()
const visibleExtra = computed(() => props.extra.filter((item) => {
  if (item.id === 'about') {
    return false
  }
  if (item.id === 'contact' || item.id === 'upload') {
    return isAdmin.value
  }
  return true
}))
const isOpen = ref(false)
const rootRef = ref<HTMLElement | null>(null)
const avatarFailed = ref(false)
const avatarSrc = computed(() => (avatarFailed.value ? '' : resolveThumbnailUrl(user.value?.avatarUrl)))

watch(() => user.value?.avatarUrl, () => {
  avatarFailed.value = false
})

function closeMenu() {
  isOpen.value = false
}

function toggleMenu() {
  isOpen.value = !isOpen.value
}

function onPick(id: string) {
  closeMenu()
  emit('pick', id)
}

function onProfile() {
  closeMenu()
  void router.push('/profile')
}

function onLogout() {
  closeMenu()
  logout()
}

function onDocumentClick(event: MouseEvent) {
  if (!rootRef.value?.contains(event.target as Node)) {
    closeMenu()
  }
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    closeMenu()
  }
}

document.addEventListener('click', onDocumentClick)
document.addEventListener('keydown', onKeydown)

onUnmounted(() => {
  document.removeEventListener('click', onDocumentClick)
  document.removeEventListener('keydown', onKeydown)
})
</script>

<template>
  <div v-if="user" ref="rootRef" class="account-menu" :class="props.surface">
    <button
      class="account-button"
      type="button"
      :aria-expanded="isOpen"
      aria-haspopup="menu"
      aria-controls="account-menu"
      @click="toggleMenu"
    >
      <span class="avatar" aria-hidden="true">
        <img v-if="avatarSrc" :src="avatarSrc" alt="" @error="avatarFailed = true">
        <template v-else>{{ user.initials }}</template>
      </span>
      <span class="account-name">{{ user.name }}</span>
      <svg v-if="props.surface === 'glass'" class="chevron" viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
        <path d="M4 6.2 8 10.2 12 6.2" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
    </button>
    <div
      v-if="isOpen"
      id="account-menu"
      class="account-dropdown"
      role="menu"
    >
      <p class="dropdown-note">{{ user.label }}</p>
      <button type="button" role="menuitem" @click="onProfile">個人主頁</button>
      <button
        v-for="item in visibleExtra"
        :key="item.id"
        type="button"
        role="menuitem"
        @click="onPick(item.id)"
      >
        {{ item.label }}
      </button>
      <button type="button" role="menuitem" @click="onLogout">登出</button>
    </div>
  </div>
</template>

<style scoped>
.account-menu {
  position: relative;
}

.account-button {
  display: inline-flex;
  align-items: center;
  gap: 0.55rem;
  min-height: 2.4rem;
  padding: 0.2rem 0.55rem 0.2rem 0.25rem;
  border: 1px solid var(--color-border);
  background: transparent;
  color: var(--color-heading);
}

.account-button:hover,
.account-button:focus-visible {
  border-color: var(--color-border-hover);
}

.account-button:focus-visible {
  outline: 2px solid var(--color-accent);
  outline-offset: 2px;
}

.avatar {
  display: inline-flex;
  width: 1.9rem;
  height: 1.9rem;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  border-radius: 999px;
  background: var(--color-accent);
  color: #161616;
  font-size: 0.85rem;
}

.avatar img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.account-name {
  max-width: 8.5rem;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 0.9rem;
}

.account-dropdown {
  position: absolute;
  top: calc(100% + 8px);
  right: 0;
  z-index: 20;
  min-width: 11rem;
  padding: 8px;
  border: 1px solid var(--color-border);
  border-radius: 12px;
  background: var(--color-background-soft);
}

.glass .account-button {
  gap: 0.4rem;
  min-height: 2.15rem;
  padding: 0.15rem 0.55rem 0.15rem 0.18rem;
  border: 0;
  border-radius: 999px;
  background: var(--paper-cream);
  color: var(--ink-dark);
  font-weight: 600;
  box-shadow: 0 1px 2px rgba(15, 23, 19, 0.16);
}

.glass .account-button:hover,
.glass .account-button:focus-visible {
  border-color: transparent;
  background: var(--paper-aged);
}

.glass .account-button:focus-visible {
  outline-color: var(--sunlight-gold);
}

.glass .avatar {
  width: 1.7rem;
  height: 1.7rem;
  background: var(--sunlight-gold);
  color: var(--ink-dark);
  font-size: 0.78rem;
  font-weight: 600;
}

.glass .account-name {
  font-size: 0.92rem;
  letter-spacing: 0.04em;
}

.glass .chevron {
  flex: none;
  color: var(--ink-dark);
  opacity: 0.72;
  transition: transform 220ms cubic-bezier(0.22, 1, 0.36, 1);
}

.glass .account-button[aria-expanded='true'] .chevron {
  transform: rotate(180deg);
}

.glass .account-dropdown {
  border-color: rgba(229, 185, 107, 0.45);
  background: var(--paper-cream);
}

.glass .dropdown-note,
.glass .account-dropdown button {
  color: var(--ink-dark);
}

.dropdown-note {
  padding: 0.35rem 0.55rem 0.5rem;
  color: var(--color-text-muted);
  font-size: 0.75rem;
}

.account-dropdown button {
  display: block;
  width: 100%;
  padding: 0.5rem 0.55rem;
  border: 0;
  background: transparent;
  color: var(--color-heading);
  text-align: left;
}

.account-dropdown button:hover,
.account-dropdown button:focus-visible {
  background: rgba(196, 146, 74, 0.12);
}

.account-dropdown button:focus-visible {
  outline: 2px solid var(--color-accent);
  outline-offset: 0;
}
</style>
