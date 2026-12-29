import { Capacitor } from '@capacitor/core'
import { Preferences } from '@capacitor/preferences'

const NATIVE_TOKEN_KEY = 'genart.auth.token'
const NATIVE_USER_KEY = 'genart.auth.user'

export function isNativeApp(): boolean {
  try {
    return Capacitor.isNativePlatform()
  } catch {
    return false
  }
}

export async function readNativeSession(): Promise<{ token: string; userRaw: string } | null> {
  if (!isNativeApp()) {
    return null
  }
  try {
    const [{ value: token }, { value: userRaw }] = await Promise.all([
      Preferences.get({ key: NATIVE_TOKEN_KEY }),
      Preferences.get({ key: NATIVE_USER_KEY }),
    ])
    if (!token || !userRaw) {
      return null
    }
    return { token, userRaw }
  } catch {
    return null
  }
}

export async function writeNativeSession(token: string, userRaw: string): Promise<void> {
  if (!isNativeApp()) {
    return
  }
  try {
    await Promise.all([
      Preferences.set({ key: NATIVE_TOKEN_KEY, value: token }),
      Preferences.set({ key: NATIVE_USER_KEY, value: userRaw }),
    ])
  } catch {
    // WebView localStorage still holds the active session if native bridge fails.
  }
}

export async function clearNativeSession(): Promise<void> {
  if (!isNativeApp()) {
    return
  }
  try {
    await Promise.all([
      Preferences.remove({ key: NATIVE_TOKEN_KEY }),
      Preferences.remove({ key: NATIVE_USER_KEY }),
    ])
  } catch {
    // Ignore cleanup errors when native bridge is unavailable.
  }
}
