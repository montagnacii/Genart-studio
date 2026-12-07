import { computed, readonly, ref } from 'vue'
import { googleLoginRequest, loginRequest, registerRequest, toAuthUser } from '../api/authApi'
import type { AuthUser } from '../auth/types'

const TOKEN_KEY = 'genart.auth.token'
const USER_KEY = 'genart.auth.user'

function readStoredUser(): AuthUser | null {
  const raw = localStorage.getItem(USER_KEY)
  const token = localStorage.getItem(TOKEN_KEY)
  if (!raw || !token) {
    return null
  }

  try {
    const parsed = JSON.parse(raw) as AuthUser
    if (!parsed?.id || !parsed?.name) {
      return null
    }
    return parsed
  } catch {
    return null
  }
}

const user = ref<AuthUser | null>(readStoredUser())
const token = ref<string | null>(user.value ? localStorage.getItem(TOKEN_KEY) : null)
const isLoginOpen = ref(false)
const isAccountOpen = ref(false)

function persistSession(nextUser: AuthUser, nextToken: string) {
  user.value = nextUser
  token.value = nextToken
  localStorage.setItem(USER_KEY, JSON.stringify(nextUser))
  localStorage.setItem(TOKEN_KEY, nextToken)
}

function clearSession() {
  user.value = null
  token.value = null
  localStorage.removeItem(USER_KEY)
  localStorage.removeItem(TOKEN_KEY)
}

if (!user.value) {
  clearSession()
}

export function useAuth() {
  const isLoggedIn = computed(() => user.value !== null && token.value !== null)

  function openLogin() {
    isLoginOpen.value = true
  }

  function closeLogin() {
    isLoginOpen.value = false
  }

  function openAccount() {
    isAccountOpen.value = true
  }

  function closeAccount() {
    isAccountOpen.value = false
  }

  async function login(username: string, password: string): Promise<void> {
    const result = await loginRequest(username, password)
    persistSession(toAuthUser(result.userId, result.username), result.token)
    isLoginOpen.value = false
  }

  async function register(username: string, password: string): Promise<void> {
    const result = await registerRequest(username, password)
    persistSession(toAuthUser(result.userId, result.username), result.token)
    isLoginOpen.value = false
  }

  async function loginWithGoogle(idToken: string): Promise<void> {
    const result = await googleLoginRequest(idToken)
    persistSession(toAuthUser(result.userId, result.username), result.token)
    isLoginOpen.value = false
  }

  function logout() {
    clearSession()
    isAccountOpen.value = false
  }

  return {
    user: readonly(user),
    token: readonly(token),
    isLoggedIn,
    isLoginOpen,
    isAccountOpen,
    openLogin,
    closeLogin,
    openAccount,
    closeAccount,
    login,
    register,
    loginWithGoogle,
    logout,
  }
}
