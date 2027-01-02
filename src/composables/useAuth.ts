import { computed, nextTick, readonly, ref } from 'vue'
import {
  googleLoginRequest,
  loginRequest,
  meRequest,
  registerRequest,
  toAuthUser,
  updateProfileRequest,
  uploadAvatarRequest,
  type ProfileUpdateInput,
} from '../api/authApi'
import type { AuthUser } from '../auth/types'
import {
  clearNativeSession,
  isNativeApp,
  readNativeSession,
  writeNativeSession,
} from '../auth/nativeSessionStorage'

const TOKEN_KEY = 'genart.auth.token'
const USER_KEY = 'genart.auth.user'
const REMEMBER_KEY = 'genart.auth.remember'
const USERNAME_KEY = 'genart.auth.username'
const PASSWORD_KEY = 'genart.auth.password'

function parseStoredUser(raw: string): AuthUser | null {
  try {
    const parsed = JSON.parse(raw) as AuthUser
    if (!parsed?.id || !parsed?.name) {
      return null
    }
    return {
      ...parsed,
      avatarUrl: parsed.avatarUrl ?? null,
      bio: parsed.bio ?? '',
      externalLinks: Array.isArray(parsed.externalLinks) ? parsed.externalLinks : [],
      role: parsed.role === 'ADMIN' ? 'ADMIN' : 'USER',
    }
  } catch {
    return null
  }
}

function readPair(store: Storage): { user: AuthUser; token: string } | null {
  const raw = store.getItem(USER_KEY)
  const storedToken = store.getItem(TOKEN_KEY)
  if (!raw || !storedToken) {
    return null
  }
  const parsed = parseStoredUser(raw)
  if (!parsed) {
    return null
  }
  return { user: parsed, token: storedToken }
}

function readStoredSession(): { user: AuthUser; token: string } | null {
  const remember = localStorage.getItem(REMEMBER_KEY) !== '0'
  return readPair(remember ? localStorage : sessionStorage) ?? readPair(localStorage) ?? readPair(sessionStorage)
}

const storedSession = readStoredSession()
const user = ref<AuthUser | null>(storedSession?.user ?? null)
const token = ref<string | null>(storedSession?.token ?? null)
const isLoginOpen = ref(false)
let rememberSession = localStorage.getItem(REMEMBER_KEY) !== '0'
let profileRefresh: Promise<void> | null = null
let profileToken: string | null = null
let pendingNativeSync: Promise<void> = Promise.resolve()

function queueNativeSync(task: () => Promise<void>) {
  pendingNativeSync = pendingNativeSync.then(task, task)
}

function persistSession(nextUser: AuthUser, nextToken: string, remember = rememberSession) {
  rememberSession = remember
  localStorage.setItem(REMEMBER_KEY, remember ? '1' : '0')
  const keep = remember ? localStorage : sessionStorage
  const drop = remember ? sessionStorage : localStorage
  drop.removeItem(USER_KEY)
  drop.removeItem(TOKEN_KEY)
  const serializedUser = JSON.stringify(nextUser)
  user.value = nextUser
  token.value = nextToken
  keep.setItem(USER_KEY, serializedUser)
  keep.setItem(TOKEN_KEY, nextToken)
  if (isNativeApp()) {
    queueNativeSync(() =>
      remember ? writeNativeSession(nextToken, serializedUser) : clearNativeSession(),
    )
  }
  if (profileToken !== nextToken) {
    profileRefresh = null
    profileToken = null
  }
}

function clearSession() {
  user.value = null
  token.value = null
  localStorage.removeItem(USER_KEY)
  localStorage.removeItem(TOKEN_KEY)
  sessionStorage.removeItem(USER_KEY)
  sessionStorage.removeItem(TOKEN_KEY)
  if (isNativeApp()) {
    queueNativeSync(() => clearNativeSession())
  }
  profileRefresh = null
  profileToken = null
}

export async function hydrateAuthSession(): Promise<void> {
  if (!isNativeApp()) {
    return
  }
  const nativeSession = await readNativeSession()
  if (!user.value || !token.value) {
    if (!nativeSession) {
      return
    }
    const parsedUser = parseStoredUser(nativeSession.userRaw)
    if (!parsedUser) {
      await clearNativeSession()
      return
    }
    rememberSession = true
    localStorage.setItem(REMEMBER_KEY, '1')
    localStorage.setItem(USER_KEY, nativeSession.userRaw)
    localStorage.setItem(TOKEN_KEY, nativeSession.token)
    user.value = parsedUser
    token.value = nativeSession.token
    profileRefresh = null
    profileToken = null
    return
  }
  if (!nativeSession && rememberSession) {
    await writeNativeSession(token.value, JSON.stringify(user.value))
  }
}

async function reloadToApplySession() {
  isLoginOpen.value = false
  await pendingNativeSync
  await nextTick()
  await new Promise<void>((resolve) => {
    window.requestAnimationFrame(() => resolve())
  })
  const url = `${window.location.pathname}${window.location.search}${window.location.hash}`
  window.location.replace(url)
}

export function loginPreference(): { remember: boolean; username: string; password: string } {
  const remember = localStorage.getItem(REMEMBER_KEY) !== '0'
  return {
    remember,
    username: localStorage.getItem(USERNAME_KEY) ?? '',
    password: remember ? (localStorage.getItem(PASSWORD_KEY) ?? '') : '',
  }
}

if (!user.value) {
  clearSession()
}

async function refreshProfile(): Promise<void> {
  const currentToken = token.value
  if (!currentToken) {
    return
  }
  try {
    const profile = await meRequest(currentToken)
    if (token.value !== currentToken) {
      return
    }
    persistSession(
      toAuthUser(
        profile.userId,
        profile.username,
        profile.role,
        profile.avatarUrl,
        profile.email,
        profile.bio,
        profile.externalLinksJson,
      ),
      currentToken,
    )
  } catch (error) {
    if (
      error instanceof Error
      && error.message === '未登入或 token 無效'
      && token.value === currentToken
    ) {
      clearSession()
    }
  }
}

export function ensureProfile(): Promise<void> {
  const currentToken = token.value
  if (!currentToken) {
    profileRefresh = null
    profileToken = null
    return Promise.resolve()
  }
  if (!profileRefresh || profileToken !== currentToken) {
    profileToken = currentToken
    profileRefresh = refreshProfile()
  }
  return profileRefresh
}

export function useAuth() {
  const isLoggedIn = computed(() => user.value !== null && token.value !== null)
  const isAdmin = computed(() => user.value?.role === 'ADMIN')

  function openLogin() {
    isLoginOpen.value = true
  }

  function closeLogin() {
    isLoginOpen.value = false
  }

  async function login(username: string, password: string, remember = true): Promise<void> {
    const result = await loginRequest(username, password, remember)
    persistSession(
      toAuthUser(
        result.userId,
        result.username,
        result.role,
        result.avatarUrl,
        result.email,
        result.bio,
        result.externalLinksJson,
      ),
      result.token,
      remember,
    )
    if (remember) {
      localStorage.setItem(USERNAME_KEY, username)
      localStorage.setItem(PASSWORD_KEY, password)
    } else {
      localStorage.removeItem(USERNAME_KEY)
      localStorage.removeItem(PASSWORD_KEY)
    }
    await reloadToApplySession()
  }

  async function register(
    username: string,
    password: string,
    challengeToken: string,
    challengeAnswer: number,
    email?: string,
  ): Promise<void> {
    const result = await registerRequest(username, password, challengeToken, challengeAnswer, email)
    persistSession(
      toAuthUser(
        result.userId,
        result.username,
        result.role,
        result.avatarUrl,
        result.email,
        result.bio,
        result.externalLinksJson,
      ),
      result.token,
    )
    await reloadToApplySession()
  }

  async function loginWithGoogle(idToken: string, remember = true): Promise<void> {
    const result = await googleLoginRequest(idToken)
    persistSession(
      toAuthUser(
        result.userId,
        result.username,
        result.role,
        result.avatarUrl,
        result.email,
        result.bio,
        result.externalLinksJson,
      ),
      result.token,
      remember,
    )
    await reloadToApplySession()
  }

  async function updateProfile(input: ProfileUpdateInput): Promise<void> {
    const currentToken = token.value
    if (!currentToken) {
      throw new Error('請先登入')
    }
    const profile = await updateProfileRequest(currentToken, input)
    persistSession(
      toAuthUser(
        profile.userId,
        profile.username,
        profile.role,
        profile.avatarUrl,
        profile.email,
        profile.bio,
        profile.externalLinksJson,
      ),
      currentToken,
    )
  }

  async function updateUsername(username: string): Promise<void> {
    await updateProfile({ username })
  }

  async function uploadAvatar(file: File): Promise<void> {
    const currentToken = token.value
    if (!currentToken) {
      throw new Error('請先登入')
    }
    const profile = await uploadAvatarRequest(currentToken, file)
    persistSession(
      toAuthUser(
        profile.userId,
        profile.username,
        profile.role,
        profile.avatarUrl,
        profile.email,
        profile.bio,
        profile.externalLinksJson,
      ),
      currentToken,
    )
  }

  async function logout() {
    clearSession()
    await reloadToApplySession()
  }

  return {
    user: readonly(user),
    token: readonly(token),
    isLoggedIn,
    isAdmin,
    isLoginOpen,
    openLogin,
    closeLogin,
    login,
    register,
    loginWithGoogle,
    updateProfile,
    updateUsername,
    uploadAvatar,
    logout,
  }
}
