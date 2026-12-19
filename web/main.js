import { createApp } from 'vue'
import App from './App.vue'
import './styles/base.css'
import './styles/title.css'
import './styles/game.css'
import './styles/panels.css'
import './styles/chrome.css'

const app = createApp(App)
app.config.errorHandler = (error, instance, info) => {
  console.error('[web]', info, error)
}
app.mount('#app')
