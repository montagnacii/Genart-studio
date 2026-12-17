import './assets/main.css'

import { createApp } from 'vue'
import App from './App.vue'
import router from './router'
import { installNovelAiPromptConverter } from './lib/novelaiPromptConvert'

const app = createApp(App)

app.use(router)

app.mount('#app')
installNovelAiPromptConverter()
