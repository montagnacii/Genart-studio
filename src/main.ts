import './assets/main.css'

import { createApp } from 'vue'
import App from './App.vue'
import router from './router'
import { hydrateAuthSession } from './composables/useAuth'
import { installNovelAiPromptConverter } from './lib/novelaiPromptConvert'

async function bootstrap() {
  await hydrateAuthSession()

  const app = createApp(App)

  app.use(router)

  app.mount('#app')
  installNovelAiPromptConverter()
}

void bootstrap()
