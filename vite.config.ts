import { fileURLToPath, URL } from 'node:url'

import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    vue(),
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
    },
    proxy: {
      // Java 登入與個人圖片。必須寫在 /api 前面，避免被轉去 FastAPI。
      '/api/public': {
        target: 'http://127.0.0.1:8080',
        changeOrigin: true,
      },
      '/api/auth': {
        target: 'http://127.0.0.1:8080',
        changeOrigin: true,
      },
      '/api/images': {
        target: 'http://127.0.0.1:8080',
        changeOrigin: true,
      },
      '/api/gallery': {
        target: 'http://127.0.0.1:8080',
        changeOrigin: true,
      },
      '/api/artworks': {
        target: 'http://127.0.0.1:8080',
        changeOrigin: true,
      },
      '/api/collections': {
        target: 'http://127.0.0.1:8080',
        changeOrigin: true,
      },
      '/api/prompt-library': {
        target: 'http://127.0.0.1:8080',
        changeOrigin: true,
      },
      '/api/admin': {
        target: 'http://127.0.0.1:8080',
        changeOrigin: true,
      },
      '/api/manga': {
        target: 'http://127.0.0.1:8080',
        changeOrigin: true,
      },
      '/api/mobile': {
        target: 'http://127.0.0.1:8080',
        changeOrigin: true,
      },
      '/api/journal': {
        target: 'http://127.0.0.1:8080',
        changeOrigin: true,
      },
      '/files': {
        target: 'http://127.0.0.1:8080',
        changeOrigin: true,
      },
      '/comfy-proxy': {
        target: 'http://127.0.0.1:8188',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/comfy-proxy/, ''),
        configure: (proxy) => {
          proxy.on('proxyReq', (proxyReq) => {
            proxyReq.removeHeader('origin')
            proxyReq.removeHeader('sec-fetch-site')
            proxyReq.removeHeader('sec-fetch-mode')
            proxyReq.removeHeader('sec-fetch-dest')
          })
        },
      },
      '/api': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true,
      },
    },
  },
})
