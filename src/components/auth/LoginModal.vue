<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref, watch } from 'vue'
import { useAuth } from '../../composables/useAuth'

const { isLoginOpen, closeLogin, login, register, loginWithGoogle } = useAuth()

const googleClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim() ?? ''
const googleButtonRef = ref<HTMLElement | null>(null)

const dialogRef = ref<HTMLElement | null>(null)
const usernameInput = ref<HTMLInputElement | null>(null)
const mode = ref<'login' | 'register'>('login')
const username = ref('')
const password = ref('')
const showPassword = ref(false)
const usernameError = ref('')
const passwordError = ref('')
const formError = ref('')
const isSubmitting = ref(false)
const previouslyFocused = ref<HTMLElement | null>(null)
const submitLabel = computed(() => {
  if (isSubmitting.value) {
    return mode.value === 'login' ? '登入中…' : '註冊中…'
  }
  return mode.value === 'login' ? '登入' : '建立帳號'
})

function resetForm() {
  mode.value = 'login'
  username.value = ''
  password.value = ''
  showPassword.value = false
  usernameError.value = ''
  passwordError.value = ''
  formError.value = ''
  isSubmitting.value = false
}

function validate(): boolean {
  usernameError.value = ''
  passwordError.value = ''
  formError.value = ''

  const trimmedUsername = username.value.trim()

  if (!trimmedUsername) {
    usernameError.value = '請輸入帳號。'
  } else if (trimmedUsername.length < 3 || trimmedUsername.length > 50) {
    usernameError.value = '帳號長度需介於 3 到 50。'
  }

  if (!password.value) {
    passwordError.value = '請輸入密碼。'
  } else if (password.value.length < 8) {
    passwordError.value = '密碼至少需要 8 個字元。'
  }

  return !usernameError.value && !passwordError.value
}

async function onSubmit() {
  if (isSubmitting.value || !validate()) {
    return
  }

  isSubmitting.value = true

  try {
    const account = username.value.trim()
    if (mode.value === 'register') {
      await register(account, password.value)
    } else {
      await login(account, password.value)
    }
    resetForm()
  } catch (error) {
    formError.value = error instanceof Error ? error.message : '登入失敗，請再試一次。'
  } finally {
    isSubmitting.value = false
  }
}

function toggleMode() {
  if (isSubmitting.value) {
    return
  }
  mode.value = mode.value === 'login' ? 'register' : 'login'
  usernameError.value = ''
  passwordError.value = ''
  formError.value = ''
}

type GoogleCredentialResponse = { credential?: string }

interface GoogleIdentity {
  accounts: {
    id: {
      initialize(config: {
        client_id: string
        callback: (response: GoogleCredentialResponse) => void
      }): void
      renderButton(parent: HTMLElement, options: Record<string, string | number>): void
    }
  }
}

declare global {
  interface Window {
    google?: GoogleIdentity
  }
}

function loadGoogleScript(): Promise<void> {
  if (window.google?.accounts?.id) {
    return Promise.resolve()
  }

  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-google-gsi]')
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true })
      existing.addEventListener('error', () => reject(new Error('無法載入 Google 登入')), { once: true })
      return
    }

    const script = document.createElement('script')
    script.src = 'https://accounts.google.com/gsi/client'
    script.async = true
    script.dataset.googleGsi = 'true'
    script.onload = () => resolve()
    script.onerror = () => reject(new Error('無法載入 Google 登入'))
    document.head.appendChild(script)
  })
}

async function renderGoogleButton() {
  if (!googleClientId || !googleButtonRef.value) {
    return
  }

  await loadGoogleScript()
  const identity = window.google?.accounts?.id
  if (!identity || !googleButtonRef.value) {
    return
  }

  googleButtonRef.value.replaceChildren()
  identity.initialize({
    client_id: googleClientId,
    callback: (response) => {
      void onGoogleCredential(response.credential)
    },
  })
  identity.renderButton(googleButtonRef.value, {
    theme: 'outline',
    size: 'large',
    text: 'continue_with',
    shape: 'rectangular',
    width: 320,
  })
}

async function onGoogleCredential(idToken: string | undefined) {
  if (!idToken || isSubmitting.value) {
    formError.value = 'Google 沒有回傳登入憑證。'
    return
  }

  isSubmitting.value = true
  formError.value = ''
  try {
    await loginWithGoogle(idToken)
    resetForm()
  } catch (error) {
    formError.value = error instanceof Error ? error.message : 'Google 登入失敗，請再試一次。'
  } finally {
    isSubmitting.value = false
  }
}

function requestClose() {
  if (isSubmitting.value) {
    return
  }

  closeLogin()
}

function onKeydown(event: KeyboardEvent) {
  if (!isLoginOpen.value) {
    return
  }

  if (event.key === 'Escape') {
    event.preventDefault()
    requestClose()
    return
  }

  if (event.key !== 'Tab' || !dialogRef.value) {
    return
  }

  const focusable = dialogRef.value.querySelectorAll<HTMLElement>(
    'button:not([disabled]), input:not([disabled]), [href], [tabindex]:not([tabindex="-1"])',
  )

  const first = focusable.item(0)
  const last = focusable.item(focusable.length - 1)

  if (!first || !last) {
    return
  }

  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault()
    last.focus()
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault()
    first.focus()
  }
}

watch(isLoginOpen, async (open) => {
  if (open) {
    previouslyFocused.value = document.activeElement instanceof HTMLElement ? document.activeElement : null
    document.body.style.overflow = 'hidden'
    document.addEventListener('keydown', onKeydown)
    await nextTick()
    usernameInput.value?.focus()
    try {
      await renderGoogleButton()
    } catch (error) {
      formError.value = error instanceof Error ? error.message : '無法載入 Google 登入'
    }
    return
  }

  document.body.style.overflow = ''
  document.removeEventListener('keydown', onKeydown)
  previouslyFocused.value?.focus()
  resetForm()
})

onUnmounted(() => {
  document.body.style.overflow = ''
  document.removeEventListener('keydown', onKeydown)
})
</script>

<template>
  <Teleport to="body">
    <div
      v-if="isLoginOpen"
      class="modal-overlay"
      @click.self="requestClose"
    >
      <div
        ref="dialogRef"
        class="modal-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="login-title"
        aria-describedby="login-note"
      >
        <div class="modal-header">
          <h2 id="login-title">{{ mode === 'login' ? '登入' : '註冊' }}</h2>
          <button
            class="icon-button"
            type="button"
            :disabled="isSubmitting"
            aria-label="關閉登入視窗"
            @click="requestClose"
          >
            關閉
          </button>
        </div>

        <p id="login-note" class="placeholder-note">
          {{ mode === 'login' ? '使用已註冊的帳號登入。' : '註冊成功後會直接登入。' }}
        </p>

        <form class="login-form" @submit.prevent="onSubmit">
          <label class="field">
            <span>帳號</span>
            <input
              ref="usernameInput"
              v-model="username"
              type="text"
              name="username"
              autocomplete="username"
              :disabled="isSubmitting"
              :aria-invalid="Boolean(usernameError)"
              :aria-describedby="usernameError ? 'username-error' : undefined"
            >
            <span v-if="usernameError" id="username-error" class="field-error">{{ usernameError }}</span>
          </label>

          <label class="field">
            <span>密碼</span>
            <span class="password-row">
              <input
                v-model="password"
                :type="showPassword ? 'text' : 'password'"
                name="password"
                :autocomplete="mode === 'login' ? 'current-password' : 'new-password'"
                :disabled="isSubmitting"
                :aria-invalid="Boolean(passwordError)"
                :aria-describedby="passwordError ? 'password-error' : undefined"
              >
              <button
                class="button button-secondary password-toggle"
                type="button"
                :disabled="isSubmitting"
                :aria-pressed="showPassword"
                @click="showPassword = !showPassword"
              >
                {{ showPassword ? '隱藏' : '顯示' }}
              </button>
            </span>
            <span v-if="passwordError" id="password-error" class="field-error">{{ passwordError }}</span>
          </label>

          <p v-if="formError" class="field-error" role="alert">{{ formError }}</p>

          <button class="button" type="submit" :disabled="isSubmitting">
            {{ submitLabel }}
          </button>
          <button class="mode-switch" type="button" :disabled="isSubmitting" @click="toggleMode">
            {{ mode === 'login' ? '沒有帳號？註冊' : '已有帳號？登入' }}
          </button>

          <div v-if="googleClientId" class="google-block">
            <p class="divider">或</p>
            <div ref="googleButtonRef" class="google-button" />
          </div>
        </form>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.modal-overlay {
  position: fixed;
  inset: 0;
  z-index: 80;
  display: grid;
  place-items: center;
  padding: 1rem;
  background: rgba(0, 0, 0, 0.62);
}

.modal-dialog {
  width: min(28rem, 100%);
  max-height: min(90vh, 40rem);
  overflow: auto;
  padding: 1.25rem 1.25rem 1.5rem;
  border: 1px solid var(--color-border);
  border-radius: 1rem;
  background: var(--color-background-soft);
}

.modal-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  margin-bottom: 0.75rem;
}

.modal-header h2 {
  font-size: 1.4rem;
}

.icon-button {
  padding: 0.35rem 0.7rem;
  border: 1px solid var(--color-border);
  background: transparent;
  color: var(--color-heading);
}

.icon-button:hover:not(:disabled) {
  border-color: var(--color-border-hover);
}

.icon-button:focus-visible,
.password-toggle:focus-visible,
.button:focus-visible,
input:focus-visible {
  outline: 2px solid var(--color-accent);
  outline-offset: 2px;
}

.login-form {
  display: grid;
  gap: 1rem;
  margin-top: 1rem;
}

.field {
  display: grid;
  gap: 0.4rem;
  color: var(--color-heading);
}

.field input {
  width: 100%;
  min-height: 2.75rem;
  padding: 0.5rem 0.75rem;
  border: 1px solid var(--color-border);
  background: var(--color-background);
  color: var(--color-heading);
}

.password-row {
  display: flex;
  gap: 0.5rem;
}

.password-toggle {
  flex: 0 0 auto;
  min-height: 2.75rem;
}

.field-error {
  color: #e8b4b4;
  font-size: 0.85rem;
}

.mode-switch {
  justify-self: start;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--color-text-muted);
  font-size: 0.85rem;
  text-decoration: underline;
}

.mode-switch:hover:not(:disabled) {
  color: var(--color-heading);
}

.google-block {
  display: grid;
  gap: 0.75rem;
  justify-items: center;
}

.divider {
  margin: 0;
  color: var(--color-text-muted);
  font-size: 0.8rem;
}

.google-button {
  min-height: 2.5rem;
}

button:disabled,
input:disabled {
  cursor: not-allowed;
  opacity: 0.65;
}
</style>
