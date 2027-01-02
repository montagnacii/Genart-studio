<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref, watch } from 'vue'
import {
  forgotPasswordRequest,
  registerChallengeRequest,
  resetPasswordRequest,
} from '../../api/authApi'
import { loginPreference, useAuth } from '../../composables/useAuth'

const { isLoginOpen, closeLogin, login, register, loginWithGoogle } = useAuth()

const googleClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim() ?? ''
const googleButtonRef = ref<HTMLElement | null>(null)

const dialogRef = ref<HTMLElement | null>(null)
const usernameInput = ref<HTMLInputElement | null>(null)
const resetEmailInput = ref<HTMLInputElement | null>(null)
const mode = ref<'login' | 'register' | 'forgot' | 'reset'>('login')
const username = ref('')
const registerEmail = ref('')
const password = ref('')
const showPassword = ref(false)
const rememberPassword = ref(loginPreference().remember)
const usernameError = ref('')
const emailError = ref('')
const passwordError = ref('')
const formError = ref('')
const formNotice = ref('')
const challengePrompt = ref('')
const challengeToken = ref('')
const challengeAnswer = ref('')
const challengeError = ref('')

// Forgot / Reset password state
const resetEmail = ref('')
const resetCode = ref('')
const resetNewPassword = ref('')
const resetConfirmPassword = ref('')
const resetCodeError = ref('')
const resetPasswordError = ref('')
const resendCooldown = ref(0)
let resendTimer: number | null = null

const isSubmitting = ref(false)
const previouslyFocused = ref<HTMLElement | null>(null)
const modalTitle = computed(() => {
  switch (mode.value) {
    case 'register':
      return '註冊'
    case 'forgot':
      return '忘記密碼'
    case 'reset':
      return '重設密碼'
    default:
      return '登入'
  }
})
const modalNote = computed(() => {
  switch (mode.value) {
    case 'register':
      return '帳號 3–30 字，密碼 8–100 字。註冊成功後會直接登入。'
    case 'forgot':
      return '請輸入帳號綁定的電子郵件，我們會寄送 6 位數驗證碼給您。'
    case 'reset':
      return `已嘗試寄送驗證碼至 ${resetEmail.value.trim()}，請輸入 6 位數驗證碼與新密碼。`
    default:
      return '使用已註冊的帳號登入。'
  }
})
const submitLabel = computed(() => {
  if (isSubmitting.value) {
    switch (mode.value) {
      case 'register':
        return '註冊中…'
      case 'forgot':
        return '寄送中…'
      case 'reset':
        return '重設中…'
      default:
        return '登入中…'
    }
  }
  switch (mode.value) {
    case 'register':
      return '建立帳號'
    case 'forgot':
      return '寄送驗證碼'
    case 'reset':
      return '確認重設密碼'
    default:
      return '登入'
  }
})

function stopResendTimer() {
  if (resendTimer !== null) {
    window.clearInterval(resendTimer)
    resendTimer = null
  }
}

function startResendCooldown(seconds = 60) {
  stopResendTimer()
  resendCooldown.value = seconds
  resendTimer = window.setInterval(() => {
    if (resendCooldown.value <= 1) {
      resendCooldown.value = 0
      stopResendTimer()
    } else {
      resendCooldown.value -= 1
    }
  }, 1000)
}

async function loadChallenge() {
  challengeError.value = ''
  challengeAnswer.value = ''
  challengeToken.value = ''
  challengePrompt.value = ''
  try {
    const issued = await registerChallengeRequest()
    challengeToken.value = issued.token
    challengePrompt.value = issued.prompt
  } catch (error) {
    challengeError.value = error instanceof Error ? error.message : '無法取得驗證題'
  }
}

function resetForm() {
  mode.value = 'login'
  username.value = ''
  registerEmail.value = ''
  password.value = ''
  showPassword.value = false
  usernameError.value = ''
  emailError.value = ''
  passwordError.value = ''
  formError.value = ''
  formNotice.value = ''
  challengeAnswer.value = ''
  challengeError.value = ''
  resetEmail.value = ''
  resetCode.value = ''
  resetNewPassword.value = ''
  resetConfirmPassword.value = ''
  resetCodeError.value = ''
  resetPasswordError.value = ''
  resendCooldown.value = 0
  stopResendTimer()
  isSubmitting.value = false
}

function isValidEmail(raw: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw.trim())
}

function validate(): boolean {
  usernameError.value = ''
  emailError.value = ''
  passwordError.value = ''
  formError.value = ''
  challengeError.value = ''
  resetCodeError.value = ''
  resetPasswordError.value = ''

  if (mode.value === 'forgot') {
    if (!resetEmail.value.trim()) {
      emailError.value = '請輸入電子郵件。'
    } else if (!isValidEmail(resetEmail.value)) {
      emailError.value = '電子郵件格式不正確。'
    }
    return !emailError.value
  }

  if (mode.value === 'reset') {
    const code = resetCode.value.trim()
    if (!/^\d{6}$/.test(code)) {
      resetCodeError.value = '請輸入 6 位數驗證碼。'
    }
    if (!resetNewPassword.value) {
      resetPasswordError.value = '請輸入新密碼。'
    } else if (resetNewPassword.value.length < 8 || resetNewPassword.value.length > 100) {
      resetPasswordError.value = '新密碼長度需介於 8 到 100。'
    } else if (resetNewPassword.value !== resetConfirmPassword.value) {
      resetPasswordError.value = '兩次輸入的新密碼不一致。'
    }
    return !resetCodeError.value && !resetPasswordError.value
  }

  const trimmedUsername = username.value.trim()

  const usernameMax = mode.value === 'register' ? 30 : 255
  if (!trimmedUsername) {
    usernameError.value = mode.value === 'register' ? '請輸入帳號。' : '請輸入帳號名稱或 Email。'
  } else if (trimmedUsername.length < 3 || trimmedUsername.length > usernameMax) {
    usernameError.value = mode.value === 'register'
      ? '帳號長度需介於 3 到 30。'
      : '帳號名稱或 Email 長度需介於 3 到 255。'
  }

  if (mode.value === 'register' && registerEmail.value.trim() && !isValidEmail(registerEmail.value)) {
    emailError.value = '電子郵件格式不正確。'
  }

  if (!password.value) {
    passwordError.value = '請輸入密碼。'
  } else if (mode.value === 'register' && (password.value.length < 8 || password.value.length > 100)) {
    passwordError.value = '密碼長度需介於 8 到 100。'
  } else if (password.value.length < 8) {
    passwordError.value = '密碼至少需要 8 個字元。'
  }

  if (mode.value === 'register') {
    const raw = challengeAnswer.value.trim()
    const actual = Number(raw)
    if (!challengeToken.value) {
      challengeError.value = '驗證題尚未準備好，請稍後再試。'
    } else if (!raw || !Number.isInteger(actual)) {
      challengeError.value = '請回答驗證題。'
    }
  }

  return !usernameError.value && !emailError.value && !passwordError.value && !challengeError.value
}

async function onSubmit() {
  if (isSubmitting.value || !validate()) {
    return
  }

  isSubmitting.value = true
  formError.value = ''

  try {
    if (mode.value === 'forgot') {
      const res = await forgotPasswordRequest(resetEmail.value.trim())
      formNotice.value = res.message
      mode.value = 'reset'
      startResendCooldown(60)
      return
    }
    if (mode.value === 'reset') {
      await resetPasswordRequest(resetEmail.value.trim(), resetCode.value.trim(), resetNewPassword.value)
      mode.value = 'login'
      password.value = ''
      resetCode.value = ''
      resetNewPassword.value = ''
      resetConfirmPassword.value = ''
      formNotice.value = '密碼已重設完成，請使用新密碼登入。'
      stopResendTimer()
      resendCooldown.value = 0
      return
    }
    const account = username.value.trim()
    if (mode.value === 'register') {
      await register(
        account,
        password.value,
        challengeToken.value,
        Number(challengeAnswer.value),
        registerEmail.value.trim() || undefined,
      )
    } else {
      await login(account, password.value, rememberPassword.value)
    }
    resetForm()
  } catch (error) {
    formError.value = error instanceof Error ? error.message : '操作失敗，請再試一次。'
    if (mode.value === 'register') {
      await loadChallenge()
    }
  } finally {
    isSubmitting.value = false
  }
}

async function resendResetCode() {
  if (isSubmitting.value || resendCooldown.value > 0 || !isValidEmail(resetEmail.value)) {
    return
  }
  isSubmitting.value = true
  formError.value = ''
  try {
    const res = await forgotPasswordRequest(resetEmail.value.trim())
    formNotice.value = res.message
    startResendCooldown(60)
  } catch (error) {
    formError.value = error instanceof Error ? error.message : '重新寄送失敗，請稍後再試。'
  } finally {
    isSubmitting.value = false
  }
}

function openForgotMode() {
  if (isSubmitting.value) return
  mode.value = 'forgot'
  formError.value = ''
  formNotice.value = ''
  emailError.value = ''
  if (!resetEmail.value && isValidEmail(username.value)) {
    resetEmail.value = username.value.trim()
  }
  void nextTick(() => resetEmailInput.value?.focus())
}

function backToLogin() {
  if (isSubmitting.value) return
  mode.value = 'login'
  formError.value = ''
  formNotice.value = ''
  emailError.value = ''
  resetCodeError.value = ''
  resetPasswordError.value = ''
}

function toggleMode() {
  if (isSubmitting.value) {
    return
  }
  mode.value = mode.value === 'login' ? 'register' : 'login'
  usernameError.value = ''
  emailError.value = ''
  passwordError.value = ''
  formError.value = ''
  formNotice.value = ''
  if (mode.value === 'register') {
    void loadChallenge()
  } else {
    challengeAnswer.value = ''
    challengeError.value = ''
  }
}

type GoogleCredentialResponse = { credential?: string }

interface GoogleIdentity {
  accounts: {
    id: {
      initialize(config: {
        client_id: string
        callback: (response: GoogleCredentialResponse) => void
        use_fedcm_for_button: boolean
        auto_select?: boolean
      }): void
      renderButton(parent: HTMLElement, options: Record<string, string | number>): void
      disableAutoSelect(): void
    }
  }
}

let googleInitialized = false

declare global {
  interface Window {
    google?: GoogleIdentity
    PasswordCredential?: new (data: { id: string; password: string; name?: string }) => Credential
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
  // 只初始化一次。重複 initialize 會讓後開的視窗失效，瀏覽器也更容易擋下 popup。
  // FedCM 由瀏覽器原生介面回傳憑證，不依賴 accounts.google.com 的彈出視窗。
  if (!googleInitialized) {
    identity.initialize({
      client_id: googleClientId,
      callback: (response) => {
        window.setTimeout(() => {
          void onGoogleCredential(response.credential)
        }, 0)
      },
      use_fedcm_for_button: true,
      auto_select: false,
    })
    googleInitialized = true
  }
  // Google 登入按鈕必須由 Identity Services 繪製，不能自畫 G 標誌或改它的顏色、字體、文案。
  // 允許的只有 renderButton 參數：淺底用 outline、large、continue_with，寬度用像素而不是 CSS 放大。
  const width = Math.min(400, Math.max(240, Math.floor(googleButtonRef.value.clientWidth)))
  identity.renderButton(googleButtonRef.value, {
    theme: 'outline',
    size: 'large',
    text: 'continue_with',
    shape: 'rectangular',
    logo_alignment: 'left',
    width,
  })
}

async function offerBrowserPasswordSave(id: string, secret: string) {
  const Factory = window.PasswordCredential
  if (!Factory || !navigator.credentials?.store) {
    return
  }
  try {
    await navigator.credentials.store(new Factory({ id, password: secret, name: id }))
  } catch {
    // 使用者關掉瀏覽器的儲存提示時，登入本身仍然有效。
  }
}

async function onGoogleCredential(idToken: string | undefined) {
  if (!idToken || isSubmitting.value) {
    formError.value = 'Google 沒有回傳登入憑證。'
    return
  }

  isSubmitting.value = true
  formError.value = ''
  try {
    window.google?.accounts.id.disableAutoSelect()
    await loginWithGoogle(idToken, rememberPassword.value)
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
    const preference = loginPreference()
    rememberPassword.value = preference.remember
    if (preference.remember && preference.username) {
      username.value = preference.username
    }
    if (preference.remember && preference.password) {
      password.value = preference.password
    }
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
  stopResendTimer()
  document.body.style.overflow = ''
  document.removeEventListener('keydown', onKeydown)
})
</script>

<template>
  <Teleport to="body">
    <div
      v-if="isLoginOpen"
      class="modal-overlay"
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
          <h2 id="login-title">{{ modalTitle }}</h2>
          <button
            class="icon-button"
            type="button"
            :disabled="isSubmitting"
            aria-label="關閉登入視窗"
            @click="requestClose"
          >
            ×
          </button>
        </div>

        <p id="login-note" class="placeholder-note">
          {{ modalNote }}
        </p>

        <form class="login-form" @submit.prevent="onSubmit">
          <template v-if="mode === 'forgot'">
            <label class="field">
              <span>電子郵件</span>
              <input
                ref="resetEmailInput"
                v-model="resetEmail"
                type="email"
                name="email"
                autocomplete="email"
                placeholder="name@example.com"
                :disabled="isSubmitting"
                :aria-invalid="Boolean(emailError)"
              >
              <span v-if="emailError" class="field-error">{{ emailError }}</span>
            </label>
          </template>

          <template v-else-if="mode === 'reset'">
            <div class="reset-meta-row">
              <span>收件信箱：<strong>{{ resetEmail }}</strong></span>
              <button
                class="mode-switch"
                type="button"
                :disabled="isSubmitting || resendCooldown > 0"
                @click="resendResetCode"
              >
                {{ resendCooldown > 0 ? `重新寄送 (${resendCooldown}s)` : '重新寄送驗證碼' }}
              </button>
            </div>

            <label class="field">
              <span>6 位數驗證碼</span>
              <input
                v-model="resetCode"
                type="text"
                inputmode="numeric"
                maxlength="6"
                name="reset-code"
                autocomplete="one-time-code"
                placeholder="請輸入信中 6 位數字"
                :disabled="isSubmitting"
                :aria-invalid="Boolean(resetCodeError)"
              >
              <span v-if="resetCodeError" class="field-error">{{ resetCodeError }}</span>
            </label>

            <label class="field">
              <span>新密碼</span>
              <span class="password-row">
                <input
                  v-model="resetNewPassword"
                  :type="showPassword ? 'text' : 'password'"
                  name="new-password"
                  autocomplete="new-password"
                  placeholder="至少 8 個字元"
                  :disabled="isSubmitting"
                  :aria-invalid="Boolean(resetPasswordError)"
                >
                <button
                  class="button button-secondary password-toggle"
                  type="button"
                  :disabled="isSubmitting"
                  :aria-pressed="showPassword"
                  :aria-label="showPassword ? '隱藏密碼' : '顯示密碼'"
                  @click="showPassword = !showPassword"
                >
                  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                    <path
                      d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Z"
                      fill="none"
                      stroke="currentColor"
                      stroke-width="1.8"
                    />
                    <circle cx="12" cy="12" r="2.6" fill="none" stroke="currentColor" stroke-width="1.8" />
                    <path
                      v-if="showPassword"
                      d="M5 19 19 5"
                      fill="none"
                      stroke="currentColor"
                      stroke-width="1.8"
                      stroke-linecap="round"
                    />
                  </svg>
                </button>
              </span>
            </label>

            <label class="field">
              <span>確認新密碼</span>
              <input
                v-model="resetConfirmPassword"
                :type="showPassword ? 'text' : 'password'"
                name="confirm-new-password"
                autocomplete="new-password"
                :disabled="isSubmitting"
                :aria-invalid="Boolean(resetPasswordError)"
              >
              <span v-if="resetPasswordError" class="field-error">{{ resetPasswordError }}</span>
            </label>
          </template>

          <template v-else>
            <label class="field">
              <span>{{ mode === 'login' ? '帳號名稱或 Email' : '帳號' }}</span>
              <input
                ref="usernameInput"
                v-model="username"
                type="text"
                name="username"
                autocomplete="username"
                :placeholder="mode === 'login' ? '輸入帳號名稱或電子郵件' : ''"
                :disabled="isSubmitting"
                :aria-invalid="Boolean(usernameError)"
                :aria-describedby="usernameError ? 'username-error' : undefined"
              >
              <span v-if="usernameError" id="username-error" class="field-error">{{ usernameError }}</span>
            </label>

            <label v-if="mode === 'register'" class="field">
              <span>電子郵件（選填，用於忘記密碼）</span>
              <input
                v-model="registerEmail"
                type="email"
                name="email"
                autocomplete="email"
                placeholder="name@example.com"
                :disabled="isSubmitting"
                :aria-invalid="Boolean(emailError)"
              >
              <span v-if="emailError" class="field-error">{{ emailError }}</span>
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
                  :aria-label="showPassword ? '隱藏密碼' : '顯示密碼'"
                  @click="showPassword = !showPassword"
                >
                  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                    <path
                      d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Z"
                      fill="none"
                      stroke="currentColor"
                      stroke-width="1.8"
                    />
                    <circle cx="12" cy="12" r="2.6" fill="none" stroke="currentColor" stroke-width="1.8" />
                    <path
                      v-if="showPassword"
                      d="M5 19 19 5"
                      fill="none"
                      stroke="currentColor"
                      stroke-width="1.8"
                      stroke-linecap="round"
                    />
                  </svg>
                </button>
              </span>
              <span v-if="passwordError" id="password-error" class="field-error">{{ passwordError }}</span>
            </label>

            <label v-if="mode === 'register'" class="field">
              <span>驗證：{{ challengePrompt || '…' }} = ?</span>
              <input
                v-model="challengeAnswer"
                type="text"
                inputmode="numeric"
                name="challenge"
                autocomplete="off"
                :disabled="isSubmitting"
                :aria-invalid="Boolean(challengeError)"
                :aria-describedby="challengeError ? 'challenge-error' : undefined"
              >
              <span v-if="challengeError" id="challenge-error" class="field-error">{{ challengeError }}</span>
            </label>

            <div v-if="mode === 'login'" class="login-options-row">
              <label class="remember">
                <input v-model="rememberPassword" type="checkbox" name="remember" :disabled="isSubmitting">
                <span>記住密碼</span>
              </label>
              <button
                class="mode-switch"
                type="button"
                :disabled="isSubmitting"
                @click="openForgotMode"
              >
                忘記密碼？
              </button>
            </div>
          </template>

          <p v-if="formNotice" class="field-notice" role="status">{{ formNotice }}</p>
          <p v-if="formError" class="field-error" role="alert">{{ formError }}</p>

          <button class="button" type="submit" :disabled="isSubmitting">
            {{ submitLabel }}
          </button>

          <button
            v-if="mode === 'forgot' || mode === 'reset'"
            class="mode-switch"
            type="button"
            :disabled="isSubmitting"
            @click="backToLogin"
          >
            ← 返回登入
          </button>
          <button
            v-else
            class="mode-switch"
            type="button"
            :disabled="isSubmitting"
            @click="toggleMode"
          >
            {{ mode === 'login' ? '沒有帳號？註冊' : '已有帳號？登入' }}
          </button>
        </form>

        <div v-if="googleClientId && (mode === 'login' || mode === 'register')" class="google-block">
          <p class="divider">或</p>
          <div ref="googleButtonRef" class="google-button" />
        </div>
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
  background: rgba(15, 23, 19, 0.46);
}

.modal-dialog {
  width: min(28rem, 100%);
  max-height: min(90vh, 42rem);
  overflow: auto;
  padding: 1.35rem 1.35rem 1.5rem;
  border: 1px solid rgba(229, 185, 107, 0.72);
  border-radius: 16px;
  background: var(--paper-cream);
  color: var(--ink-dark);
  font-family: 'Cormorant Garamond', 'Noto Serif TC', serif;
  box-shadow: 0 18px 50px rgba(15, 23, 19, 0.28);
}

.modal-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  margin-bottom: 0.35rem;
}

.modal-header h2 {
  margin: 0;
  color: var(--ink-dark);
  font-size: 1.85rem;
  font-weight: 600;
  letter-spacing: 0.04em;
}

.placeholder-note {
  margin: 0;
  color: var(--ink-muted);
  font-size: 1.05rem;
}

.icon-button,
.password-toggle,
.button,
.mode-switch {
  font-family: 'Microsoft JhengHei', '微軟正黑體', sans-serif;
}

.icon-button {
  width: 2.25rem;
  height: 2.25rem;
  padding: 0;
  border: 1px solid rgba(30, 36, 32, 0.18);
  border-radius: 999px;
  background: transparent;
  color: var(--ink-dark);
  font-size: 1.35rem;
  line-height: 1;
  cursor: pointer;
}

.icon-button:hover:not(:disabled) {
  background: var(--paper-aged);
}

.icon-button:focus-visible,
.password-toggle:focus-visible,
.button:focus-visible,
.mode-switch:focus-visible,
input:focus-visible {
  outline: 2px solid var(--sunlight-gold);
  outline-offset: 2px;
}

.login-form {
  display: grid;
  gap: 1rem;
  margin-top: 1.1rem;
}

.field {
  display: grid;
  gap: 0.4rem;
  color: var(--ink-dark);
  font-family: 'Microsoft JhengHei', '微軟正黑體', sans-serif;
  font-size: 0.95rem;
}

.field input {
  width: 100%;
  min-height: 2.75rem;
  padding: 0.5rem 0.75rem;
  border: 1px solid rgba(30, 36, 32, 0.18);
  border-radius: 10px;
  background: #fffdf8;
  color: var(--ink-dark);
  font-family: 'Microsoft JhengHei', '微軟正黑體', sans-serif;
}

.password-row {
  display: flex;
  gap: 0.5rem;
}

.password-toggle {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  width: 2.75rem;
  min-height: 2.75rem;
  padding: 0;
  border: 0;
  border-radius: 999px;
  background: var(--paper-aged);
  color: var(--ink-dark);
  cursor: pointer;
}

.password-toggle:hover:not(:disabled) {
  background: #efe6d4;
}

.button {
  min-height: 2.75rem;
  border: 0;
  border-radius: 999px;
  background: var(--sunlight-gold);
  color: var(--ink-dark);
  font-size: 1rem;
  cursor: pointer;
}

.button:hover:not(:disabled) {
  background: #efc67d;
}

.remember {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  color: var(--ink-dark);
  font-family: 'Microsoft JhengHei', '微軟正黑體', sans-serif;
  font-size: 0.95rem;
}

.remember input {
  width: 1rem;
  height: 1rem;
  accent-color: var(--botanical-emerald);
}

.login-options-row,
.reset-meta-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  font-family: 'Microsoft JhengHei', '微軟正黑體', sans-serif;
  font-size: 0.88rem;
  color: var(--ink-muted);
}

.field-notice {
  margin: 0;
  padding: 0.55rem 0.75rem;
  border-radius: 8px;
  background: rgba(31, 111, 84, 0.12);
  color: #1b5e46;
  font-family: 'Microsoft JhengHei', '微軟正黑體', sans-serif;
  font-size: 0.85rem;
}

.field-error {
  color: #9a3412;
  font-family: 'Microsoft JhengHei', '微軟正黑體', sans-serif;
  font-size: 0.85rem;
}

.mode-switch {
  justify-self: start;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--ink-muted);
  font-size: 0.9rem;
  text-decoration: underline;
  text-underline-offset: 3px;
  cursor: pointer;
}

.mode-switch:hover:not(:disabled) {
  color: var(--ink-dark);
}

.google-block {
  display: grid;
  gap: 0.75rem;
  margin-top: 1rem;
}

.divider {
  margin: 0;
  color: var(--ink-muted);
  font-family: 'Microsoft JhengHei', '微軟正黑體', sans-serif;
  font-size: 0.85rem;
  text-align: center;
}

.google-button {
  width: 100%;
  min-height: 2.5rem;
}

button:disabled,
input:disabled {
  cursor: not-allowed;
  opacity: 0.65;
}
</style>
