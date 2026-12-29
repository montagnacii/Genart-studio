import type { CapacitorConfig } from '@capacitor/cli'

const serverUrl = process.env.CAPACITOR_SERVER_URL?.trim()
const isHttpUrl = Boolean(serverUrl && serverUrl.startsWith('http://'))

const config: CapacitorConfig = {
  appId: 'com.genart.studio',
  appName: 'GenArt Studio',
  webDir: 'dist',
  server: serverUrl
    ? {
        url: serverUrl,
        cleartext: isHttpUrl,
      }
    : {
        androidScheme: 'https',
      },
  android: {
    allowMixedContent: isHttpUrl,
  },
}

export default config
